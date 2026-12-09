const mongoose = require('mongoose');
const User = require('../models/User');
const Trip = require('../models/Trip');
const PasswordReset = require('../models/PasswordReset');
const Destination = require('../models/Destination');
const {
  isPlacesConfigured,
  searchPlaceByText,
  fetchPlacePhoto
} = require('../services/placesService');

function formatAdminUser(u) {
  return {
    id: u._id,
    fullName: u.fullName,
    email: u.email,
    role: u.role || 'user',
    isVerified: Boolean(u.isVerified),
    createdAt: u.createdAt
  };
}

function parseListField(val) {
  if (Array.isArray(val)) {
    return val.map((x) => String(x || '').trim()).filter(Boolean);
  }
  return String(val || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

async function listUsers(_req, res, next) {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      count: users.length,
      users: users.map(formatAdminUser)
    });
  } catch (err) {
    return next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const { fullName, email, password, role = 'user' } = req.body;
    const normalizedEmail = String(email).toLowerCase().trim();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.'
      });
    }

    const user = await User.create({
      fullName: String(fullName).trim(),
      email: normalizedEmail,
      password,
      role: role === 'admin' ? 'admin' : 'user'
    });

    return res.status(201).json({
      success: true,
      message: 'User account created successfully.',
      user: formatAdminUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteUser(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    if (req.user._id.toString() === req.params.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own active admin account.'
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    await Promise.all([
      Trip.deleteMany({ userId: user._id }),
      PasswordReset.deleteMany({ userId: user._id }),
      user.deleteOne()
    ]);

    return res.status(200).json({
      success: true,
      message: 'User account and associated trips deleted.'
    });
  } catch (err) {
    return next(err);
  }
}

async function createDestination(req, res, next) {
  try {
    const {
      name,
      district,
      region,
      description,
      bestSeason,
      averageDailyBudget,
      localFood = '',
      image = ''
    } = req.body;

    const cleanName = String(name).trim();
    const existing = await Destination.findOne({
      name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Destination "${cleanName}" already exists in Explore Karnataka.`
      });
    }

    let lat = req.body.latitude !== undefined && req.body.latitude !== '' ? Number(req.body.latitude) : null;
    let lng = req.body.longitude !== undefined && req.body.longitude !== '' ? Number(req.body.longitude) : null;

    if ((lat === null || Number.isNaN(lat) || lng === null || Number.isNaN(lng)) && isPlacesConfigured()) {
      const geo = await searchPlaceByText(`${cleanName}, ${district || ''}, Karnataka, India`);
      if (geo) {
        lat = geo.latitude;
        lng = geo.longitude;
      }
    }

    if (lat === null || Number.isNaN(lat) || lng === null || Number.isNaN(lng)) {
      return res.status(400).json({
        success: false,
        message: 'Latitude and longitude are required (or configure GEOAPIFY_API_KEY to auto-locate).'
      });
    }

    const tags = parseListField(req.body.tags || req.body.category || ['budget']).map((t) =>
      t.toLowerCase()
    );
    const popularAttractions = parseListField(req.body.popularAttractions);
    const rawGems = Array.isArray(req.body.hiddenGems)
      ? req.body.hiddenGems
      : parseListField(req.body.hiddenGems);

    const hiddenGems = rawGems.map((g) => {
      if (g && typeof g === 'object') {
        return {
          name: String(g.name || '').trim(),
          description:
            g.description ||
            `Lesser-known spot in ${district} district near ${cleanName}.`,
          latitude: typeof g.latitude === 'number' ? g.latitude : undefined,
          longitude: typeof g.longitude === 'number' ? g.longitude : undefined,
          coordinatesVerified: Boolean(g.coordinatesVerified),
          interests: Array.isArray(g.interests) ? g.interests : [],
          requiresPermission: Boolean(g.requiresPermission),
          accessNote:
            g.accessNote || 'Check local access conditions and daylight hours before heading out.',
          responsibleTourism:
            g.responsibleTourism ||
            'Carry back all waste, avoid single-use plastics, stay on marked paths, and respect local customs.'
        };
      }
      const gemName = String(g).trim();
      return {
        name: gemName,
        description: `Lesser-known spot in ${district} district near ${cleanName}.`,
        coordinatesVerified: false,
        requiresPermission: /permit|guide|forest|sanctuary|reserve/i.test(gemName),
        accessNote: 'Check local access conditions and daylight hours before heading out.',
        responsibleTourism:
          'Carry back all waste, avoid single-use plastics, stay on marked paths, and respect local customs.'
      };
    });

    let finalImage = String(image || '').trim();
    if (!finalImage) {
      finalImage = (await fetchPlacePhoto(cleanName)) || 'assets/mountains.jpg';
    }

    const destination = await Destination.create({
      name: cleanName,
      district: String(district).trim(),
      region,
      description:
        String(description || '').trim() ||
        `${cleanName} (${district} district) blends well-known sights with quiet corners just off the usual trail.`,
      category: tags.length ? tags : ['budget'],
      tags: tags.length ? tags : ['budget'],
      popularAttractions,
      hiddenGems,
      bestSeason: String(bestSeason || 'Oct–Mar').trim(),
      averageDailyBudget: Number(averageDailyBudget) || 2000,
      latitude: lat,
      longitude: lng,
      localFood: String(localFood).trim(),
      image: finalImage,
      dataVerified: false
    });

    return res.status(201).json({
      success: true,
      message: `Added "${destination.name}" to Explore Karnataka.`,
      destination
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteDestination(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid destination ID.' });
    }

    const dest = await Destination.findById(req.params.id);
    if (!dest) {
      return res.status(404).json({ success: false, message: 'Destination not found.' });
    }

    await dest.deleteOne();
    return res.status(200).json({
      success: true,
      message: `Deleted "${dest.name}" from Explore Karnataka.`
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listUsers,
  createUser,
  deleteUser,
  createDestination,
  deleteDestination
};
