const Destination = require('../models/Destination');
const { calculateBudget, TRANSPORT_MODES } = require('./budgetService');
const { computeRealtimeRoute } = require('./mapsService');
const {
  isPlacesConfigured,
  searchPlaceByText,
  fetchLiveDestinationData,
  enhanceDbDestinationLive,
  findPlacesAlongRoute
} = require('./placesService');

const INTEREST_TO_TAGS = {
  'Nature and waterfalls': ['waterfall', 'mountain'],
  Adventure: ['adventure'],
  'Historical places': ['history'],
  Beaches: ['beach'],
  Trekking: ['mountain'],
  Wildlife: ['wildlife'],
  'Food and culture': ['history', 'budget'],
  Photography: ['waterfall', 'mountain', 'beach', 'history'],
  Relaxation: ['beach', 'budget']
};

const FALLBACK_COORDS = {
  bengaluru: { latitude: 12.97, longitude: 77.59, name: 'Bengaluru' },
  bangalore: { latitude: 12.97, longitude: 77.59, name: 'Bengaluru' },
  mysuru: { latitude: 12.3, longitude: 76.65, name: 'Mysore' },
  mangaluru: { latitude: 12.91, longitude: 74.86, name: 'Mangalore' },
  hubballi: { latitude: 15.36, longitude: 75.12, name: 'Hubballi' },
  hubli: { latitude: 15.36, longitude: 75.12, name: 'Hubballi' },
  dharwad: { latitude: 15.46, longitude: 75.01, name: 'Dharwad' },
  tumakuru: { latitude: 13.34, longitude: 77.1, name: 'Tumakuru' },
  ballari: { latitude: 15.14, longitude: 76.92, name: 'Ballari' },
  kalaburagi: { latitude: 17.33, longitude: 76.83, name: 'Kalaburagi' },
  davangere: { latitude: 14.46, longitude: 75.92, name: 'Davangere' }
};

const AVG_SPEED_KMH = {
  'Own car': 50,
  'Taxi / cab': 50,
  'Bike / two-wheeler': 42,
  Bus: 38,
  Train: 52
};

