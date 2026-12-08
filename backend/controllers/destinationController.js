const Destination = require('../models/Destination');
const { resolveDestination } = require('../services/plannerService');

const INTEREST_TAG_MAP = {
  'Nature and waterfalls': ['waterfall', 'mountain'],
  Adventure: ['adventure'],
  'Historical places': ['history'],
  Beaches: ['beach'],
  Trekking: ['mountain'],
  Wildlife: ['wildlife'],
  'Food and culture': ['history', 'budget'],
  Photography: ['waterfall', 'mountain', 'beach', 'history'],
  Relaxation: ['beach', 'budget']
};

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDestinationFilter(query) {
  const filter = {};
  const { region, district, category, tag, interest, q } = query;

  if (region && region.toLowerCase() !== 'all') {
    filter.region = { $regex: new RegExp(`^${escapeRegex(region.trim())}$`, 'i') };
  }

  if (district && district.toLowerCase() !== 'all') {
    filter.district = { $regex: new RegExp(`^${escapeRegex(district.trim())}$`, 'i') };
  }

  const cat = (category || tag || '').trim().toLowerCase();
  if (cat && cat !== 'all') {
    filter.$or = [{ tags: cat }, { category: cat }];
  }

  if (interest) {
    const interestsList = String(interest)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const mappedTags = interestsList.flatMap((i) => INTEREST_TAG_MAP[i] || [i.toLowerCase()]);
    if (mappedTags.length > 0) {
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { tags: { $in: mappedTags } },
          { category: { $in: mappedTags } },
          { 'hiddenGems.interests': { $in: interestsList } }
        ]
      });
    }
  }

  if (q && q.trim()) {
    const regex = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [
        { name: regex },
        { district: regex },
        { region: regex },
        { description: regex },
        { tags: regex },
        { popularAttractions: regex },
        { 'hiddenGems.name': regex },
        { localFood: regex }
      ]
    });
  }

  return filter;
}

async function getAllDestinations(req, res, next) {
  try {
    const filter = buildDestinationFilter(req.query);
    const destinations = await Destination.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      count: destinations.length,
      destinations
    });
  } catch (err) {
    return next(err);
  }
}

async function searchDestinations(req, res, next) {
  try {
    const filter = buildDestinationFilter(req.query);
    const destinations = await Destination.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      count: destinations.length,
      destinations
    });
  } catch (err) {
    return next(err);
  }
}

async function getDestinationById(req, res, next) {
  try {
    const destination = await resolveDestination(req.params.id);
    if (!destination) {
      return res.status(404).json({
        success: false,
        message: 'Destination not found.'
      });
    }

    return res.status(200).json({
      success: true,
      destination
    });
  } catch (err) {
    return next(err);
  }
}

async function getHiddenGemsByDestination(req, res, next) {
  try {
    const destination = await resolveDestination(req.params.id);
    if (!destination) {
      return res.status(404).json({
        success: false,
        message: 'Destination not found.'
      });
    }

    const requestedInterests = req.query.interests
      ? String(req.query.interests)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    let gems = [...(destination.hiddenGems || [])];

    if (requestedInterests.length > 0) {
      gems = gems
        .map((gem) => {
          const gemInterests = gem.interests || [];
          const matchedCount = requestedInterests.filter((i) =>
            gemInterests.includes(i)
          ).length;
          return { gem, matchedCount };
        })
        .sort((a, b) => b.matchedCount - a.matchedCount)
        .map((entry) => entry.gem);
    }

    return res.status(200).json({
      success: true,
      destination: destination.name,
      region: destination.region,
      coordinates: {
        latitude: destination.latitude,
        longitude: destination.longitude
      },
      count: gems.length,
      hiddenGems: gems,
      responsibleTourism:
        'Carry back all waste, avoid plastics, stay on marked trails, honour local temple and village customs, and never enter forest or restricted areas without permission.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAllDestinations,
  searchDestinations,
  getDestinationById,
  getHiddenGemsByDestination
};
