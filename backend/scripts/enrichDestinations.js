require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Destination = require('../models/Destination');
const {
  getPlacesApiKey,
  searchPlaceByText,
  searchNearbyPlaces
} = require('../services/placesService');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function enrichDestinations() {
  const apiKey = getPlacesApiKey();
  if (!apiKey) {
    throw new Error('GEOAPIFY_API_KEY is not configured in backend/.env');
  }

  await connectDB();

  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const force = process.argv.includes('--force');
  const filter = onlyArg
    ? { name: new RegExp(`^${onlyArg.split('=')[1]}$`, 'i') }
    : force
      ? {}
      : { dataVerified: { $ne: true } };

  const destinations = await Destination.find(filter).sort({ name: 1 });
  if (!destinations.length) {
    console.log('All destinations are already enriched (pass --force to refresh).');
    return;
  }

  console.log(`Enriching ${destinations.length} destinations with Geoapify Geocoding & Places API...`);

  for (const dest of destinations) {
    try {
      const center = await searchPlaceByText(`${dest.name}, ${dest.district} district, Karnataka, India`);
      if (center) {
        dest.latitude = center.latitude;
        dest.longitude = center.longitude;
        dest.placeId = center.placeId || dest.placeId;
      }
      await sleep(120);

      // Enrich popular attractions
      const attractionDetails = [];
      for (const attrName of dest.popularAttractions || []) {
        const hit = await searchPlaceByText(`${attrName}, ${dest.name}, ${dest.district}, Karnataka, India`);
        if (hit) {
          attractionDetails.push({
            name: attrName,
            latitude: hit.latitude,
            longitude: hit.longitude,
            coordinatesVerified: true,
            placeId: hit.placeId || '',
            formattedAddress: hit.address || ''
          });
        } else {
          attractionDetails.push({ name: attrName, coordinatesVerified: false });
        }
        await sleep(120);
      }
      dest.attractionDetails = attractionDetails;

      // Enrich hidden gems
      for (const gem of dest.hiddenGems || []) {
        const cleanGemName = gem.name.replace(/\s*\([^)]*\)/g, '').trim();
        const hit = await searchPlaceByText(`${cleanGemName}, ${dest.name}, ${dest.district}, Karnataka, India`);
        if (hit) {
          gem.latitude = hit.latitude;
          gem.longitude = hit.longitude;
          gem.coordinatesVerified = true;
          gem.placeId = hit.placeId || '';
          gem.formattedAddress = hit.address || '';
        }
        await sleep(120);
      }

      // Enrich nearby restaurants & cafés
      const rawFood = await searchNearbyPlaces(
        dest.latitude,
        dest.longitude,
        'catering.restaurant,catering.cafe',
        15000,
        5
      );
      dest.restaurants = rawFood.map((r) => ({
        name: r.name,
        address: r.address || '',
        cuisine: r.cuisine || dest.localFood || 'Karnataka / Local',
        latitude: r.latitude,
        longitude: r.longitude,
        placeId: r.placeId || '',
        mapUrl: r.mapUrl || ''
      }));
      await sleep(120);

      // Enrich nearby stays
      const rawStays = await searchNearbyPlaces(
        dest.latitude,
        dest.longitude,
        'accommodation.hotel,accommodation.guest_house,accommodation.hostel',
        15000,
        6
      );
      dest.stays = rawStays.map((s) => ({
        name: s.name,
        address: s.address || '',
        category: inferStayCategory(s.categories),
        latitude: s.latitude,
        longitude: s.longitude,
        placeId: s.placeId || '',
        mapUrl: s.mapUrl || ''
      }));

      dest.dataVerified = true;
      dest.lastEnrichedAt = new Date();
      await dest.save();
      console.log(
        `✔ Enriched ${dest.name} (${dest.district}) — ${dest.restaurants.length} restaurants, ${dest.stays.length} stays`
      );
    } catch (err) {
      console.error(`✖ Failed ${dest.name}: ${err.message}`);
    }
  }
}

if (require.main === module) {
  enrichDestinations()
    .then(() => mongoose.connection.close())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Enrichment error:', err.message);
      mongoose.connection.close().finally(() => process.exit(1));
    });
}

module.exports = enrichDestinations;
