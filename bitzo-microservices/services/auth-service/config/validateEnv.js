const JWT_SECRET_MIN_LENGTH = 32;
const { getPlayStoreReviewConfig } = require("../services/playStoreReviewConfig");
const fs = require("node:fs");
const path = require("node:path");

const REQUIRED_VARS = [
  "MONGO_URI",
  "JWT_SECRET",
  "IMAGEKIT_PUBLIC_KEY",
  "IMAGEKIT_PRIVATE_KEY",
  "IMAGEKIT_URL_ENDPOINT",
  "NODE_ENV",
  "APP_ENV",
  "ALLOW_INTEGRITY_BYPASS",
  "ANDROID_PACKAGE_NAME",
];
const VALID_ENVIRONMENTS = {
  NODE_ENV: ["development", "test", "production"],
  APP_ENV: ["development", "staging", "production"],
  ALLOW_INTEGRITY_BYPASS: ["true", "false"],
};

const validateEnv = () => {
  const missing = [];
  const invalid = [];

  if (!process.env.JWT_SECRET) {
    missing.push("JWT_SECRET");
  } else if (process.env.JWT_SECRET.length < JWT_SECRET_MIN_LENGTH) {
    console.error(
      `[validateEnv] JWT_SECRET is too weak: ${process.env.JWT_SECRET.length} characters (min ${JWT_SECRET_MIN_LENGTH}).`
    );
    process.exit(1);
  }

  REQUIRED_VARS.forEach((name) => {
    if (!process.env[name]) missing.push(name);
  });

  for (const [name, allowedValues] of Object.entries(VALID_ENVIRONMENTS)) {
    if (process.env[name] && !allowedValues.includes(process.env[name])) {
      invalid.push(`${name} must be one of: ${allowedValues.join(", ")}`);
    }
  }

  if (process.env.APP_ENV === "production") {
    if (process.env.ALLOW_INTEGRITY_BYPASS !== "false") {
      invalid.push("ALLOW_INTEGRITY_BYPASS must be false in production");
    }
    const credentialsFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const credentialsJson = process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS;
    if (!credentialsFile && !credentialsJson) {
      missing.push(
        "GOOGLE_APPLICATION_CREDENTIALS or GOOGLE_PLAY_INTEGRITY_CREDENTIALS",
      );
    } else {
      try {
        const rawCredentials = credentialsFile
          ? fs.readFileSync(path.resolve(__dirname, "..", credentialsFile), "utf8")
          : credentialsJson;
        const credentials = JSON.parse(rawCredentials);
        if (
          credentials.type !== "service_account" ||
          !credentials.client_email ||
          !credentials.private_key
        ) {
          invalid.push(
            "Play Integrity service-account credentials are missing required fields",
          );
        }
      } catch {
        invalid.push(
          "Play Integrity service-account credentials are unreadable or invalid JSON",
        );
      }
    }
  }

  try {
    getPlayStoreReviewConfig();
  } catch (error) {
    console.error(`[validateEnv] ${error.message}`);
    process.exit(1);
  }

  if (missing.length > 0) {
    console.error(`[validateEnv] Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }

  if (invalid.length > 0) {
    console.error(`[validateEnv] Invalid environment configuration: ${invalid.join("; ")}`);
    process.exit(1);
  }
};

module.exports = validateEnv;
