const express = require('express');
const { body } = require('express-validator');
const { calculateTripBudget } = require('../controllers/budgetController');
const { protect } = require('../middleware/authMiddleware');
const { handleValidationErrors } = require('../middleware/validateMiddleware');

const router = express.Router();
router.use(protect);
const ALLOWED_MODES = ['Own car', 'Taxi / cab', 'Bus', 'Train', 'Bike / two-wheeler'];

router.post(
  '/calculate',
  [
    body('numberOfDays')
      .isInt({ min: 1, max: 7 })
      .withMessage('Days must be between 1 and 7.'),
    body('numberOfTravellers')
      .isInt({ min: 1, max: 20 })
      .withMessage('Number of travellers must be between 1 and 20.'),
    body('totalBudget')
      .isFloat({ min: 1000 })
      .withMessage('Total budget must be at least ₹1,000.'),
    body('transportationMode')
      .isIn(ALLOWED_MODES)
      .withMessage(`Transportation mode must be one of: ${ALLOWED_MODES.join(', ')}`),
    body('travelStyle')
      .optional({ values: 'falsy' })
      .isIn(['Budget', 'Standard', 'Premium'])
      .withMessage('Travel style must be Budget, Standard, or Premium.'),
    body('estimatedDistance')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Estimated distance must be a positive number.'),
    handleValidationErrors
  ],
  calculateTripBudget
);

module.exports = router;
