const { OAuth2Client } = require('google-auth-library');

const PLACEHOLDERS = new Set(['', 'your_google_oauth_client_id']);

let customTestVerifier = null;

function getGoogleClientId() {
  const clean = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  return PLACEHOLDERS.has(clean) ? '' : clean;
}

function getPublicGoogleAuthConfig() {
  const clientId = getGoogleClientId();
  return {
    enabled: Boolean(clientId),
    clientId: clientId || null
  };
}

function setGoogleVerifierForTest(fn) {
  customTestVerifier = typeof fn === 'function' ? fn : null;
}

/**
 * Verifies a Google OAuth 2.0 ID token returned by Google Identity Services.
 * Validates cryptographic signature, issuer, expiration, and audience (GOOGLE_CLIENT_ID).
 */
async function verifyGoogleIdToken(idToken) {
  if (customTestVerifier) {
    return customTestVerifier(idToken);
  }

  const clientId = getGoogleClientId();
  if (!clientId) {
    const err = new Error(
      'Google OAuth is not configured on the server. Add GOOGLE_CLIENT_ID in backend/.env.'
    );
    err.statusCode = 503;
    throw err;
  }

  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken: String(idToken || '').trim(),
    audience: clientId
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    const err = new Error('Invalid Google ID token payload.');
    err.statusCode = 401;
    throw err;
  }

  if (payload.email_verified !== true) {
    const err = new Error('Your Google account email is not verified.');
    err.statusCode = 400;
    throw err;
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase().trim(),
    fullName: payload.name || payload.email.split('@')[0],
    emailVerified: Boolean(payload.email_verified)
  };
}

module.exports = {
  getGoogleClientId,
  getPublicGoogleAuthConfig,
  verifyGoogleIdToken,
  setGoogleVerifierForTest
};
