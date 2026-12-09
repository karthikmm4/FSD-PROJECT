const express = require('express');
const { getPublicMapsConfig } = require('../services/mapsService');
const { getPublicGoogleAuthConfig } = require('../services/googleAuthService');

const router = express.Router();

router.get('/maps', (_req, res) => {
  const maps = getPublicMapsConfig();
  res.status(200).json({
    success: true,
    maps,
    geoapify: maps
  });
});

router.get('/auth', (_req, res) => {
  const googleAuth = getPublicGoogleAuthConfig();
  res.status(200).json({
    success: true,
    googleAuth
  });
});

module.exports = router;
