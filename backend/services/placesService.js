const PLACEHOLDER_KEYS = new Set([
  '',
  'your_geoapify_api_key'
]);

function getPlacesApiKey() {
  const clean = String(process.env.GEOAPIFY_API_KEY || '').trim();
  return PLACEHOLDER_KEYS.has(clean) ? '' : clean;
}

function isPlacesConfigured() {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_APIS_IN_TEST !== 'true') {
    return false;
  }
  return Boolean(getPlacesApiKey());
}

function buildOsmUrl(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return '';
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`;
}

function normalizeGeocodeFeature(feature) {
  const p = feature?.properties;
  if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number') return null;
  return {
    name: p.city || p.town || p.village || p.name || p.address_line1 || p.formatted,
    placeId: p.place_id || '',
    address: p.formatted || [p.address_line1, p.address_line2].filter(Boolean).join(', '),
    latitude: p.lat,
    longitude: p.lon,
    mapUrl: buildOsmUrl(p.lat, p.lon)
  };
}

function normalizePlaceFeature(feature) {
  const p = feature?.properties;
  if (!p || !p.name || typeof p.lat !== 'number' || typeof p.lon !== 'number') return null;
  const raw = p.datasource?.raw || {};
  const categories = Array.isArray(p.categories) ? p.categories : [];

  return {
    name: p.name,
    placeId: p.place_id || '',
    address: p.formatted || [p.address_line1, p.address_line2].filter(Boolean).join(', '),
    latitude: p.lat,
    longitude: p.lon,
    categories,
    cuisine: raw.cuisine || '',
    openingHours: raw.opening_hours || '',
    website: raw.website || p.website || '',
    mapUrl: buildOsmUrl(p.lat, p.lon)
  };
}

/**
 * Resolves a city, town, or landmark using Geoapify Geocoding API v1.
 */
async function searchPlaceByText(textQuery) {
  const apiKey = getPlacesApiKey();
  if (!apiKey || !textQuery) return null;

  try {
    const url = new URL('https://api.geoapify.com/v1/geocode/search');
    url.searchParams.set('text', textQuery);
    url.searchParams.set('filter', 'countrycode:in');
    url.searchParams.set('limit', '1');
    url.searchParams.set('apiKey', apiKey);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data.features) ? data.features[0] : null;
    return normalizeGeocodeFeature(first);
  } catch (_err) {
    return null;
  }
}

/**
 * Searches nearby POIs around a coordinate using Geoapify Places API v2.
 */
async function searchNearbyPlaces(lat, lon, categories, radiusMeters = 15000, limit = 6) {
  const apiKey = getPlacesApiKey();
  if (!apiKey || typeof lat !== 'number' || typeof lon !== 'number') return [];

  try {
    const url = new URL('https://api.geoapify.com/v2/places');
    url.searchParams.set('categories', categories);
    url.searchParams.set('filter', `circle:${lon},${lat},${radiusMeters}`);
    url.searchParams.set('bias', `proximity:${lon},${lat}`);
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('apiKey', apiKey);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data.features)) return [];

    const seen = new Set();
    const list = [];
    for (const f of data.features) {
      const normalized = normalizePlaceFeature(f);
      if (!normalized) continue;
      const key = normalized.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(normalized);
    }
    return list;
  } catch (_err) {
    return [];
  }
}

function buildFoodList(places, localFoodLabel = 'Local cuisine') {
  return places.map((r) => ({
    name: r.name,
    address: r.address,
    cuisine: r.cuisine || localFoodLabel,
    latitude: r.latitude,
    longitude: r.longitude,
    placeId: r.placeId,
    mapUrl: r.mapUrl
  }));
}

function inferStayCategory(categories = []) {
  const joined = categories.join(',').toLowerCase();
  if (joined.includes('hostel') || joined.includes('guest_house') || joined.includes('camping')) {
    return 'Budget';
  }
  if (joined.includes('resort')) {
    return 'Premium';
  }
  return 'Standard';
}

function buildStayList(places) {
  return places.map((s) => ({
    name: s.name,
    address: s.address,
    category: inferStayCategory(s.categories),
    latitude: s.latitude,
    longitude: s.longitude,
    placeId: s.placeId,
    mapUrl: s.mapUrl
  }));
}

/**
 * Fetches live destination details, attractions, hidden gems, restaurants, and stays
 * for ANY destination using Geoapify Geocoding & Places API v2 when not in MongoDB.
 */
async function fetchLiveDestinationData(destinationName, interests = []) {
  if (!isPlacesConfigured()) return null;

  const center = await searchPlaceByText(`${destinationName}, India`);
  if (!center) return null;

  const [attractionsRaw, gemsRaw, restaurantsRaw, staysRaw, photoUrl] = await Promise.all([
    searchNearbyPlaces(
      center.latitude,
      center.longitude,
      'tourism.attraction,tourism.sights,heritage',
      25000,
      6
    ),
    searchNearbyPlaces(
      center.latitude,
      center.longitude,
      'natural,tourism.attraction.viewpoint,leisure.park',
      25000,
      6
    ),
    searchNearbyPlaces(
      center.latitude,
      center.longitude,
      'catering.restaurant,catering.cafe',
      15000,
      5
    ),
    searchNearbyPlaces(
      center.latitude,
      center.longitude,
      'accommodation.hotel,accommodation.guest_house,accommodation.hostel',
      15000,
      6
    ),
    fetchPlacePhoto(center.name || destinationName)
  ]);

  const seenNames = new Set();
  const attractionDetails = [];
  for (const a of attractionsRaw) {
    const key = a.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    attractionDetails.push({
      name: a.name,
      description: a.address || '',
      latitude: a.latitude,
      longitude: a.longitude,
      coordinatesVerified: true,
      placeId: a.placeId,
      formattedAddress: a.address
    });
  }

  const hiddenGems = [];
  for (const g of gemsRaw) {
    const key = g.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    hiddenGems.push({
      name: g.name,
      description: g.address ? `Natural / offbeat spot · ${g.address}` : `Offbeat place near ${center.name}.`,
      latitude: g.latitude,
      longitude: g.longitude,
      coordinatesVerified: true,
      placeId: g.placeId,
      formattedAddress: g.address,
      interests,
      requiresPermission: false,
      accessNote: 'Check local access hours and weather conditions before visiting.',
      responsibleTourism:
        'Carry back all waste, avoid single-use plastics, stay on marked paths, and respect local customs.'
    });
  }

  return {
    _id: null,
    name: center.name || destinationName,
    district: center.address || center.name,
    region: 'Live Search',
    description: `${center.name} (${center.address}) — live places discovered via Geoapify Places API.`,
    tags: [],
    category: [],
    popularAttractions: attractionDetails.map((a) => a.name),
    attractionDetails,
    hiddenGems,
    restaurants: buildFoodList(restaurantsRaw),
    stays: buildStayList(staysRaw),
    bestSeason: 'Check local seasonal conditions',
    averageDailyBudget: 2500,
    latitude: center.latitude,
    longitude: center.longitude,
    placeId: center.placeId,
    localFood: 'local regional cuisine',
    image: photoUrl || 'assets/mountains.jpg',
    dataVerified: true,
    isLiveApiData: true
  };
}

/**
 * Enhances an existing MongoDB destination in-memory with live Geoapify Places
 * coordinates, restaurants, and stays WITHOUT modifying the database records.
 */
async function enhanceDbDestinationLive(destDoc) {
  const plain = typeof destDoc.toObject === 'function' ? destDoc.toObject() : { ...destDoc };
  if (!isPlacesConfigured()) {
    return { dest: plain, placesEnrichedLive: false };
  }

  let enrichedAny = false;
  const tasks = [];

  if (!Array.isArray(plain.restaurants) || plain.restaurants.length === 0) {
    tasks.push(
      searchNearbyPlaces(
        plain.latitude,
        plain.longitude,
        'catering.restaurant,catering.cafe',
        15000,
        5
      ).then((list) => {
        if (list.length) {
          plain.restaurants = buildFoodList(list, plain.localFood || 'Local cuisine');
          enrichedAny = true;
        }
      })
    );
  }

  if (!Array.isArray(plain.stays) || plain.stays.length === 0) {
    tasks.push(
      searchNearbyPlaces(
        plain.latitude,
        plain.longitude,
        'accommodation.hotel,accommodation.guest_house,accommodation.hostel',
        15000,
        6
      ).then((list) => {
        if (list.length) {
          plain.stays = buildStayList(list);
          enrichedAny = true;
        }
      })
    );
  }

  const existingDetails = new Map(
    (plain.attractionDetails || []).map((a) => [String(a.name).toLowerCase(), a])
  );
  const missingAttractions = (plain.popularAttractions || [])
    .filter((name) => {
      const d = existingDetails.get(String(name).toLowerCase());
      return !d || !d.coordinatesVerified;
    })
    .slice(0, 3);

  for (const attrName of missingAttractions) {
    tasks.push(
      searchPlaceByText(`${attrName}, ${plain.name}, ${plain.district || 'Karnataka'}, India`).then(
        (hit) => {
          if (hit) {
            plain.attractionDetails = plain.attractionDetails || [];
            plain.attractionDetails.push({
              name: attrName,
              latitude: hit.latitude,
              longitude: hit.longitude,
              coordinatesVerified: true,
              placeId: hit.placeId,
              formattedAddress: hit.address
            });
            enrichedAny = true;
          }
        }
      )
    );
  }

  const missingGems = (plain.hiddenGems || [])
    .filter((g) => !g.coordinatesVerified)
    .slice(0, 3);

  for (const gem of missingGems) {
    const cleanName = String(gem.name || '').replace(/\s*\([^)]*\)/g, '').trim();
    tasks.push(
      searchPlaceByText(`${cleanName}, ${plain.name}, ${plain.district || 'Karnataka'}, India`).then(
        (hit) => {
          if (hit) {
            gem.latitude = hit.latitude;
            gem.longitude = hit.longitude;
            gem.coordinatesVerified = true;
            gem.placeId = hit.placeId;
            gem.formattedAddress = hit.address;
            enrichedAny = true;
          }
        }
      )
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return { dest: plain, placesEnrichedLive: enrichedAny };
}

async function fetchPlacePhoto(placeName) {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_APIS_IN_TEST !== 'true') {
    return null;
  }
  try {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('titles', String(placeName || '').trim());
    url.searchParams.set('prop', 'pageimages');
    url.searchParams.set('piprop', 'thumbnail');
    url.searchParams.set('pithumbsize', '800');
    url.searchParams.set('redirects', '1');
    url.searchParams.set('format', 'json');

    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': 'FootprintTravelPlanner/1.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages || {};
    for (const page of Object.values(pages)) {
      const src = page?.thumbnail?.source;
      if (src && !src.toLowerCase().endsWith('.svg')) {
        return src;
      }
    }
    return null;
  } catch (_err) {
    return null;
  }
}

function pointToSegmentKm(lat, lon, lat1, lon1, lat2, lon2) {
  const cosLat = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * cosLat;

  const px = (lon - lon1) * kmPerDegLon;
  const py = (lat - lat1) * kmPerDegLat;
  const dx = (lon2 - lon1) * kmPerDegLon;
  const dy = (lat2 - lat1) * kmPerDegLat;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  }
  const projX = t * dx;
  const projY = t * dy;
  return Math.hypot(px - projX, py - projY);
}

function minDistanceToRouteKm(lat, lon, routePts) {
  if (!Array.isArray(routePts) || routePts.length === 0) return null;
  if (routePts.length === 1) {
    return Number(
      pointToSegmentKm(lat, lon, routePts[0][0], routePts[0][1], routePts[0][0], routePts[0][1]).toFixed(2)
    );
  }
  let minKm = Infinity;
  // Step cleanly if route has hundreds of vertices
  const step = routePts.length > 120 ? Math.ceil(routePts.length / 120) : 1;
  for (let i = 0; i < routePts.length - 1; i += step) {
    const a = routePts[i];
    const b = routePts[Math.min(i + step, routePts.length - 1)];
    const d = pointToSegmentKm(lat, lon, a[0], a[1], b[0], b[1]);
    if (d < minKm) minKm = d;
  }
  return Number.isFinite(minKm) ? Number(minKm.toFixed(2)) : null;
}

/**
 * Finds restaurants/cafes and optional hotels/stays closest to the highlighted route
 * using Geoapify Places API v2 along sampled corridor points.
 */
async function findPlacesAlongRoute(routeCoordinates = [], fallbackPoints = []) {
  if (!isPlacesConfigured()) {
    return { routeRestaurants: [], routeHotels: [] };
  }

  const pts =
    Array.isArray(routeCoordinates) && routeCoordinates.length >= 2
      ? routeCoordinates
      : fallbackPoints
          .filter((p) => typeof p?.latitude === 'number' && typeof p?.longitude === 'number')
          .map((p) => [p.latitude, p.longitude]);

  if (pts.length < 2) {
    return { routeRestaurants: [], routeHotels: [] };
  }

  // Sample 3 corridor points along the route (30%, 60%, 88% of path)
  const ratios = [0.3, 0.6, 0.88];
  const sampleCoords = ratios.map((r) => pts[Math.min(pts.length - 1, Math.floor((pts.length - 1) * r))]);

  const foodPromises = sampleCoords.map(([lat, lon]) =>
    searchNearbyPlaces(lat, lon, 'catering.restaurant,catering.cafe', 6000, 6)
  );
  const hotelPromises = sampleCoords.map(([lat, lon]) =>
    searchNearbyPlaces(
      lat,
      lon,
      'accommodation.hotel,accommodation.guest_house,accommodation.hostel',
      6000,
      5
    )
  );

  const [foodGroups, hotelGroups] = await Promise.all([
    Promise.allSettled(foodPromises),
    Promise.allSettled(hotelPromises)
  ]);

  const dedupSort = (groups, mapper, maxCount) => {
    const seen = new Set();
    const items = [];
    for (const res of groups) {
      if (res.status !== 'fulfilled') continue;
      for (const p of res.value) {
        const key = (p.placeId || p.name).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const distanceFromRouteKm = minDistanceToRouteKm(p.latitude, p.longitude, pts);
        items.push({ ...mapper(p), distanceFromRouteKm });
      }
    }
    return items
      .sort((a, b) => (a.distanceFromRouteKm ?? 999) - (b.distanceFromRouteKm ?? 999))
      .slice(0, maxCount);
  };

  const routeRestaurants = dedupSort(
    foodGroups,
    (r) => ({
      name: r.name,
      address: r.address,
      cuisine: r.cuisine || 'Restaurant / Café',
      latitude: r.latitude,
      longitude: r.longitude,
      placeId: r.placeId,
      mapUrl: r.mapUrl
    }),
    10
  );

  const routeHotels = dedupSort(
    hotelGroups,
    (h) => ({
      name: h.name,
      address: h.address,
      category: inferStayCategory(h.categories),
      latitude: h.latitude,
      longitude: h.longitude,
      placeId: h.placeId,
      mapUrl: h.mapUrl
    }),
    8
  );

  return { routeRestaurants, routeHotels };
}

module.exports = {
  getPlacesApiKey,
  isPlacesConfigured,
  searchPlaceByText,
  searchNearbyPlaces,
  fetchLiveDestinationData,
  enhanceDbDestinationLive,
  fetchPlacePhoto,
  minDistanceToRouteKm,
  findPlacesAlongRoute
};
