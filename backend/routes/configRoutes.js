const express = require('express');
const { getPublicMapsConfig } = require('../services/mapsService');

const router = express.Router();

router.get('/maps', (_req, res) => {
  const maps = getPublicMapsConfig();
  res.status(200).json({
    success: true,
    maps,
    geoapify: maps
  });
});

module.exports = router;
