const express = require('express');
const {
  getAllDestinations,
  searchDestinations,
  getDestinationById,
  getHiddenGemsByDestination
} = require('../controllers/destinationController');

const router = express.Router();

router.get('/', getAllDestinations);
router.get('/search', searchDestinations);
router.get('/:id/hidden-gems', getHiddenGemsByDestination);
router.get('/:id', getDestinationById);

module.exports = router;