function haversineDistanceKm(a, b) {
  const toRad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * toRad;
  const dLng = (b.longitude - a.longitude) * toRad;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * toRad) *
      Math.cos(b.latitude * toRad) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(x)) * 1.3);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatMinutesText(totalMins) {
  const mins = Math.max(0, Math.round(totalMins));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h} hr ${m} min`;
  if (h > 0) return `${h} hr`;
  return `${m} min`;
}

function parseDurationToMinutes(durationText) {
  if (!durationText) return null;
  let total = 0;
  const hrMatch = String(durationText).match(/(\d+)\s*hr/i);
  const minMatch = String(durationText).match(/(\d+)\s*min/i);
  if (hrMatch) total += parseInt(hrMatch[1], 10) * 60;
  if (minMatch) total += parseInt(minMatch[1], 10);
  return total > 0 ? total : null;
}

async function resolveDestination(nameOrId) {
  const clean = String(nameOrId || '').trim();
  if (!clean) return null;

  if (/^[0-9a-fA-F]{24}$/.test(clean)) {
    const byId = await Destination.findById(clean);
    if (byId) return byId;
  }

  return Destination.findOne({
    name: { $regex: new RegExp(`^${escapeRegex(clean)}$`, 'i') }
  });
}

async function resolveStartingPoint(startingLocation) {
  const clean = String(startingLocation || '').trim();
  const matched = await resolveDestination(clean);
  if (matched) {
    return {
      name: matched.name,
      latitude: matched.latitude,
      longitude: matched.longitude,
      coordinateSource: 'destination_dataset'
    };
  }

  const fallback = FALLBACK_COORDS[clean.toLowerCase()];
  if (fallback) {
    return {
      name: clean,
      latitude: fallback.latitude,
      longitude: fallback.longitude,
      coordinateSource: 'approximate_hub'
    };
  }

  if (isPlacesConfigured()) {
    const liveStart = await searchPlaceByText(`${clean}, India`);
    if (liveStart) {
      return {
        name: liveStart.name,
        latitude: liveStart.latitude,
        longitude: liveStart.longitude,
        coordinateSource: 'geoapify_geocode_live'
      };
    }
  }

  return {
    name: clean,
    latitude: 12.97,
    longitude: 77.59,
    coordinateSource: 'default_bengaluru_estimate'
  };
}

function buildFoodSuggestions(dest, routeRestaurants = []) {
  if (Array.isArray(routeRestaurants) && routeRestaurants.length > 0) {
    return routeRestaurants.map((r) => ({
      name: r.name,
      address: r.address || '',
      cuisine: r.cuisine || dest.localFood || 'Restaurant / Café',
      priceRange: 'Varies',
      signatureDish: dest.localFood || 'Local cuisine',
      latitude: r.latitude,
      longitude: r.longitude,
      distanceFromRouteKm: r.distanceFromRouteKm,
      mapUrl:
        r.mapUrl ||
        (typeof r.latitude === 'number'
          ? `https://www.openstreetmap.org/?mlat=${r.latitude}&mlon=${r.longitude}#map=16/${r.latitude}/${r.longitude}`
          : ''),
      ratingNote:
        typeof r.distanceFromRouteKm === 'number'
          ? `${r.distanceFromRouteKm} km from route · Geoapify Places`
          : 'Along route · Geoapify Places',
      isVerified: true
    }));
  }

  if (Array.isArray(dest.restaurants) && dest.restaurants.length > 0) {
    return dest.restaurants.map((r) => ({
      name: r.name,
      address: r.address || '',
      cuisine: r.cuisine || dest.localFood || 'Karnataka / Local',
      rating: r.rating || null,
      userRatingsTotal: r.userRatingsTotal || null,
      priceRange:
        typeof r.priceLevel === 'number'
          ? ['Budget', 'Affordable', 'Moderate', 'Upscale', 'Fine dining'][r.priceLevel] || 'Local pricing'
          : 'Varies',
      signatureDish: dest.localFood || 'Local cuisine',
      latitude: r.latitude,
      longitude: r.longitude,
      mapUrl:
        r.mapUrl ||
        r.googleMapsUrl ||
        (typeof r.latitude === 'number'
          ? `https://www.openstreetmap.org/?mlat=${r.latitude}&mlon=${r.longitude}#map=16/${r.latitude}/${r.longitude}`
          : ''),
      ratingNote: r.rating
        ? `Rating: ${r.rating} (${r.userRatingsTotal || 0} reviews)`
        : r.address
          ? 'Verified via Geoapify Places'
          : 'Local place',
      isVerified: true
    }));
  }

  const dish = dest.localFood || 'Local Karnataka meal';
  return [
    {
      name: `Local ${dish} house`,
      cuisine: 'Local cuisine',
      priceRange: '₹150–400 (estimate)',
      signatureDish: dish,
      ratingNote: 'Rating: not verified (add GEOAPIFY_API_KEY for live Places)',
      isVerified: false
    },
    {
      name: 'Estate-side café',
      cuisine: 'Café / snacks',
      priceRange: '₹100–300 (estimate)',
      signatureDish: dish,
      ratingNote: 'Rating: not verified (add GEOAPIFY_API_KEY for live Places)',
      isVerified: false
    },
    {
      name: 'Highway family restaurant',
      cuisine: 'South Indian meals',
      priceRange: '₹120–350 (estimate)',
      signatureDish: dish,
      ratingNote: 'Rating: not verified (add GEOAPIFY_API_KEY for live Places)',
      isVerified: false
    }
  ];
}

