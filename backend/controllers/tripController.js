const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const { generateTripPlan } = require('../services/plannerService');

async function createTrip(req, res, next) {
  try {
    const {
      startingLocation,
      destination,
      destinations,
      numberOfDays,
      numberOfTravellers,
      totalBudget,
      transportationMode,
      interests = [],
      travelStyle = ''
    } = req.body;

    const normalizedDestinations =
      Array.isArray(destinations) && destinations.length
        ? destinations.map((d) => String(d).trim()).filter(Boolean).slice(0, 3)
        : [String(destination || '').trim()].filter(Boolean);

    // Generate or normalize trip plan server-side so stored itinerary & budget are always consistent
    const hasPrebuilt =
      Array.isArray(req.body.itinerary) &&
      req.body.itinerary.length > 0 &&
      req.body.budgetBreakdown &&
      typeof req.body.estimatedTotal === 'number';

    let tripData;
    if (hasPrebuilt) {
      tripData = {
        userId: req.user._id,
        startingLocation,
        destination: destination || normalizedDestinations.join(' → '),
        destinations: normalizedDestinations,
        destinationId: mongoose.Types.ObjectId.isValid(req.body.destinationId)
          ? req.body.destinationId
          : undefined,
        numberOfDays: Number(numberOfDays),
        numberOfTravellers: Number(numberOfTravellers),
        totalBudget: Number(totalBudget),
        transportationMode,
        interests: Array.isArray(interests) ? interests : [],
        estimatedDistance: Number(req.body.estimatedDistance) || 0,
        itinerary: req.body.itinerary,
        hiddenGems: Array.isArray(req.body.hiddenGems) ? req.body.hiddenGems : [],
        stops: Array.isArray(req.body.stops) ? req.body.stops : [],
        budgetBreakdown: req.body.budgetBreakdown,
        estimatedTotal: Number(req.body.estimatedTotal),
        budgetCategory: req.body.budgetCategory || 'Budget',
        rooms: Number(req.body.rooms) || 1,
        nightlyRate: Number(req.body.nightlyRate) || 0,
        routeCoordinates: Array.isArray(req.body.routeCoordinates) ? req.body.routeCoordinates : [],
        routeRestaurants: Array.isArray(req.body.routeRestaurants) ? req.body.routeRestaurants : [],
        routeHotels: Array.isArray(req.body.routeHotels) ? req.body.routeHotels : [],
        travelTimeSummary: req.body.travelTimeSummary || null,
        estimatedTravelDuration: req.body.estimatedTravelDuration || null,
        distanceSource: req.body.distanceSource || 'haversine_estimate',
        destinationSource: req.body.destinationSource || 'mongodb'
      };
    } else {
      const plan = await generateTripPlan({
        startingLocation,
        destination,
        destinations: normalizedDestinations,
        numberOfDays: Number(numberOfDays),
        numberOfTravellers: Number(numberOfTravellers),
        totalBudget: Number(totalBudget),
        transportationMode,
        interests: Array.isArray(interests) ? interests : [],
        travelStyle
      });

      tripData = {
        userId: req.user._id,
        startingLocation: plan.startingLocation,
        destination: plan.destination,
        destinations: plan.destinations,
        destinationId: plan.destinationId || undefined,
        numberOfDays: plan.numberOfDays,
        numberOfTravellers: plan.numberOfTravellers,
        totalBudget: plan.totalBudget,
        transportationMode: plan.transportationMode,
        interests: plan.interests,
        estimatedDistance: plan.estimatedDistance,
        itinerary: plan.itinerary,
        hiddenGems: plan.hiddenGems,
        stops: plan.stops,
        budgetBreakdown: plan.budgetBreakdown,
        estimatedTotal: plan.estimatedTotal,
        budgetCategory: plan.budgetCategory,
        rooms: plan.rooms,
        nightlyRate: plan.nightlyRate,
        routeCoordinates: Array.isArray(plan.routeCoordinates) ? plan.routeCoordinates : [],
        routeRestaurants: Array.isArray(plan.routeRestaurants) ? plan.routeRestaurants : [],
        routeHotels: Array.isArray(plan.routeHotels) ? plan.routeHotels : [],
        travelTimeSummary: plan.travelTimeSummary || null,
        estimatedTravelDuration: plan.estimatedTravelDuration || null,
        distanceSource: plan.distanceSource || 'haversine_estimate',
        destinationSource: plan.destinationSource || 'mongodb'
      };
    }

    const trip = await Trip.create(tripData);

    return res.status(201).json({
      success: true,
      message: 'Trip saved successfully.',
      trip
    });
  } catch (err) {
    return next(err);
  }
}

