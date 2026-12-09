const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    startingLocation: {
      type: String,
      required: [true, 'Starting location is required'],
      trim: true
    },
    destination: {
      type: String,
      required: [true, 'Destination is required'],
      trim: true
    },
    destinations: {
      type: [String],
      default: []
    },
    destinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Destination'
    },
    numberOfDays: {
      type: Number,
      required: true,
      min: 1,
      max: 7
    },
    numberOfTravellers: {
      type: Number,
      required: true,
      min: 1,
      max: 20
    },
    totalBudget: {
      type: Number,
      required: true,
      min: 1000
    },
    transportationMode: {
      type: String,
      required: true,
      enum: ['Own car', 'Taxi / cab', 'Bus', 'Train', 'Bike / two-wheeler']
    },
    interests: {
      type: [String],
      default: []
    },
    estimatedDistance: {
      type: Number,
      required: true
    },
    itinerary: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    hiddenGems: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    stops: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    budgetBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    estimatedTotal: {
      type: Number,
      required: true
    },
    budgetCategory: {
      type: String,
      enum: ['Budget', 'Standard', 'Premium'],
      required: true
    },
    rooms: {
      type: Number,
      default: 1
    },
    nightlyRate: {
      type: Number,
      default: 0
    },
    routeCoordinates: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    routeRestaurants: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    routeHotels: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    travelTimeSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    estimatedTravelDuration: {
      type: String,
      default: null
    },
    distanceSource: {
      type: String,
      default: 'haversine_estimate'
    },
    destinationSource: {
      type: String,
      default: 'mongodb'
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

module.exports = mongoose.model('Trip', tripSchema);
