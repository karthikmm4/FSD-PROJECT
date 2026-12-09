require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Destination = require('../models/Destination');
const destinationsData = require('./destinationsData');

async function seedDestinations() {
  await connectDB();

  for (const dest of destinationsData) {
    const existing = await Destination.findOne({ name: dest.name });
    if (existing && existing.dataVerified) {
      // Preserve Google Places enriched coordinates, restaurants, and stays
      await Destination.updateOne(
        { _id: existing._id },
        {
          $set: {
            district: dest.district,
            region: dest.region,
            description: dest.description,
            category: dest.category,
            tags: dest.tags,
            popularAttractions: dest.popularAttractions,
            bestSeason: dest.bestSeason,
            averageDailyBudget: dest.averageDailyBudget,
            localFood: dest.localFood,
            image: dest.image
          }
        }
      );
    } else {
      await Destination.findOneAndUpdate(
        { name: dest.name },
        { $set: dest },
        { upsert: true, new: true, runValidators: true }
      );
    }
  }

  console.log(`Seeded ${destinationsData.length} Karnataka destinations into MongoDB.`);
}

if (require.main === module) {
  seedDestinations()
    .then(() => mongoose.connection.close())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error seeding destinations:', err.message);
      mongoose.connection.close().finally(() => process.exit(1));
    });
}

module.exports = seedDestinations;
