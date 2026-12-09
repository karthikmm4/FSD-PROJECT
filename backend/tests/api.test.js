const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_super_secret_key_for_footprint_tests_12345';
process.env.JWT_EXPIRES_IN = '1d';

const { app } = require('../server');
const Destination = require('../models/Destination');
const User = require('../models/User');
const PasswordReset = require('../models/PasswordReset');
const destinationsData = require('../scripts/destinationsData');
const { ensureAdminAccount, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD } = require('../scripts/seedAdmin');
const { setGoogleVerifierForTest } = require('../services/googleAuthService');

let mongoServer;
let userAToken;
let userBToken;
let savedTripId;

describe('FOOTPRINT Full Backend API Test Suite', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Destination.insertMany(destinationsData);
    await ensureAdminAccount();
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
    if (mongoServer) await mongoServer.stop();
  });

  describe('1. Authentication & Security', () => {
    it('registers a new user, hashes password, returns JWT, and never exposes password', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Asha Rao',
          email: 'asha@example.com',
          password: 'Password123',
          confirmPassword: 'Password123'
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.ok(res.body.token);
      assert.equal(res.body.user.email, 'asha@example.com');
      assert.equal(res.body.user.password, undefined);
      userAToken = res.body.token;

      const dbUser = await User.findOne({ email: 'asha@example.com' }).select('+password');
      assert.notEqual(dbUser.password, 'Password123');
      assert.ok(dbUser.password.startsWith('$2'));
    });

    it('rejects duplicate email registration with 409', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Asha Duplicate',
          email: 'asha@example.com',
          password: 'Password123',
          confirmPassword: 'Password123'
        });

      assert.equal(res.status, 409);
      assert.equal(res.body.success, false);
    });

    it('logs in an existing user and retrieves current profile via /api/auth/me', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'asha@example.com',
          password: 'Password123'
        });

      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.body.success, true);
      assert.ok(loginRes.body.token);
      userAToken = loginRes.body.token;

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${userAToken}`);

      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.user.email, 'asha@example.com');
      assert.equal(meRes.body.user.password, undefined);
    });

    it('rejects incorrect password and unknown email with 401', async () => {
      const badPass = await request(app)
        .post('/api/auth/login')
        .send({ email: 'asha@example.com', password: 'WrongPassword!' });
      assert.equal(badPass.status, 401);

      const unknownEmail = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password123' });
      assert.equal(unknownEmail.status, 401);
    });

    it('blocks unauthorized API access to protected routes', async () => {
      const meRes = await request(app).get('/api/auth/me');
      assert.equal(meRes.status, 401);

      const tripsRes = await request(app).get('/api/trips');
      assert.equal(tripsRes.status, 401);
    });

    it('blocks NoSQL operator injection attempts', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: { $gt: '' }, password: 'Password123' });

      assert.equal(res.status, 400);
      assert.equal(res.body.success, false);
    });

    it('supports forgot-password and reset-password with hashed token storage', async () => {
      const forgotRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'asha@example.com' });
      assert.equal(forgotRes.status, 200);

      // Verify hashed token was created in PasswordReset collection
      const user = await User.findOne({ email: 'asha@example.com' });
      const resetDoc = await PasswordReset.findOne({ userId: user._id });
      assert.ok(resetDoc);

      // Replace with a known raw token hash to verify /reset-password end-to-end
      const rawToken = 'known_test_reset_token_123456';
      resetDoc.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      await resetDoc.save();

      const resetRes = await request(app)
        .post('/api/auth/reset-password')
        .send({
          token: rawToken,
          password: 'NewPassword456',
          confirmPassword: 'NewPassword456'
        });

      assert.equal(resetRes.status, 200);
      assert.equal(resetRes.body.success, true);

      const relogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'asha@example.com', password: 'NewPassword456' });
      assert.equal(relogin.status, 200);
      userAToken = relogin.body.token;
    });

    it('invalidates token on logout', async () => {
      const tempReg = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Temp Logout User',
          email: 'logout@example.com',
          password: 'Password123',
          confirmPassword: 'Password123'
        });
      const tempToken = tempReg.body.token;

      const loRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${tempToken}`);
      assert.equal(loRes.status, 200);

      const afterRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${tempToken}`);
      assert.equal(afterRes.status, 401);
    });

    it('verifies Google OAuth 2.0 ID tokens and marks users as verified in MongoDB', async () => {
      const cfgRes = await request(app).get('/api/config/auth');
      assert.equal(cfgRes.status, 200);
      assert.equal(typeof cfgRes.body.googleAuth.enabled, 'boolean');

      // 1. Reject invalid token
      setGoogleVerifierForTest(async () => {
        const err = new Error('Invalid Google ID token');
        err.statusCode = 401;
        throw err;
      });
      const badRes = await request(app)
        .post('/api/auth/google-verify')
        .send({ credential: 'bad_token' });
      assert.equal(badRes.status, 401);

      // 2. Verify a brand-new Google user (auto-creates verified user)
      setGoogleVerifierForTest(async (token) => {
        assert.equal(token, 'valid_new_google_token');
        return {
          googleId: 'google-sub-999',
          email: 'googletraveller@gmail.com',
          fullName: 'Google Traveller',
          emailVerified: true
        };
      });
      const newGoogleRes = await request(app)
        .post('/api/auth/google-verify')
        .send({ credential: 'valid_new_google_token' });
      assert.equal(newGoogleRes.status, 200);
      assert.equal(newGoogleRes.body.user.isVerified, true);
      assert.equal(newGoogleRes.body.user.authProvider, 'google');
      assert.ok(newGoogleRes.body.token);

      // 3. Verify an existing local user (asha@example.com) and mark isVerified=true in DB
      setGoogleVerifierForTest(async () => ({
        googleId: 'google-sub-asha',
        email: 'asha@example.com',
        fullName: 'Asha Rao',
        emailVerified: true
      }));
      const verifyLocalRes = await request(app)
        .post('/api/auth/google-verify')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ credential: 'valid_asha_google_token' });
      assert.equal(verifyLocalRes.status, 200);
      assert.equal(verifyLocalRes.body.user.isVerified, true);

      const dbAsha = await User.findOne({ email: 'asha@example.com' });
      assert.equal(dbAsha.isVerified, true);
      assert.equal(dbAsha.googleId, 'google-sub-asha');

      setGoogleVerifierForTest(null);
    });
  });

  describe('2. Destinations & Hidden Gem Discovery', () => {
    it('retrieves all 43 seeded Karnataka destinations across all 31 districts with landmark photos', async () => {
      const res = await request(app).get('/api/destinations');
      assert.equal(res.status, 200);
      assert.equal(res.body.count, 43);
      const uniqueDistricts = new Set(res.body.destinations.map((d) => d.district));
      assert.equal(uniqueDistricts.size, 31);
      assert.ok(res.body.destinations.every((d) => typeof d.image === 'string' && d.image.startsWith('https://')));
    });

    it('filters destinations by region, district, category, and interest', async () => {
      const regionRes = await request(app).get('/api/destinations?region=Coastal');
      assert.equal(regionRes.status, 200);
      assert.ok(regionRes.body.count >= 6);
      assert.ok(regionRes.body.destinations.every((d) => d.region === 'Coastal'));

      const distRes = await request(app).get('/api/destinations?district=Kodagu');
      assert.equal(distRes.status, 200);
      assert.ok(distRes.body.destinations.some((d) => d.name === 'Coorg'));

      const catRes = await request(app).get('/api/destinations?category=history');
      assert.equal(catRes.status, 200);
      assert.ok(catRes.body.destinations.some((d) => d.name === 'Hampi'));

      const intRes = await request(app).get('/api/destinations?interest=Wildlife');
      assert.equal(intRes.status, 200);
      assert.ok(intRes.body.destinations.some((d) => d.name === 'Dandeli'));
    });

    it('searches destinations by keyword and gets single destination by name or ID', async () => {
      const searchRes = await request(app).get('/api/destinations/search?q=Hampi');
      assert.equal(searchRes.status, 200);
      assert.ok(searchRes.body.destinations.some((d) => d.name === 'Hampi'));

      const byName = await request(app).get('/api/destinations/Coorg');
      assert.equal(byName.status, 200);
      assert.equal(byName.body.destination.name, 'Coorg');

      const byId = await request(app).get(`/api/destinations/${byName.body.destination._id}`);
      assert.equal(byId.status, 200);
      assert.equal(byId.body.destination.name, 'Coorg');
    });

    it('retrieves hidden gems for Coorg and Gokarna with coordinates and permission notes', async () => {
      const coorgGems = await request(app).get('/api/destinations/Coorg/hidden-gems');
      assert.equal(coorgGems.status, 200);
      const coorgNames = coorgGems.body.hiddenGems.map((g) => g.name.toLowerCase());
      assert.ok(coorgNames.includes('mandalpatti'));
      assert.ok(coorgNames.includes('chelavara falls'));
      assert.ok(coorgNames.includes('coffee estate trails'));
      const estateGem = coorgGems.body.hiddenGems.find((g) =>
        g.name.toLowerCase().includes('coffee estate')
      );
      assert.equal(estateGem.requiresPermission, true);

      const gokarnaGems = await request(app).get('/api/destinations/Gokarna/hidden-gems');
      assert.equal(gokarnaGems.status, 200);
      const gokarnaNames = gokarnaGems.body.hiddenGems.map((g) => g.name.toLowerCase());
      assert.ok(gokarnaNames.includes('belekan beach'));
      assert.ok(gokarnaNames.includes('half moon beach'));
      assert.ok(gokarnaNames.includes('paradise cove viewpoint'));

      const kudremukhGems = await request(app).get('/api/destinations/Kudremukh/hidden-gems');
      assert.equal(kudremukhGems.status, 200);
      assert.equal(kudremukhGems.body.hiddenGems[0].requiresPermission, true);
    });
  });

  describe('3. Smart Trip Planner & Budget Calculation', () => {
    it('blocks unauthenticated trip planning and budget calculation with 401', async () => {
      const noAuthPlan = await request(app)
        .post('/api/planner/generate')
        .send({
          startingLocation: 'Bengaluru',
          destination: 'Coorg',
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 20000,
          transportationMode: 'Own car'
        });
      assert.equal(noAuthPlan.status, 401);

      const noAuthBudget = await request(app)
        .post('/api/budget/calculate')
        .send({
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 20000,
          transportationMode: 'Own car'
        });
      assert.equal(noAuthBudget.status, 401);
    });

    it('generates a complete day-wise trip plan for Coorg', async () => {
      const res = await request(app)
        .post('/api/planner/generate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destination: 'Coorg',
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 20000,
          transportationMode: 'Own car',
          interests: ['Nature and waterfalls', 'Adventure']
        });

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.isEstimate, true);
      assert.equal(res.body.plan.itinerary.length, 3);
      assert.equal(res.body.plan.itinerary[0].slots.length, 3);
      assert.ok(res.body.plan.estimatedDistance > 0);
      assert.equal(res.body.plan.distanceSource, 'haversine_estimate');
      assert.ok(res.body.plan.budgetBreakdown.Transportation > 0);
      assert.ok(res.body.plan.hiddenGems.length >= 3);
    });

    it('exposes public Geoapify/Leaflet configuration via /api/config/maps', async () => {
      const cfgRes = await request(app).get('/api/config/maps');
      assert.equal(cfgRes.status, 200);
      assert.equal(cfgRes.body.success, true);
      assert.equal(cfgRes.body.geoapify.provider, 'geoapify');
      assert.equal(typeof cfgRes.body.geoapify.enabled, 'boolean');
    });

    it('plans a trip for a destination outside MongoDB using live Geoapify Places & Routing APIs without modifying DB', async () => {
      const originalFetch = global.fetch;
      const prevEnable = process.env.ENABLE_LIVE_APIS_IN_TEST;
      const prevKey = process.env.GEOAPIFY_API_KEY;
      process.env.ENABLE_LIVE_APIS_IN_TEST = 'true';
      process.env.GEOAPIFY_API_KEY = 'mock_geoapify_api_key_for_test';

      global.fetch = async (url) => {
        const u = String(url);
        if (u.includes('api.geoapify.com/v1/geocode/search')) {
          return new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: 'ooty-geo-id',
                    city: 'Ooty',
                    formatted: 'Ooty, Nilgiris, Tamil Nadu, India',
                    lat: 11.4102,
                    lon: 76.695
                  }
                }
              ]
            }),
            { status: 200 }
          );
        }

        if (u.includes('api.geoapify.com/v2/places')) {
          if (u.includes('catering.restaurant')) {
            return new Response(
              JSON.stringify({
                features: [
                  {
                    properties: {
                      place_id: 'rest-1',
                      name: 'Hillside Café',
                      formatted: 'Charing Cross, Ooty',
                      lat: 11.411,
                      lon: 76.698,
                      categories: ['catering.restaurant'],
                      datasource: { raw: { cuisine: 'south_indian' } }
                    }
                  }
                ]
              }),
              { status: 200 }
            );
          }
          if (u.includes('accommodation.hotel')) {
            return new Response(
              JSON.stringify({
                features: [
                  {
                    properties: {
                      place_id: 'stay-1',
                      name: 'Nilgiri Heritage Inn',
                      formatted: 'Fern Hill, Ooty',
                      lat: 11.413,
                      lon: 76.692,
                      categories: ['accommodation.hotel']
                    }
                  }
                ]
              }),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: 'spot-1',
                    name: 'Botanical Garden & Viewpoint',
                    formatted: 'Ooty, Tamil Nadu',
                    lat: 11.42,
                    lon: 76.71,
                    categories: ['tourism.attraction']
                  }
                }
              ]
            }),
            { status: 200 }
          );
        }

        if (u.includes('api.geoapify.com/v1/routing')) {
          return new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {
                    mode: 'drive',
                    distance: 278400,
                    time: 21600,
                    legs: [{ distance: 278400, time: 21600 }]
                  },
                  geometry: {
                    type: 'LineString',
                    coordinates: [
                      [77.59, 12.97],
                      [76.695, 11.4102]
                    ]
                  }
                }
              ]
            }),
            { status: 200 }
          );
        }

        return originalFetch(url);
      };

      try {
        const res = await request(app)
          .post('/api/planner/generate')
          .set('Authorization', `Bearer ${userAToken}`)
          .send({
            startingLocation: 'Bengaluru',
            destination: 'Ooty',
            numberOfDays: 2,
            numberOfTravellers: 2,
            totalBudget: 18000,
            transportationMode: 'Own car',
            interests: ['Nature and waterfalls']
          });

        assert.equal(res.status, 200);
        assert.equal(res.body.plan.destination, 'Ooty');
        assert.equal(res.body.plan.destinationSource, 'geoapify_places_live');
        assert.equal(res.body.plan.distanceSource, 'geoapify_routing_api');
        assert.equal(res.body.plan.estimatedDistance, 278);
        assert.equal(res.body.plan.estimatedTravelDuration, '6 hr 0 min');
        assert.deepEqual(res.body.plan.routeCoordinates, [
          [12.97, 77.59],
          [11.4102, 76.695]
        ]);
        assert.equal(res.body.plan.foodSuggestions[0].isVerified, true);
        assert.equal(res.body.plan.foodSuggestions[0].name, 'Hillside Café');
        assert.ok(res.body.plan.routeRestaurants.length >= 1);
        assert.ok(res.body.plan.routeHotels.length >= 1);
        assert.equal(typeof res.body.plan.routeRestaurants[0].distanceFromRouteKm, 'number');
        assert.ok(res.body.plan.travelTimeSummary.feasibilityWarning);

        // Verify MongoDB Destination collection remains untouched (still 43)
        const dbCount = await Destination.countDocuments();
        assert.equal(dbCount, 43);
      } finally {
        global.fetch = originalFetch;
        if (prevEnable === undefined) delete process.env.ENABLE_LIVE_APIS_IN_TEST;
        else process.env.ENABLE_LIVE_APIS_IN_TEST = prevEnable;
        if (prevKey === undefined) delete process.env.GEOAPIFY_API_KEY;
        else process.env.GEOAPIFY_API_KEY = prevKey;
      }
    });

    it('supports planning up to 3 destinations without mixing them on the same day, rejects 4+, and warns on tight 1-2 day schedules', async () => {
      const multiRes = await request(app)
        .post('/api/planner/generate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destinations: ['Coorg', 'Chikmagalur', 'Sakleshpur'],
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 25000,
          transportationMode: 'Own car',
          interests: ['Nature and waterfalls']
        });

      assert.equal(multiRes.status, 200);
      assert.deepEqual(multiRes.body.plan.destinations, ['Coorg', 'Chikmagalur', 'Sakleshpur']);
      assert.equal(multiRes.body.plan.itinerary.length, 3);
      assert.equal(multiRes.body.plan.itinerary[0].destination, 'Coorg');
      assert.equal(multiRes.body.plan.itinerary[1].destination, 'Chikmagalur');
      assert.equal(multiRes.body.plan.itinerary[2].destination, 'Sakleshpur');
      for (const day of multiRes.body.plan.itinerary) {
        const destsInDay = new Set(day.slots.map((s) => s.destName));
        assert.equal(destsInDay.size, 1);
      }

      const tightRes = await request(app)
        .post('/api/planner/generate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destinations: ['Coorg', 'Chikmagalur', 'Sakleshpur'],
          numberOfDays: 2,
          numberOfTravellers: 2,
          totalBudget: 25000,
          transportationMode: 'Own car',
          interests: ['Nature and waterfalls']
        });

      assert.equal(tightRes.status, 200);
      assert.ok(tightRes.body.plan.travelTimeSummary.oneWayTravelText);
      assert.ok(tightRes.body.plan.travelTimeSummary.roundTripTravelText);
      assert.ok(tightRes.body.plan.travelTimeSummary.feasibilityWarning);

      const tooManyRes = await request(app)
        .post('/api/planner/generate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destinations: ['Coorg', 'Chikmagalur', 'Sakleshpur', 'Hampi'],
          numberOfDays: 4,
          numberOfTravellers: 2,
          totalBudget: 30000,
          transportationMode: 'Own car'
        });

      assert.equal(tooManyRes.status, 400);
    });

    it('calculates budget across transportation modes and regenerates with new style', async () => {
      const budgetRes = await request(app)
        .post('/api/budget/calculate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destination: 'Gokarna',
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 15000,
          transportationMode: 'Bus'
        });

      assert.equal(budgetRes.status, 200);
      assert.equal(budgetRes.body.budget.isEstimate, true);
      assert.ok(budgetRes.body.budget.estimatedTotal > 0);
      assert.ok(budgetRes.body.budget.costPerPerson > 0);
      assert.ok(budgetRes.body.budget.costPerDay > 0);

      const regenRes = await request(app)
        .post('/api/planner/regenerate')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destination: 'Gokarna',
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 40000,
          transportationMode: 'Taxi / cab',
          interests: ['Beaches'],
          travelStyle: 'Premium'
        });

      assert.equal(regenRes.status, 200);
      assert.equal(regenRes.body.plan.budgetCategory, 'Premium');
    });
  });

  describe('4. Saved Trips CRUD & Cross-User Isolation', () => {
    it('saves a trip, retrieves it, edits it, prevents access by another user, and deletes it', async () => {
      // Register second user B
      const userBRes = await request(app)
        .post('/api/auth/register')
        .send({
          fullName: 'Vikram Shetty',
          email: 'vikram@example.com',
          password: 'Password789',
          confirmPassword: 'Password789'
        });
      userBToken = userBRes.body.token;

      // User A saves trip
      const createRes = await request(app)
        .post('/api/trips')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          startingLocation: 'Bengaluru',
          destination: 'Coorg',
          numberOfDays: 3,
          numberOfTravellers: 2,
          totalBudget: 20000,
          transportationMode: 'Own car',
          interests: ['Nature and waterfalls', 'Adventure']
        });

      assert.equal(createRes.status, 201);
      savedTripId = createRes.body.trip._id;
      assert.ok(savedTripId);

      // User A lists saved trips
      const listRes = await request(app)
        .get('/api/trips')
        .set('Authorization', `Bearer ${userAToken}`);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.count, 1);

      // User A fetches single trip
      const getRes = await request(app)
        .get(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userAToken}`);
      assert.equal(getRes.status, 200);
      assert.equal(getRes.body.trip.destination, 'Coorg');

      // User B cannot view, update, or delete User A's trip
      const bGet = await request(app)
        .get(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userBToken}`);
      assert.equal(bGet.status, 403);

      const bPut = await request(app)
        .put(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ numberOfDays: 5 });
      assert.equal(bPut.status, 403);

      const bDel = await request(app)
        .delete(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userBToken}`);
      assert.equal(bDel.status, 403);

      // User A updates trip
      const updateRes = await request(app)
        .put(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ numberOfDays: 4, totalBudget: 28000, transportationMode: 'Train' });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.trip.numberOfDays, 4);
      assert.equal(updateRes.body.trip.transportationMode, 'Train');

      // User A deletes trip
      const delRes = await request(app)
        .delete(`/api/trips/${savedTripId}`)
        .set('Authorization', `Bearer ${userAToken}`);
      assert.equal(delRes.status, 200);

      const listAfter = await request(app)
        .get('/api/trips')
        .set('Authorization', `Bearer ${userAToken}`);
      assert.equal(listAfter.body.count, 0);
    });
  });

  describe('5. Admin Account, User Management & Custom Places', () => {
    it('blocks regular users from admin endpoints and allows admin to add/delete users and custom places', async () => {
      // Non-admin blocked with 403
      const nonAdmin = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${userAToken}`);
      assert.equal(nonAdmin.status, 403);

      // Admin login
      const adminLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: DEFAULT_ADMIN_EMAIL,
          password: DEFAULT_ADMIN_PASSWORD
        });
      assert.equal(adminLogin.status, 200);
      assert.equal(adminLogin.body.user.role, 'admin');
      const adminToken = adminLogin.body.token;

      // Admin creates a user
      const createUserRes = await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Managed User',
          email: 'managed@example.com',
          password: 'Password123',
          role: 'user'
        });
      assert.equal(createUserRes.status, 201);
      const managedUserId = createUserRes.body.user.id;

      // Admin lists users
      const listUsersRes = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(listUsersRes.status, 200);
      assert.ok(listUsersRes.body.users.some((u) => u.email === 'managed@example.com'));

      // Admin deletes user
      const delUserRes = await request(app)
        .delete(`/api/admin/users/${managedUserId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(delUserRes.status, 200);

      // Admin adds custom place to Explore Karnataka
      const addDestRes = await request(app)
        .post('/api/admin/destinations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Hebbe Falls Ridge',
          district: 'Chikkamagaluru',
          region: 'Malnad',
          tags: ['waterfall', 'mountain'],
          bestSeason: 'Oct–Feb',
          averageDailyBudget: 2300,
          latitude: 13.54,
          longitude: 75.72,
          popularAttractions: ['Hebbe Falls', 'Z Point'],
          hiddenGems: ['Shanti Falls'],
          localFood: 'Malnad coffee'
        });
      assert.equal(addDestRes.status, 201);
      assert.equal(addDestRes.body.destination.name, 'Hebbe Falls Ridge');

      // Appears in public Explore Karnataka endpoint
      const searchCustom = await request(app).get('/api/destinations/search?q=Hebbe');
      assert.equal(searchCustom.status, 200);
      assert.ok(searchCustom.body.destinations.some((d) => d.name === 'Hebbe Falls Ridge'));

      // Cleanup custom destination
      const delDestRes = await request(app)
        .delete(`/api/admin/destinations/${addDestRes.body.destination._id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(delDestRes.status, 200);
    });
  });
});
