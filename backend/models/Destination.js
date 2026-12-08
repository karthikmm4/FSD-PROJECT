const mongoose = require('mongoose');

const hiddenGemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    latitude: { type: Number },
    longitude: { type: Number },
    coordinatesVerified: { type: Boolean, default: false },
    placeId: { type: String, default: '' },
    formattedAddress: { type: String, default: '' },
    rating: { type: Number },
    interests: { type: [String], default: [] },
    requiresPermission: { type: Boolean, default: false },
    accessNote: { type: String, default: '' },
    responsibleTourism: { type: String, default: '' }
  },
  { _id: false }
);

const attractionDetailSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    latitude: { type: Number },
    longitude: { type: Number },
    coordinatesVerified: { type: Boolean, default: false },
    placeId: { type: String, default: '' },
    formattedAddress: { type: String, default: '' },
    rating: { type: Number },
    entryFee: { type: String, default: '' }
  },
  { _id: false }
);

const restaurantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '' },
    cuisine: { type: String, default: 'Karnataka / Local' },
    rating: { type: Number },
    userRatingsTotal: { type: Number },
    priceLevel: { type: Number },
    latitude: { type: Number },
    longitude: { type: Number },
    placeId: { type: String, default: '' },
    mapUrl: { type: String, default: '' }
  },
  { _id: false }
);

const staySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '' },
    category: { type: String, enum: ['Budget', 'Standard', 'Premium'], default: 'Standard' },
    rating: { type: Number },
    userRatingsTotal: { type: Number },
    priceLevel: { type: Number },
    estimatedNightlyRate: { type: Number },
    latitude: { type: Number },
    longitude: { type: Number },
    placeId: { type: String, default: '' },
    mapUrl: { type: String, default: '' }
  },
  { _id: false }
);

const destinationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Destination name is required'],
      unique: true,
      trim: true
    },
    district: {
      type: String,
      required: [true, 'Karnataka district is required'],
      trim: true,
      index: true
    },
    region: {
      type: String,
      required: [true, 'Region is required'],
      enum: ['Coastal', 'Malnad', 'North', 'South'],
      index: true
    },
    description: {
      type: String,
      required: [true, 'Description is required']
    },
    category: {
      type: [String],
      default: [],
      index: true
    },
    tags: {
      type: [String],
      default: [],
      index: true
    },
    popularAttractions: {
      type: [String],
      default: []
    },
    attractionDetails: {
      type: [attractionDetailSchema],
      default: []
    },
    hiddenGems: {
      type: [hiddenGemSchema],
      default: []
    },
    restaurants: {
      type: [restaurantSchema],
      default: []
    },
    stays: {
      type: [staySchema],
      default: []
    },
    bestSeason: {
      type: String,
      required: true
    },
    averageDailyBudget: {
      type: Number,
      required: true,
      min: 500
    },
    latitude: {
      type: Number,
      required: true
    },
    longitude: {
      type: Number,
      required: true
    },
    placeId: {
      type: String,
      default: ''
    },
    localFood: {
      type: String,
      default: ''
    },
    image: {
      type: String,
      default: 'assets/mountains.jpg'
    },
    photos: {
      type: [String],
      default: []
    },
    dataVerified: {
      type: Boolean,
      default: false
    },
    lastEnrichedAt: {
      type: Date
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

destinationSchema.index({
  name: 'text',
  district: 'text',
  region: 'text',
  description: 'text',
  localFood: 'text'
});

module.exports = mongoose.model('Destination', destinationSchema);
