const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Stores logged-out JWTs until their natural expiration timestamp (ms)
const revokedTokens = new Map();

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [token, expMs] of revokedTokens.entries()) {
    if (expMs <= now) {
      revokedTokens.delete(token);
    }
  }
}

function revokeToken(token) {
  if (!token) return;
  pruneRevokedTokens();
  const decoded = jwt.decode(token);
  const expMs = decoded && decoded.exp ? decoded.exp * 1000 : Date.now() + 24 * 60 * 60 * 1000;
  revokedTokens.set(token, expMs);
}

function isTokenRevoked(token) {
  pruneRevokedTokens();
  return revokedTokens.has(token);
}

async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.'
      });
    }

    if (isTokenRevoked(token)) {
      return res.status(401).json({
        success: false,
        message: 'Session has been logged out. Please log in again.'
      });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists.'
      });
    }

    req.user = user;
    req.token = token;
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token.'
    });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Admin access required.'
    });
  }
  return next();
}

module.exports = { protect, requireAdmin, revokeToken };
