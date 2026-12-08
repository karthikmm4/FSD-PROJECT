const { calculateBudget } = require('../services/budgetService');
const { haversineDistanceKm, resolveDestination } = require('../services/plannerService');

async function calculateTripBudget(req, res, next) {
  try {
    let estimatedDistance = req.body.estimatedDistance
      ? Number(req.body.estimatedDistance)
      : null;

    if (estimatedDistance === null && req.body.destination) {
      const dest = await resolveDestination(req.body.destination);
      if (dest) {
        const startDest = req.body.startingLocation
          ? await resolveDestination(req.body.startingLocation)
          : null;
        const startCoords = startDest
          ? { latitude: startDest.latitude, longitude: startDest.longitude }
          : { latitude: 12.97, longitude: 77.59 };
        estimatedDistance = haversineDistanceKm(startCoords, dest);
      }
    }

    const budget = calculateBudget({
      estimatedDistance: estimatedDistance ?? 220,
      numberOfDays: Number(req.body.numberOfDays),
      numberOfTravellers: Number(req.body.numberOfTravellers),
      totalBudget: Number(req.body.totalBudget),
      transportationMode: req.body.transportationMode,
      travelStyle: req.body.travelStyle || req.body.style || '',
      stopCount: req.body.stopCount ? Number(req.body.stopCount) : undefined
    });

    return res.status(200).json({
      success: true,
      budget
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  calculateTripBudget
};
