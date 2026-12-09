const { generateTripPlan } = require('../services/plannerService');

async function generatePlan(req, res, next) {
  try {
    const plan = await generateTripPlan({
      startingLocation: req.body.startingLocation,
      destination: req.body.destination,
      destinations: Array.isArray(req.body.destinations) ? req.body.destinations : undefined,
      numberOfDays: Number(req.body.numberOfDays),
      numberOfTravellers: Number(req.body.numberOfTravellers),
      totalBudget: Number(req.body.totalBudget),
      transportationMode: req.body.transportationMode,
      interests: Array.isArray(req.body.interests) ? req.body.interests : []
    });

    return res.status(200).json({
      success: true,
      isEstimate: true,
      plan
    });
  } catch (err) {
    return next(err);
  }
}

async function regeneratePlan(req, res, next) {
  try {
    const plan = await generateTripPlan({
      startingLocation: req.body.startingLocation,
      destination: req.body.destination,
      destinations: Array.isArray(req.body.destinations) ? req.body.destinations : undefined,
      numberOfDays: Number(req.body.numberOfDays),
      numberOfTravellers: Number(req.body.numberOfTravellers),
      totalBudget: Number(req.body.totalBudget),
      transportationMode: req.body.transportationMode,
      interests: Array.isArray(req.body.interests) ? req.body.interests : [],
      travelStyle: req.body.travelStyle || req.body.style || ''
    });

    return res.status(200).json({
      success: true,
      isEstimate: true,
      plan
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generatePlan,
  regeneratePlan
};