function buildStaySuggestions(dest, budgetCategory, routeHotels = []) {
  if (Array.isArray(routeHotels) && routeHotels.length > 0) {
    return routeHotels.map((s) => ({
      name: s.name,
      address: s.address || '',
      amenities: s.address || s.category,
      category: s.category || budgetCategory,
      estimatedNightlyRate: { Budget: 900, Standard: 2400, Premium: 6500 }[s.category || budgetCategory],
      latitude: s.latitude,
      longitude: s.longitude,
      distanceFromRouteKm: s.distanceFromRouteKm,
      mapUrl:
        s.mapUrl ||
        (typeof s.latitude === 'number'
          ? `https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=16/${s.latitude}/${s.longitude}`
          : ''),
      ratingNote:
        typeof s.distanceFromRouteKm === 'number'
          ? `${s.distanceFromRouteKm} km from route · Geoapify Places`
          : 'Along route · Geoapify Places',
      isVerified: true
    }));
  }

  if (Array.isArray(dest.stays) && dest.stays.length > 0) {
    const matched = dest.stays.filter((s) => s.category === budgetCategory);
    const list = matched.length ? matched : dest.stays.slice(0, 3);
    return list.map((s) => ({
      name: s.name,
      address: s.address || '',
      amenities: s.address || s.category,
      category: s.category,
      rating: s.rating || null,
      userRatingsTotal: s.userRatingsTotal || null,
      estimatedNightlyRate: s.estimatedNightlyRate || { Budget: 900, Standard: 2400, Premium: 6500 }[budgetCategory],
      latitude: s.latitude,
      longitude: s.longitude,
      mapUrl:
        s.mapUrl ||
        s.googleMapsUrl ||
        (typeof s.latitude === 'number'
          ? `https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=16/${s.latitude}/${s.longitude}`
          : ''),
      ratingNote: s.rating
        ? `Rating: ${s.rating} (${s.userRatingsTotal || 0} reviews)`
        : s.address
          ? 'Verified via Geoapify Places'
          : 'Local stay',
      isVerified: true
    }));
  }

  const catalog = {
    Budget: [
      { name: 'Backpacker hostel (sample)', amenities: 'Wi-Fi, shared bath', estimatedNightlyRate: 900 },
      { name: 'Homestay (sample)', amenities: 'Meals, garden', estimatedNightlyRate: 1500 }
    ],
    Standard: [
      { name: 'Mid-range hotel (sample)', amenities: 'AC, breakfast, parking', estimatedNightlyRate: 2400 },
      { name: 'Family homestay (sample)', amenities: 'Home food, views', estimatedNightlyRate: 2000 }
    ],
    Premium: [
      { name: 'Premium resort (sample)', amenities: 'Pool, spa, restaurant', estimatedNightlyRate: 6500 },
      { name: 'Boutique estate stay (sample)', amenities: 'Guided walks, meals', estimatedNightlyRate: 5500 }
    ]
  };

  return (catalog[budgetCategory] || catalog.Standard).map((stay) => ({
    ...stay,
    ratingNote: 'Rating: not verified (add GEOAPIFY_API_KEY for live Places)',
    isVerified: false
  }));
}

function scoreGemForInterests(gem, interests) {
  if (!interests || interests.length === 0) return 0;
  const gemInterests = Array.isArray(gem.interests) ? gem.interests : [];
  return interests.reduce((score, interest) => {
    return score + (gemInterests.includes(interest) ? 2 : 0);
  }, 0);
}

function buildStopsForSingleDestination(dest, interests) {
  const interestTags = interests.flatMap((i) => INTEREST_TO_TAGS[i] || []);
  const destTags = dest.tags && dest.tags.length ? dest.tags : dest.category || [];
  const matchesDestinationTags = interestTags.some((t) => destTags.includes(t));

  const attrDetailMap = new Map(
    (dest.attractionDetails || []).map((a) => [String(a.name).toLowerCase(), a])
  );

  const attractionStops = (dest.popularAttractions || []).map((name, idx) => {
    const detail = attrDetailMap.get(String(name).toLowerCase());
    const hasCoords =
      detail &&
      typeof detail.latitude === 'number' &&
      typeof detail.longitude === 'number';
    return {
      n: name,
      destName: dest.name,
      kind: 'attraction',
      km: 6 + idx * 7,
      dur: '1.5–2 h',
      fee: detail?.entryFee || 'Varies (est. ₹0–100)',
      lat: hasCoords ? detail.latitude : dest.latitude,
      lng: hasCoords ? detail.longitude : dest.longitude,
      coordinatesVerified: Boolean(hasCoords && detail.coordinatesVerified),
      rating: detail?.rating || null
    };
  });

  const sortedGems = [...(dest.hiddenGems || [])].sort(
    (a, b) => scoreGemForInterests(b, interests) - scoreGemForInterests(a, interests)
  );

  const gemStops = sortedGems.map((gem, idx) => {
    const hasCoords = typeof gem.latitude === 'number' && typeof gem.longitude === 'number';
    return {
      n: gem.name,
      destName: dest.name,
      kind: 'gem',
      km: 10 + idx * 8,
      dur: '1–2 h',
      fee: gem.requiresPermission
        ? 'Permit / guide fee may apply'
        : 'Usually free / small fee',
      lat: hasCoords ? gem.latitude : dest.latitude,
      lng: hasCoords ? gem.longitude : dest.longitude,
      coordinatesVerified: Boolean(hasCoords && gem.coordinatesVerified),
      requiresPermission: Boolean(gem.requiresPermission),
      accessNote: gem.accessNote || ''
    };
  });

  const combined = [...attractionStops, ...gemStops];
  if (interests.includes('Photography') || matchesDestinationTags) {
    combined.sort((a, b) => (b.kind === 'gem' ? 1 : 0) - (a.kind === 'gem' ? 1 : 0));
  }

  return { stops: combined, sortedGems };
}

function buildTravelTimeSummary({
  startPoint,
  resolvedDests,
  estimatedDistance,
  realRouteDurationText,
  transportationMode,
  numberOfDays,
  stopCount
}) {
  const speed = AVG_SPEED_KMH[transportationMode] || 48;
  const parsedMinutes = parseDurationToMinutes(realRouteDurationText);
  const oneWayTravelMinutes = parsedMinutes ?? Math.max(15, Math.round((estimatedDistance / speed) * 60));

  const lastDest = resolvedDests[resolvedDests.length - 1];
  const returnDistanceKm = haversineDistanceKm(lastDest, startPoint);
  const returnMinutes = Math.max(15, Math.round((returnDistanceKm / speed) * 60));
  const roundTripTravelMinutes = oneWayTravelMinutes + returnMinutes;

  const oneWayTravelHours = Number((oneWayTravelMinutes / 60).toFixed(1));
  const roundTripTravelHours = Number((roundTripTravelMinutes / 60).toFixed(1));
  const totalSightseeingHours = Number((stopCount * 1.75).toFixed(1));
  const totalRequiredHours = Number((roundTripTravelHours + totalSightseeingHours).toFixed(1));
  const availableDaylightHours = numberOfDays * 11;

  const isLongDistance = estimatedDistance >= 150 || roundTripTravelHours >= 5;

  let feasibilityWarning = null;
  const destCount = resolvedDests.length;

  if (
    numberOfDays <= 2 &&
    (roundTripTravelHours >= numberOfDays * 5.5 ||
      totalRequiredHours > availableDaylightHours ||
      (destCount >= 2 && numberOfDays === 1) ||
      (destCount === 3 && numberOfDays <= 2) ||
      (estimatedDistance >= 200 && numberOfDays === 1))
  ) {
    const recommendedDays = Math.min(7, Math.max(numberOfDays + 1, Math.ceil(totalRequiredHours / 8.5)));
    feasibilityWarning =
      `In ${numberOfDays} day${numberOfDays > 1 ? 's' : ''}, visiting all ${stopCount} stops across ${
        destCount > 1 ? `${destCount} destinations` : resolvedDests[0].name
      } while completing ~${formatMinutesText(roundTripTravelMinutes)} of round-trip travel (~${estimatedDistance + returnDistanceKm} km total) will not all be realistically possible. ` +
      `Expect heavy rushing or skipped sights. Consider extending your trip to ${recommendedDays} days or choosing fewer stops/destinations.`;
  } else if (totalRequiredHours > availableDaylightHours + 2) {
    feasibilityWarning =
      `Tight schedule: combined travel (~${formatMinutesText(roundTripTravelMinutes)}) and sightseeing (~${totalSightseeingHours} hr) may exceed comfortable daylight hours for ${numberOfDays} days. Consider trimming a few stops.`;
  }

  return {
    oneWayDistanceKm: estimatedDistance,
    returnDistanceKm,
    totalRoundTripDistanceKm: estimatedDistance + returnDistanceKm,
    oneWayTravelMinutes,
    oneWayTravelText: formatMinutesText(oneWayTravelMinutes),
    roundTripTravelMinutes,
    roundTripTravelText: formatMinutesText(roundTripTravelMinutes),
    totalSightseeingHours,
    isLongDistance,
    isFeasible: !feasibilityWarning,
    feasibilityWarning
  };
}

/**
 * Generates a complete day-wise travel plan supporting 1 to 3 destinations,
 * route-adjacent restaurants & hotels, and travel-time feasibility warnings.
 */
async function generateTripPlan({
  startingLocation,
  destination,
  destinations,
  numberOfDays,
  numberOfTravellers,
  totalBudget,
  transportationMode,
  interests = [],
  travelStyle = ''
}) {
  if (!TRANSPORT_MODES[transportationMode]) {
    const err = new Error(`Unsupported transportation mode: ${transportationMode}`);
    err.statusCode = 400;
    throw err;
  }

  const rawList =
    Array.isArray(destinations) && destinations.length
      ? destinations
      : [destination];

  const requestedNames = [];
  const seenNames = new Set();
  for (const item of rawList) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    requestedNames.push(clean);
  }

  if (requestedNames.length === 0 || requestedNames.length > 3) {
    const err = new Error('Please choose between 1 and 3 destinations.');
    err.statusCode = 400;
    throw err;
  }

  const resolvedDests = [];
  let anyFromLivePlaces = false;
  let allFromLivePlaces = true;
  let placesEnrichedLive = false;

  for (const name of requestedNames) {
    const dbDest = await resolveDestination(name);
    if (dbDest) {
      allFromLivePlaces = false;
      const enhanced = await enhanceDbDestinationLive(dbDest);
      resolvedDests.push(enhanced.dest);
      if (enhanced.placesEnrichedLive) placesEnrichedLive = true;
    } else if (isPlacesConfigured()) {
      const liveDest = await fetchLiveDestinationData(name, interests);
      if (liveDest) {
        anyFromLivePlaces = true;
        placesEnrichedLive = true;
        resolvedDests.push(liveDest);
      } else {
        const err = new Error(`Could not find "${name}" in the Karnataka database or Geoapify Places.`);
        err.statusCode = 404;
        throw err;
      }
    } else {
      const err = new Error(
        `Destination "${name}" was not found in the Karnataka dataset. Configure GEOAPIFY_API_KEY in backend/.env to plan trips to any custom destination.`
      );
      err.statusCode = 404;
      throw err;
    }
  }

  const primaryDest = resolvedDests[0];
  const destinationSource = allFromLivePlaces
    ? 'geoapify_places_live'
    : anyFromLivePlaces
      ? 'hybrid'
      : 'mongodb';

  const startPoint = await resolveStartingPoint(startingLocation);

  // Allocate whole days sequentially so each day visits places from ONLY ONE destination
  const perDestData = resolvedDests.map((d) => buildStopsForSingleDestination(d, interests));
  const slotsPerDay = 3;
  const destCount = resolvedDests.length;
  const dayAssignments = [];

  if (numberOfDays >= destCount) {
    const base = Math.floor(numberOfDays / destCount);
    const rem = numberOfDays % destCount;
    for (let i = 0; i < destCount; i += 1) {
      const daysForDest = base + (i < rem ? 1 : 0);
      for (let k = 0; k < daysForDest; k += 1) {
        dayAssignments.push(i);
      }
    }
  } else {
    for (let d = 0; d < numberOfDays; d += 1) {
      dayAssignments.push(d);
    }
  }

  const stopCursors = new Array(destCount).fill(0);
  const stops = [];
  const itineraryDayBuckets = [];

  for (let d = 0; d < numberOfDays; d += 1) {
    const destIdx = dayAssignments[d];
    const destObj = resolvedDests[destIdx];
    const destPool = perDestData[destIdx].stops;
    const dayStops = [];

    for (let slotIdx = 0; slotIdx < slotsPerDay; slotIdx += 1) {
      const cursor = stopCursors[destIdx];
      if (cursor < destPool.length) {
        dayStops.push(destPool[cursor]);
        stopCursors[destIdx] += 1;
      } else {
        dayStops.push({
          n: `${destObj.name} local market walk`,
          destName: destObj.name,
          kind: 'hangout',
          km: 5,
          dur: '1 h',
          fee: 'Free',
          lat: destObj.latitude,
          lng: destObj.longitude,
          coordinatesVerified: false
        });
      }
    }

    stops.push(...dayStops);
    itineraryDayBuckets.push({
      day: d + 1,
      destObj,
      dayStops
    });
  }

  // Build route waypoints: intermediate destinations + verified attraction/gem stops
  const intermediateTargets = [
    ...resolvedDests.slice(0, -1).map((d) => ({
      lat: d.latitude,
      lng: d.longitude,
      coordinatesVerified: true
    })),
    ...stops.filter((s) => s.coordinatesVerified)
  ];

  const lastDest = resolvedDests[resolvedDests.length - 1];
  const realRoute = await computeRealtimeRoute({
    origin: startPoint,
    destination: lastDest,
    intermediates: intermediateTargets,
    transportationMode
  });

  // Fallback leg-by-leg Haversine distance across start -> dest1 -> dest2 -> dest3
  let fallbackDistance = 0;
  let prev = startPoint;
  for (const d of resolvedDests) {
    fallbackDistance += haversineDistanceKm(prev, d);
    prev = d;
  }

  const estimatedDistance = realRoute ? realRoute.distanceKm : fallbackDistance;
  const distanceSource = realRoute ? realRoute.source : 'haversine_estimate';
  const distanceNote = realRoute
    ? 'Real-time road route and travel time calculated via Geoapify Routing API (fares remain estimates).'
    : 'Estimated straight-line Haversine distance × 1.3 (not live road navigation).';

  const { routeRestaurants, routeHotels } = await findPlacesAlongRoute(
    realRoute?.routeCoordinates || [],
    [startPoint, ...resolvedDests]
  );

  const slotLabels = ['Morning', 'Afternoon', 'Evening'];
  const itinerary = itineraryDayBuckets.map(({ day, destObj, dayStops }) => ({
    day,
    destination: destObj.name,
    destinations: [destObj.name],
    slots: slotLabels.map((timeOfDay, idx) => ({
      t: timeOfDay,
      ...dayStops[idx]
    })),
    food: `Try ${destObj.localFood || 'local Karnataka cuisine'} at a well-reviewed local eatery (sample suggestion).`
  }));

  const budget = calculateBudget({
    estimatedDistance,
    numberOfDays,
    numberOfTravellers,
    totalBudget,
    transportationMode,
    travelStyle,
    stopCount: stops.length
  });

  const recommendedGems = perDestData.flatMap((bucket, idx) =>
    bucket.sortedGems.map((gem) => ({
      destinationName: resolvedDests[idx].name,
      name: gem.name,
      description: gem.description,
      latitude: gem.latitude,
      longitude: gem.longitude,
      interests: gem.interests,
      requiresPermission: Boolean(gem.requiresPermission),
      accessNote: gem.accessNote,
      responsibleTourism: gem.responsibleTourism
    }))
  );

  const travelTimeSummary = buildTravelTimeSummary({
    startPoint,
    resolvedDests,
    estimatedDistance,
    realRouteDurationText: realRoute?.durationText || null,
    transportationMode,
    numberOfDays,
    stopCount: stops.length
  });

  const destinationLabel = resolvedDests.map((d) => d.name).join(' → ');

  return {
    startingLocation: startPoint.name,
    startCoordinates: {
      latitude: startPoint.latitude,
      longitude: startPoint.longitude,
      source: startPoint.coordinateSource
    },
    destination: destinationLabel,
    destinations: resolvedDests.map((d) => d.name),
    destinationId: primaryDest._id || null,
    destinationDetails: {
      name: primaryDest.name,
      district: primaryDest.district,
      region: primaryDest.region,
      bestSeason: primaryDest.bestSeason,
      localFood: primaryDest.localFood,
      latitude: primaryDest.latitude,
      longitude: primaryDest.longitude,
      image: primaryDest.image || 'assets/mountains.jpg',
      dataVerified: Boolean(primaryDest.dataVerified)
    },
    destinationsDetails: resolvedDests.map((d) => ({
      name: d.name,
      district: d.district,
      region: d.region,
      bestSeason: d.bestSeason,
      localFood: d.localFood,
      latitude: d.latitude,
      longitude: d.longitude,
      image: d.image || 'assets/mountains.jpg',
      dataVerified: Boolean(d.dataVerified)
    })),
    numberOfDays,
    numberOfTravellers,
    totalBudget,
    transportationMode,
    transportationLabel: budget.transportationLabel,
    interests,
    estimatedDistance,
    distanceSource,
    destinationSource,
    placesEnrichedLive,
    estimatedTravelDuration: realRoute?.durationText || travelTimeSummary.oneWayTravelText,
    travelTimeSummary,
    routeCoordinates: realRoute?.routeCoordinates || [],
    routeLegs: realRoute?.legs || [],
    distanceNote,
    stops,
    itinerary,
    hiddenGems: recommendedGems,
    routeRestaurants,
    routeHotels,
    budgetBreakdown: budget.breakdown,
    estimatedTotal: budget.estimatedTotal,
    costPerPerson: budget.costPerPerson,
    costPerDay: budget.costPerDay,
    remainingBudget: budget.remainingBudget,
    exceedsBudget: budget.exceedsBudget,
    budgetCategory: budget.budgetCategory,
    rooms: budget.rooms,
    nightlyRate: budget.nightlyRate,
    foodSuggestions: buildFoodSuggestions(primaryDest, routeRestaurants),
    staySuggestions: buildStaySuggestions(primaryDest, budget.budgetCategory, routeHotels),
    responsibleTravel:
      'Carry your waste back, avoid plastics, stay on marked trails, honour temple and village customs, and never enter forest or restricted zones without permission.',
    isEstimate: true
  };
}

module.exports = {
  generateTripPlan,
  haversineDistanceKm,
  resolveDestination
};
