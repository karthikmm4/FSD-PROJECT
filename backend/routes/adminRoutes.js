const express = require('express');
const { body } = require('express-validator');
const {
  listUsers,
  createUser,
  deleteUser,
  createDestination,
  deleteDestination
} = require('../controllers/adminController');
const { protect, requireAdmin } = require('../middleware/authMiddleware');
const { handleValidationErrors } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect, requireAdmin);

router.get('/users', listUsers);

router.post(
  '/users',
  [
    body('fullName')
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Full name must be at least 2 characters.'),
    body('email')
      .trim()
      .isEmail()
      .withMessage('Enter a valid email address.')
      .normalizeEmail(),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters.'),
    body('role')
      .optional()
      .isIn(['user', 'admin'])
      .withMessage('Role must be user or admin.'),
    handleValidationErrors
  ],
  createUser
);

router.delete('/users/:id', deleteUser);

router.post(
  '/destinations',
  [
    body('name').trim().notEmpty().withMessage('Place name is required.'),
    body('district').trim().notEmpty().withMessage('District is required.'),
    body('region')
      .isIn(['Coastal', 'Malnad', 'North', 'South'])
      .withMessage('Region must be Coastal, Malnad, North, or South.'),
    body('averageDailyBudget')
      .optional()
      .isFloat({ min: 500 })
      .withMessage('Average daily budget must be at least ₹500.'),
    handleValidationErrors
  ],
  createDestination
);

router.delete('/destinations/:id', deleteDestination);

module.exports = router;
