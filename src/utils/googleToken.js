import { OAuth2Client } from "google-auth-library";

const GOOGLE_ISSUERS = new Set([
  "accounts.google.com",
  "https://accounts.google.com",
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let oauthClient;

const getOAuthClient = () => {
  if (!oauthClient) {
    oauthClient = new OAuth2Client();
  }

  return oauthClient;
};

/**
 * Verifies a Google Identity Services ID token independently on the server.
 * google-auth-library validates the signature, issuer, audience and expiry;
 * the explicit checks below provide defense in depth.
 */
const verifyGoogleIdToken = async (credential) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;

  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }

  const ticket = await getOAuthClient().verifyIdToken({
    idToken: credential,
    audience: clientId,
  });

  const payload = ticket.getPayload();

  if (!payload) {
    throw new Error("Empty Google token payload");
  }

  if (!GOOGLE_ISSUERS.has(payload.iss)) {
    throw new Error("Invalid Google token issuer");
  }

  if (payload.aud !== clientId) {
    throw new Error("Google token audience mismatch");
  }

  if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) {
    throw new Error("Google token has expired");
  }

  if (payload.email_verified !== true) {
    throw new Error("Google email is not verified");
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

  if (
    typeof payload.sub !== "string" ||
    !payload.sub.trim() ||
    !EMAIL_REGEX.test(email)
  ) {
    throw new Error("Invalid Google identity payload");
  }

  return {
    googleId: payload.sub,
    email,
    name: typeof payload.name === "string" ? payload.name.trim().slice(0, 100) : "",
  };
};

export { verifyGoogleIdToken };
