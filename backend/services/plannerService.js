const Destination = require('../models/Destination');
const { calculateBudget, TRANSPORT_MODES } = require('./budgetService');
const { computeRealtimeRoute } = require('./mapsService');
const {
  isPlacesConfigured,
  searchPlaceByText,
  fetchLiveDestinationData,
  enhanceDbDestinationLive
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

// Approximate coordinates for common starting towns if not found in Destination collection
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

function haversineDistanceKm(a, b) {
  const toRad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * toRad;
  const dLng = (b.longitude - a.longitude) * toRad;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * toRad) *
      Math.cos(b.latitude * toRad) *
      Math.sin(dLng / 2) ** 2;
  // Multiply straight-line distance by 1.3 as a rough road-route approximation
  return Math.round(12742 * Math.asin(Math.sqrt(x)) * 1.3);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  // Default to Bengaluru coordinates when unknown starting town is entered without Places API
  return {
    name: clean,
    latitude: 12.97,
    longitude: 77.59,
    coordinateSource: 'default_bengaluru_estimate'
  };
}

function buildFoodSuggestions(dest) {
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
      mapUrl: r.mapUrl || r.googleMapsUrl || (typeof r.latitude === 'number' ? `https://www.openstreetmap.org/?mlat=${r.latitude}&mlon=${r.longitude}#map=16/${r.latitude}/${r.longitude}` : ''),
      ratingNote: r.rating ? `Rating: ${r.rating} (${r.userRatingsTotal || 0} reviews)` : (r.address ? 'Verified via Geoapify Places' : 'Local place'),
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

function buildStaySuggestions(dest, budgetCategory) {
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
      mapUrl: s.mapUrl || s.googleMapsUrl || (typeof s.latitude === 'number' ? `https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=16/${s.latitude}/${s.longitude}` : ''),
      ratingNote: s.rating ? `Rating: ${s.rating} (${s.userRatingsTotal || 0} reviews)` : (s.address ? 'Verified via Geoapify Places' : 'Local stay'),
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

/**
 * Generates a complete day-wise Karnataka travel plan from MongoDB destination data.
 */
async function generateTripPlan({
  startingLocation,
  destination,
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

  let dest = null;
  let destinationSource = 'mongodb';
  let placesEnrichedLive = false;

  const dbDest = await resolveDestination(destination);
  if (dbDest) {
    const enhanced = await enhanceDbDestinationLive(dbDest);
    dest = enhanced.dest;
    placesEnrichedLive = enhanced.placesEnrichedLive;
  } else if (isPlacesConfigured()) {
    dest = await fetchLiveDestinationData(destination, interests);
    if (dest) {
      destinationSource = 'geoapify_places_live';
      placesEnrichedLive = true;
    }
  }

  if (!dest) {
    const err = new Error(
      isPlacesConfigured()
        ? `Could not find "${destination}" in the Karnataka database or Geoapify Places.`
        : `Destination "${destination}" was not found in the Karnataka dataset. Configure GEOAPIFY_API_KEY in backend/.env to plan trips to any custom destination.`
    );
    err.statusCode = 404;
    throw err;
  }

  const startPoint = await resolveStartingPoint(startingLocation);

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

  let stops = [...attractionStops, ...gemStops];

  // Prioritize hidden gems first when Photography or matching destination interests are chosen
  if (interests.includes('Photography') || matchesDestinationTags) {
    stops.sort((a, b) => (b.kind === 'gem' ? 1 : 0) - (a.kind === 'gem' ? 1 : 0));
  }

  const slotsPerDay = 3;
  const neededStops = numberOfDays * slotsPerDay;
  while (stops.length < neededStops) {
    const idx = stops.length;
    stops.push({
      n: `${dest.name} local market walk`,
      kind: 'hangout',
      km: 5,
      dur: '1 h',
      fee: 'Free',
      lat: Number((dest.latitude + 0.02).toFixed(4)),
      lng: Number((dest.longitude + ((0.02 * idx) % 0.1)).toFixed(4))
    });
  }

  stops = stops.slice(0, neededStops);

  const realRoute = await computeRealtimeRoute({
    origin: startPoint,
    destination: dest,
    intermediates: stops,
    transportationMode
  });

  const estimatedDistance = realRoute
    ? realRoute.distanceKm
    : haversineDistanceKm(startPoint, dest);
  const distanceSource = realRoute ? realRoute.source : 'haversine_estimate';
  const distanceNote = realRoute
    ? 'Real-time road route and travel time calculated via Geoapify Routing API (fares remain estimates).'
    : 'Estimated straight-line Haversine distance × 1.3 (not live road navigation).';

  const itinerary = [];
  const slotLabels = ['Morning', 'Afternoon', 'Evening'];
  for (let d = 0; d < numberOfDays; d += 1) {
    const dayStops = stops.slice(d * slotsPerDay, d * slotsPerDay + slotsPerDay);
    itinerary.push({
      day: d + 1,
      slots: slotLabels.map((timeOfDay, idx) => ({
        t: timeOfDay,
        ...dayStops[idx]
      })),
      food: `Try ${dest.localFood || 'local Karnataka cuisine'} at a well-reviewed local eatery (sample suggestion).`
    });
  }

  const budget = calculateBudget({
    estimatedDistance,
    numberOfDays,
    numberOfTravellers,
    totalBudget,
    transportationMode,
    travelStyle,
    stopCount: stops.length
  });

  const recommendedGems = sortedGems.map((gem) => ({
    name: gem.name,
    description: gem.description,
    latitude: gem.latitude,
    longitude: gem.longitude,
    interests: gem.interests,
    requiresPermission: Boolean(gem.requiresPermission),
    accessNote: gem.accessNote,
    responsibleTourism: gem.responsibleTourism
  }));

  return {
    startingLocation: startPoint.name,
    startCoordinates: {
      latitude: startPoint.latitude,
      longitude: startPoint.longitude,
      source: startPoint.coordinateSource
    },
    destination: dest.name,
    destinationId: dest._id,
    destinationDetails: {
      name: dest.name,
      district: dest.district,
      region: dest.region,
      bestSeason: dest.bestSeason,
      localFood: dest.localFood,
      latitude: dest.latitude,
      longitude: dest.longitude,
      dataVerified: Boolean(dest.dataVerified)
    },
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
    estimatedTravelDuration: realRoute?.durationText || null,
    routeCoordinates: realRoute?.routeCoordinates || [],
    routeLegs: realRoute?.legs || [],
    distanceNote,
    stops,
    itinerary,
    hiddenGems: recommendedGems,
    budgetBreakdown: budget.breakdown,
    estimatedTotal: budget.estimatedTotal,
    costPerPerson: budget.costPerPerson,
    costPerDay: budget.costPerDay,
    remainingBudget: budget.remainingBudget,
    exceedsBudget: budget.exceedsBudget,
    budgetCategory: budget.budgetCategory,
    rooms: budget.rooms,
    nightlyRate: budget.nightlyRate,
    foodSuggestions: buildFoodSuggestions(dest),
    staySuggestions: buildStaySuggestions(dest, budget.budgetCategory),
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
