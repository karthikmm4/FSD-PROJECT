const express = require('express');
const { body } = require('express-validator');
const { generatePlan, regeneratePlan } = require('../controllers/plannerController');
const { protect } = require('../middleware/authMiddleware');
const { handleValidationErrors } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

const ALLOWED_MODES = ['Own car', 'Taxi / cab', 'Bus', 'Train', 'Bike / two-wheeler'];

const plannerRules = [
  body('startingLocation')
    .trim()
    .notEmpty()
    .withMessage('Please enter a starting location.'),
  body('destinations')
    .optional()
    .isArray({ min: 1, max: 3 })
    .withMessage('You can plan between 1 and 3 destinations per trip.'),
  body('destination').custom((val, { req }) => {
    const hasArr =
      Array.isArray(req.body.destinations) &&
      req.body.destinations.some((d) => String(d || '').trim().length > 0);
    if (!hasArr && !String(val || '').trim()) {
      throw new Error('Please enter at least one destination.');
    }
    return true;
  }),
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
  body('interests').optional().isArray().withMessage('Interests must be an array.'),
  handleValidationErrors
];

router.post('/generate', plannerRules, generatePlan);
router.post(
  '/regenerate',
  [
    ...plannerRules.slice(0, -1),
    body('travelStyle')
      .optional({ values: 'falsy' })
      .isIn(['Budget', 'Standard', 'Premium'])
      .withMessage('Travel style must be Budget, Standard, or Premium.'),
    handleValidationErrors
  ],
  regeneratePlan
);

module.exports = router;
