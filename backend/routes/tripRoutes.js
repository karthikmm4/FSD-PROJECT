const express = require('express');
const { body } = require('express-validator');
const {
  createTrip,
  getTrips,
  getTripById,
  updateTrip,
  deleteTrip
} = require('../controllers/tripController');
const { protect } = require('../middleware/authMiddleware');
const { handleValidationErrors } = require('../middleware/validateMiddleware');

const router = express.Router();
const ALLOWED_MODES = ['Own car', 'Taxi / cab', 'Bus', 'Train', 'Bike / two-wheeler'];

router.use(protect);

router.post(
  '/',
  [
    body('startingLocation')
      .trim()
      .notEmpty()
      .withMessage('Starting location is required.'),
    body('destinations')
      .optional()
      .isArray({ min: 1, max: 3 })
      .withMessage('You can save up to 3 destinations per trip.'),
    body('destination').custom((val, { req }) => {
      const hasArr =
        Array.isArray(req.body.destinations) &&
        req.body.destinations.some((d) => String(d || '').trim().length > 0);
      if (!hasArr && !String(val || '').trim()) {
        throw new Error('Destination is required.');
      }
      return true;
    }),
    body('numberOfDays')
      .isInt({ min: 1, max: 7 })
      .withMessage('Days must be between 1 and 7.'),
    body('numberOfTravellers')
      .isInt({ min: 1, max: 20 })
      .withMessage('Travellers must be between 1 and 20.'),
    body('totalBudget')
      .isFloat({ min: 1000 })
      .withMessage('Total budget must be at least ₹1,000.'),
    body('transportationMode')
      .isIn(ALLOWED_MODES)
      .withMessage(`Transportation mode must be one of: ${ALLOWED_MODES.join(', ')}`),
    body('interests').optional().isArray().withMessage('Interests must be an array.'),
    handleValidationErrors
  ],
  createTrip
);

router.get('/', getTrips);
router.get('/:id', getTripById);

router.put(
  '/:id',
  [
    body('startingLocation').optional().trim().notEmpty(),
    body('destination').optional().trim().notEmpty(),
    body('destinations').optional().isArray({ min: 1, max: 3 }),
    body('numberOfDays').optional().isInt({ min: 1, max: 7 }),
    body('numberOfTravellers').optional().isInt({ min: 1, max: 20 }),
    body('totalBudget').optional().isFloat({ min: 1000 }),
    body('transportationMode').optional().isIn(ALLOWED_MODES),
    body('interests').optional().isArray(),
    handleValidationErrors
  ],
  updateTrip
);

router.delete('/:id', deleteTrip);

module.exports = router;
