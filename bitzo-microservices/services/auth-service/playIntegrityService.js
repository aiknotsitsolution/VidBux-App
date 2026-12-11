
const { GoogleAuth } = require("google-auth-library");

const PACKAGE_NAME = process.env.ANDROID_PACKAGE_NAME;
const PROJECT_NUMBER =
  process.env.PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER;

const SCOPES = [
  "https://www.googleapis.com/auth/playintegrity",
];

async function decodeIntegrityToken(integrityToken) {
  if (!integrityToken || typeof integrityToken !== "string") {
    throw new Error("Missing Play Integrity token");
  }

  if (PACKAGE_NAME !== "com.vidbuxapp.myapp") {
    throw new Error("Android package configuration mismatch");
  }

  if (PROJECT_NUMBER !== "199127990291") {
    throw new Error("Cloud project number mismatch");
  }

  const auth = new GoogleAuth({ scopes: SCOPES });
  const client = await auth.getClient();

  const accessTokenResult = await client.getAccessToken();
  const accessToken = accessTokenResult.token;

  if (!accessToken) {
    throw new Error("Google OAuth access token unavailable");
  }

  const endpoint =
    `https://playintegrity.googleapis.com/v1/` +
    `${PACKAGE_NAME}:decodeIntegrityToken`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      integrity_token: integrityToken,
    }),
  });

  const result = await response.json();

  if (!response.ok) {
    console.error("[PlayIntegrity] Google decode failed", {
      status: response.status,
      error: result.error?.message,
      errorCode: result.error?.status,
    });

    throw new Error(
      `Google Play Integrity decode failed: HTTP ${response.status}`
    );
  }

  return result.tokenPayloadExternal;
}

module.exports = { decodeIntegrityToken };
