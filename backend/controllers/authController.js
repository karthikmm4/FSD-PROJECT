const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const PasswordReset = require('../models/PasswordReset');
const { revokeToken } = require('../middleware/authMiddleware');
const { sendPasswordResetEmail } = require('../services/emailService');
const { verifyGoogleIdToken } = require('../services/googleAuthService');

function signToken(userId, expiresInOverride) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: expiresInOverride || process.env.JWT_EXPIRES_IN || '1d'
  });
}

function formatUser(user) {
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role || 'user',
    isVerified: Boolean(user.isVerified),
    authProvider: user.authProvider || 'local',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

async function register(req, res, next) {
  try {
    const { fullName, email, password } = req.body;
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
      role: 'user'
    });

    const token = signToken(user._id);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user: formatUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password, rememberMe } = req.body;
    const normalizedEmail = String(email).toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect email or password.'
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect email or password.'
      });
    }

    const token = signToken(user._id, rememberMe ? '7d' : undefined);

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      token,
      user: formatUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (token) {
    revokeToken(token);
  }

  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.'
  });
}

async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: formatUser(req.user)
  });
}

async function forgotPassword(req, res, next) {
  try {
    const normalizedEmail = String(req.body.email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (user) {
      await PasswordReset.deleteMany({ userId: user._id });

      const rawToken = crypto.randomBytes(32).toString('hex');
      const resetTokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      await PasswordReset.create({
        userId: user._id,
        resetTokenHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000)
      });

      const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:8000').replace(/\/$/, '');
      const resetUrl = `${frontendBase}/#reset-password?token=${rawToken}`;

      await sendPasswordResetEmail({
        to: user.email,
        fullName: user.fullName,
        resetUrl,
        resetToken: rawToken
      });
    }

    return res.status(200).json({
      success: true,
      message:
        'If an account exists with this email, a password reset link has been sent.'
    });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const token = req.body.token || req.params.token;
    const { password } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Reset token is required.'
      });
    }

    const resetTokenHash = crypto
      .createHash('sha256')
      .update(String(token).trim())
      .digest('hex');

    const resetRecord = await PasswordReset.findOne({
      resetTokenHash,
      expiresAt: { $gt: new Date() }
    });

    if (!resetRecord) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset token.'
      });
    }

    const user = await User.findById(resetRecord.userId).select('+password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found.'
      });
    }

    user.password = password;
    await user.save();
    await PasswordReset.deleteMany({ userId: user._id });

    return res.status(200).json({
      success: true,
      message: 'Password reset successful. Please log in with your new password.'
    });
  } catch (err) {
    return next(err);
  }
}

async function googleVerify(req, res, next) {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({
        success: false,
        message: 'Google credential token is required.'
      });
    }

    let googleProfile;
    try {
      googleProfile = await verifyGoogleIdToken(credential);
    } catch (verifyErr) {
      return res.status(verifyErr.statusCode || 401).json({
        success: false,
        message: verifyErr.message || 'Invalid or expired Google ID token.'
      });
    }

    const authHeader = req.headers.authorization || '';
    const existingJwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (existingJwt && process.env.JWT_SECRET) {
      try {
        const decoded = jwt.verify(existingJwt, process.env.JWT_SECRET);
        const loggedUser = await User.findById(decoded.id);
        if (loggedUser) {
          if (loggedUser.email !== googleProfile.email) {
            return res.status(400).json({
              success: false,
              message: `Google email (${googleProfile.email}) does not match your account email (${loggedUser.email}).`
            });
          }
          loggedUser.isVerified = true;
          loggedUser.googleId = googleProfile.googleId;
          loggedUser.verifiedAt = loggedUser.verifiedAt || new Date();
          await loggedUser.save();

          return res.status(200).json({
            success: true,
            message: 'Email verified with Google.',
            token: existingJwt,
            user: formatUser(loggedUser)
          });
        }
      } catch (_ignored) {
        // Proceed with standard Google sign-in/verification if existing JWT was expired
      }
    }

    let user = await User.findOne({ email: googleProfile.email });
    let message = 'Signed in and verified with Google.';

    if (user) {
      user.isVerified = true;
      user.googleId = googleProfile.googleId;
      user.verifiedAt = user.verifiedAt || new Date();
      if (!user.fullName && googleProfile.fullName) {
        user.fullName = googleProfile.fullName;
      }
      await user.save();
    } else {
      user = await User.create({
        fullName: googleProfile.fullName,
        email: googleProfile.email,
        authProvider: 'google',
        googleId: googleProfile.googleId,
        isVerified: true,
        verifiedAt: new Date(),
        role: 'user'
      });
      message = 'Account created and verified with Google.';
    }

    const token = signToken(user._id);

    return res.status(200).json({
      success: true,
      message,
      token,
      user: formatUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  googleVerify
};
