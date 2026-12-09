require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

const DEFAULT_ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@footprint.in';
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Footprint@Admin2026';

async function ensureAdminAccount() {
  const email = DEFAULT_ADMIN_EMAIL.toLowerCase().trim();
  let admin = await User.findOne({ email }).select('+password');

  if (!admin) {
    admin = await User.create({
      fullName: 'Footprint Admin',
      email,
      password: DEFAULT_ADMIN_PASSWORD,
      role: 'admin',
      isVerified: true,
      verifiedAt: new Date()
    });
    console.log(`Created admin account: ${email}`);
  } else if (admin.role !== 'admin' || !admin.isVerified) {
    admin.role = 'admin';
    admin.isVerified = true;
    admin.verifiedAt = admin.verifiedAt || new Date();
    await admin.save();
    console.log(`Updated role to admin for: ${email}`);
  }

  return admin;
}

if (require.main === module) {
  connectDB()
    .then(() => ensureAdminAccount())
    .then(() => mongoose.connection.close())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error seeding admin account:', err.message);
      mongoose.connection.close().finally(() => process.exit(1));
    });
}

module.exports = { ensureAdminAccount, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD };
