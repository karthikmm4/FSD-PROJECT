const PLACEHOLDER_KEYS = new Set([
  '',
  'your_geoapify_api_key'
]);

function cleanKey(val) {
  const key = String(val || '').trim();
  return PLACEHOLDER_KEYS.has(key) ? '' : key;
}

function getGeoapifyKey() {
  return cleanKey(process.env.GEOAPIFY_API_KEY);
}

function isMapsConfigured() {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_APIS_IN_TEST !== 'true') {
    return false;
  }
  return Boolean(getGeoapifyKey());
}

function getPublicMapsConfig() {
  const apiKey = getGeoapifyKey();
  return {
    enabled: Boolean(apiKey),
    provider: 'geoapify',
    tileStyle: process.env.GEOAPIFY_TILE_STYLE || 'osm-bright',
    apiKey: apiKey || null
  };
}

function mapTransportToGeoapifyMode(transportationMode) {
  if (transportationMode === 'Bus' || transportationMode === 'Train') {
    return 'transit';
  }
  return 'drive';
}

function formatDurationSeconds(seconds) {
  const secs = Math.round(Number(seconds) || 0);
  if (secs <= 0) return '';
  const hours = Math.floor(secs / 3600);
  const mins = Math.round((secs % 3600) / 60);
  if (hours > 0) return `${hours} hr ${mins} min`;
  return `${mins} min`;
}

function extractLeafletCoordinates(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];

  // GeoJSON stores [lon, lat]; Leaflet L.polyline expects [lat, lon]
  if (geometry.type === 'LineString') {
    return geometry.coordinates
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map(([lon, lat]) => [lat, lon]);
  }

  if (geometry.type === 'MultiLineString') {
    const merged = [];
    for (const segment of geometry.coordinates) {
      if (!Array.isArray(segment)) continue;
      for (const pair of segment) {
        if (Array.isArray(pair) && pair.length >= 2) {
          merged.push([pair[1], pair[0]]);
        }
      }
    }
    return merged;
  }

  return [];
}

async function fetchGeoapifyRoute(waypointsStr, mode, apiKey) {
  const url = new URL('https://api.geoapify.com/v1/routing');
  url.searchParams.set('waypoints', waypointsStr);
  url.searchParams.set('mode', mode);
  url.searchParams.set('apiKey', apiKey);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
  if (!res.ok) return null;
  const data = await res.json();
  return Array.isArray(data?.features) && data.features.length > 0 ? data.features[0] : null;
}

/**
 * Computes a real-time road route (distance, travel time, GeoJSON path converted to
 * Leaflet [lat, lon] coordinates, and per-leg metrics) using Geoapify Routing API.
 */
async function computeRealtimeRoute({
  origin,
  destination,
  intermediates = [],
  transportationMode = 'Own car'
}) {
  if (!isMapsConfigured()) return null;

  const apiKey = getGeoapifyKey();
  if (
    typeof origin?.latitude !== 'number' ||
    typeof origin?.longitude !== 'number' ||
    typeof destination?.latitude !== 'number' ||
    typeof destination?.longitude !== 'number'
  ) {
    return null;
  }

  try {
    const mode = mapTransportToGeoapifyMode(transportationMode);
    const waypointPairs = [`${origin.latitude},${origin.longitude}`];
    const seenCoords = new Set([
      `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}`,
      `${destination.latitude.toFixed(4)},${destination.longitude.toFixed(4)}`
    ]);

    if (mode !== 'transit') {
      for (const stop of intermediates) {
        if (typeof stop.lat === 'number' && typeof stop.lng === 'number' && stop.coordinatesVerified) {
          const key = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
          if (!seenCoords.has(key)) {
            seenCoords.add(key);
            waypointPairs.push(`${stop.lat},${stop.lng}`);
          }
        }
        if (waypointPairs.length >= 7) break;
      }
    }

    waypointPairs.push(`${destination.latitude},${destination.longitude}`);
    const waypointsStr = waypointPairs.join('|');

    let feature = await fetchGeoapifyRoute(waypointsStr, mode, apiKey);
    // Fallback to drive routing if transit feed is unavailable for regional/rural corridors
    if (!feature && mode === 'transit') {
      feature = await fetchGeoapifyRoute(
        `${origin.latitude},${origin.longitude}|${destination.latitude},${destination.longitude}`,
        'drive',
        apiKey
      );
    }

    if (!feature || typeof feature.properties?.distance !== 'number') {
      return null;
    }

    const props = feature.properties;
    const legs = Array.isArray(props.legs)
      ? props.legs.map((leg) => ({
          distanceKm: typeof leg.distance === 'number' ? Math.round(leg.distance / 1000) : null,
          durationText: formatDurationSeconds(leg.time)
        }))
      : [];

    // Downsample very dense route polylines slightly if > 600 points to keep JSON payloads light
    let routeCoordinates = extractLeafletCoordinates(feature.geometry);
    if (routeCoordinates.length > 600) {
      const step = Math.ceil(routeCoordinates.length / 600);
      routeCoordinates = routeCoordinates.filter(
        (_pt, idx) => idx % step === 0 || idx === routeCoordinates.length - 1
      );
    }

    return {
      distanceKm: Math.round(props.distance / 1000),
      durationText: formatDurationSeconds(props.time),
      routeCoordinates,
      legs,
      source: 'geoapify_routing_api'
    };
  } catch (_err) {
    return null;
  }
}

async function getRealRoadDistanceKm(origin, destination, transportationMode) {
  return computeRealtimeRoute({ origin, destination, transportationMode });
}

module.exports = {
  getGeoapifyKey,
  getPublicMapsConfig,
  computeRealtimeRoute,
  getRealRoadDistanceKm
};