async function getTrips(req, res, next) {
  try {
    const trips = await Trip.find({ userId: req.user._id }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: trips.length,
      trips
    });
  } catch (err) {
    return next(err);
  }
}

async function getTripById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID.' });
    }

    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (trip.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to access this trip.'
      });
    }

    return res.status(200).json({
      success: true,
      trip
    });
  } catch (err) {
    return next(err);
  }
}

async function updateTrip(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID.' });
    }

    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (trip.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to update this trip.'
      });
    }

    const updatedInputs = {
      startingLocation: req.body.startingLocation ?? trip.startingLocation,
      destination: req.body.destination ?? trip.destination,
      destinations: Array.isArray(req.body.destinations)
        ? req.body.destinations
        : trip.destinations && trip.destinations.length
          ? trip.destinations
          : [trip.destination],
      numberOfDays: Number(req.body.numberOfDays ?? trip.numberOfDays),
      numberOfTravellers: Number(req.body.numberOfTravellers ?? trip.numberOfTravellers),
      totalBudget: Number(req.body.totalBudget ?? trip.totalBudget),
      transportationMode: req.body.transportationMode ?? trip.transportationMode,
      interests: Array.isArray(req.body.interests) ? req.body.interests : trip.interests,
      travelStyle: req.body.travelStyle || req.body.budgetCategory || ''
    };

    const plan = await generateTripPlan(updatedInputs);

    trip.startingLocation = plan.startingLocation;
    trip.destination = plan.destination;
    trip.destinations = plan.destinations;
    trip.destinationId = plan.destinationId || undefined;
    trip.numberOfDays = plan.numberOfDays;
    trip.numberOfTravellers = plan.numberOfTravellers;
    trip.totalBudget = plan.totalBudget;
    trip.transportationMode = plan.transportationMode;
    trip.interests = plan.interests;
    trip.estimatedDistance = plan.estimatedDistance;
    trip.itinerary = Array.isArray(req.body.itinerary) && req.body.itinerary.length
      ? req.body.itinerary
      : plan.itinerary;
    trip.hiddenGems = Array.isArray(req.body.hiddenGems) && req.body.hiddenGems.length
      ? req.body.hiddenGems
      : plan.hiddenGems;
    trip.stops = Array.isArray(req.body.stops) && req.body.stops.length
      ? req.body.stops
      : plan.stops;
    trip.budgetBreakdown = req.body.budgetBreakdown || plan.budgetBreakdown;
    trip.estimatedTotal =
      typeof req.body.estimatedTotal === 'number'
        ? req.body.estimatedTotal
        : plan.estimatedTotal;
    trip.budgetCategory = req.body.budgetCategory || plan.budgetCategory;
    trip.rooms = req.body.rooms || plan.rooms;
    trip.nightlyRate = req.body.nightlyRate || plan.nightlyRate;
    trip.routeCoordinates = Array.isArray(req.body.routeCoordinates)
      ? req.body.routeCoordinates
      : plan.routeCoordinates || [];
    trip.routeRestaurants = Array.isArray(req.body.routeRestaurants)
      ? req.body.routeRestaurants
      : plan.routeRestaurants || [];
    trip.routeHotels = Array.isArray(req.body.routeHotels)
      ? req.body.routeHotels
      : plan.routeHotels || [];
    trip.travelTimeSummary = req.body.travelTimeSummary || plan.travelTimeSummary || null;
    trip.estimatedTravelDuration =
      req.body.estimatedTravelDuration || plan.estimatedTravelDuration || null;
    trip.distanceSource = req.body.distanceSource || plan.distanceSource || 'haversine_estimate';
    trip.destinationSource = req.body.destinationSource || plan.destinationSource || 'mongodb';

    await trip.save();

    return res.status(200).json({
      success: true,
      message: 'Trip updated successfully.',
      trip
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteTrip(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID.' });
    }

    const trip = await Trip.findById(req.params.id);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (trip.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to delete this trip.'
      });
    }

    await trip.deleteOne();

    return res.status(200).json({
      success: true,
      message: 'Trip deleted successfully.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createTrip,
  getTrips,
  getTripById,
  updateTrip,
  deleteTrip
};
