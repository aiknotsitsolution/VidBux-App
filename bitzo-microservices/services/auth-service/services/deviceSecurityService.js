const crypto = require("node:crypto");
const fs = require("node:fs");
const { GoogleAuth } = require("google-auth-library");
const Device = require("../models/Device");
const User = require("../models/usermodel");
const DeviceFingerprint = require("../models/DeviceFingerprintModel");
const PlayIntegrityToken = require("../models/PlayIntegrityToken");
const { logFraudEvent } = require("./vpn.service/fraud.service");
const { checkWebsiteDeviceBinding } = require("./browserDeviceBindingService");

const getDeviceSignals = (body = {}) => ({
  hardwareId: String(body.Hardware_ID || body.hardwareId || "").trim(),
  ssaid: String(body.SSAID || body.ssaid || "").trim(),
  deviceName: String(body.Device_Name || body.deviceName || "").trim(),
  claimedVirtual: body.Is_Virtual === true || body.isVirtual === true,
  playIntegrityToken: String(
    body.playIntegrityToken || body.Play_Integrity_Token || "",
  ).trim(),
  installationPath: String(
    body.installationPath || body.Installation_Path || "",
  ).trim(),
});

const isValidIdentifier = (value) => value.length >= 8 && value.length <= 512;

function verifyHmacRequest(req) {
  const secret = process.env.DEVICE_HMAC_SECRET;
  const signature = req.get("x-device-signature");
  const timestamp = req.get("x-device-timestamp");
  if (!secret && !signature && !timestamp)
    return { verified: false, required: false };
  if (!secret)
    return {
      verified: false,
      required: true,
      reason: "HMAC secret is not configured",
    };
  if (!signature || !timestamp || !/^\d{10,13}$/.test(timestamp)) {
    return { verified: false, required: true, reason: "Missing HMAC headers" };
  }
  const timestampMs =
    Number(timestamp) < 1e12 ? Number(timestamp) * 1000 : Number(timestamp);
  if (Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
    return {
      verified: false,
      required: true,
      reason: "Expired HMAC timestamp",
    };
  }
  const payload = `${timestamp}.${JSON.stringify(req.body || {})}`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");
  const valid =
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  return {
    verified: valid,
    required: true,
    reason: valid ? null : "Invalid HMAC signature",
  };
}

function serverVirtualCheck(req, signals) {
  const userAgent = String(req.get("user-agent") || "").toLowerCase();
  const emulatorPattern =
    /emulator|simulator|genymotion|sdk_gphone|android sdk built for x86|goldfish|ranchu/;
  const suspiciousPath =
    signals.installationPath &&
    !/^(?:\/data\/app|\/data\/user|[A-Za-z]:\\Program Files)/i.test(
      signals.installationPath,
    );
  return emulatorPattern.test(userAgent) || Boolean(suspiciousPath);
}

async function verifyPlayIntegrity(signals) {
  if (!signals.playIntegrityToken) {
    return {
      verified: false,
      checked: false,
      reason: "No Play Integrity token",
    };
  }
  const packageName = process.env.ANDROID_PACKAGE_NAME || "com.vidbuxapp.myapp";
  const credentials = process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS || "e219e955156ed98ae6e45766e6423b6216c8aae8";
  if (!packageName || !credentials) {
    return {
      verified: false,
      checked: false,
      reason: "Play Integrity is not configured",
    };
  }
  try {
    const auth = new GoogleAuth({
      credentials: JSON.parse(credentials),
      scopes: ["https://www.googleapis.com/auth/playintegrity"],
    });
    const client = await auth.getClient();
    const response = await client.request({
      url: `https://playintegrity.googleapis.com/v1/${packageName}:decodeIntegrityToken`,
      method: "POST",
      data: { integrity_token: signals.playIntegrityToken },
    });
    const payload = response.data?.tokenPayloadExternal || {};
    const appRecognition = payload.appIntegrity?.appRecognitionVerdict;
    const deviceVerdict =
      payload.deviceIntegrity?.deviceRecognitionVerdict || [];
    const verified =
      appRecognition === "PLAY_RECOGNIZED" &&
      deviceVerdict.some(
        (item) =>
          item === "MEETS_DEVICE_INTEGRITY" ||
          item === "MEETS_STRONG_INTEGRITY",
      );
    return {
      verified,
      checked: true,
      reason: verified ? null : "Play Integrity verdict rejected",
    };
  } catch (error) {
    return {
      verified: false,
      checked: true,
      reason:
        error.response?.data?.error?.message ||
        "Play Integrity verification failed",
    };
  }
}

let integrityTokenIndexPromise;

async function requireAndroidSignupIntegrity(req) {
  const token = String(req.body?.playIntegrityToken || "").trim();
  const isStaging = process.env.APP_ENV === "staging";
  const isNonProduction =
    process.env.NODE_ENV !== "production" &&
    process.env.APP_ENV !== "production";

  if (
    token === "DEV_BYPASS_TOKEN" &&
    ((isNonProduction && process.env.ALLOW_INTEGRITY_BYPASS !== "false") ||
      (isStaging && process.env.ALLOW_INTEGRITY_BYPASS === "true"))
  ) {
    req.playIntegrityVerified = true;
    return { ok: true };
  }

  const packageName = process.env.ANDROID_PACKAGE_NAME;
  const credentialsFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const credentialsJson = process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS;
  if (!packageName || (!credentialsFile && !credentialsJson)) {
    console.error("Android signup is blocked because Play Integrity is not configured.");
    return {
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
      message: "Android registration security is temporarily unavailable.",
    };
  }

  let serviceAccountCredentials;
  try {
    const rawCredentials = credentialsFile
      ? fs.readFileSync(credentialsFile, "utf8")
      : credentialsJson;
    serviceAccountCredentials = JSON.parse(rawCredentials);
  } catch (error) {
    console.error(
      "Play Integrity credentials must be valid service-account JSON in GOOGLE_PLAY_INTEGRITY_CREDENTIALS or a readable GOOGLE_APPLICATION_CREDENTIALS file:",
      error.message,
    );
    return {
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
      message: "Android registration security is temporarily unavailable.",
    };
  }
  if (
    serviceAccountCredentials.type !== "service_account" ||
    !serviceAccountCredentials.client_email ||
    !serviceAccountCredentials.private_key
  ) {
    console.error(
      "Play Integrity configuration is invalid: service-account JSON is missing required fields.",
    );
    return {
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
      message: "Android registration security is temporarily unavailable.",
    };
  }

  const nonce = String(req.body?.integrityNonce || "").trim();
  if (!token || nonce.length < 16 || nonce.length > 500) {
    return {
      ok: false,
      status: 403,
      code: "PLAY_INTEGRITY_REQUIRED",
      message: "Verify the official app installation before registering.",
    };
  }

  let payload;
  try {
    const auth = new GoogleAuth({
      credentials: serviceAccountCredentials,
      scopes: ["https://www.googleapis.com/auth/playintegrity"],
    });
    const client = await auth.getClient();
    const response = await client.request({
      url: `https://playintegrity.googleapis.com/v1/${packageName}:decodeIntegrityToken`,
      method: "POST",
      data: { integrity_token: token },
    });
    payload = response.data?.tokenPayloadExternal;
  } catch (error) {
    console.error(
      "Play Integrity token verification failed:",
      error.response?.data?.error?.message || error.message,
    );
    return {
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
      message: "Android registration security could not be verified. Try again later.",
    };
  }

  const requestDetails = payload?.requestDetails || {};
  const tokenTimestamp = Number(requestDetails.timestampMillis);
  const timestampIsFresh =
    Number.isFinite(tokenTimestamp) &&
    Math.abs(Date.now() - tokenTimestamp) <= 2 * 60 * 1000;
  const appVerdict = payload?.appIntegrity?.appRecognitionVerdict;
  const deviceVerdicts =
    payload?.deviceIntegrity?.deviceRecognitionVerdict || [];
  const deviceIsTrusted =
    Array.isArray(deviceVerdicts) &&
    deviceVerdicts.some((verdict) =>
      ["MEETS_DEVICE_INTEGRITY", "MEETS_STRONG_INTEGRITY"].includes(verdict),
    );

  if (
    requestDetails.requestPackageName !== packageName ||
    requestDetails.nonce !== nonce ||
    !timestampIsFresh ||
    appVerdict !== "PLAY_RECOGNIZED" ||
    !deviceIsTrusted
  ) {
    return {
      ok: false,
      status: 403,
      code: "PLAY_INTEGRITY_REJECTED",
      message: "This device or app installation did not pass security verification.",
    };
  }

  try {
    if (!integrityTokenIndexPromise) {
      integrityTokenIndexPromise = Promise.all([
        PlayIntegrityToken.collection.createIndex(
          { tokenHash: 1 },
          { name: "uniq_play_integrity_token_hash", unique: true },
        ),
        PlayIntegrityToken.collection.createIndex(
          { expiresAt: 1 },
          { name: "expire_play_integrity_tokens", expireAfterSeconds: 0 },
        ),
      ]);
    }
    await integrityTokenIndexPromise;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await PlayIntegrityToken.create({
      tokenHash,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
  } catch (error) {
    if (error.code === 11000) {
      return {
        ok: false,
        status: 409,
        code: "PLAY_INTEGRITY_REPLAYED",
        message: "This security verification has already been used. Please try again.",
      };
    }
    integrityTokenIndexPromise = null;
    console.error("Could not persist Play Integrity replay protection:", error);
    return {
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
      message: "Android registration security is temporarily unavailable.",
    };
  }

  req.playIntegrityVerified = true;
  return { ok: true };
}

async function checkDeviceRegistrationAvailability(req) {
  const signals = getDeviceSignals(req.body);
  const deviceId =
    signals.hardwareId || String(req.cookies?.device_id || "").trim();

  const browserBinding = await checkWebsiteDeviceBinding({
    req,
    deviceId,
    action: "register",
  });
  if (!browserBinding.ok) return browserBinding;

  if (!deviceId || !isValidIdentifier(deviceId)) return { ok: true };

  const existingUser = await User.findOne({ deviceId }).select("_id").lean();
  if (existingUser) {
    return {
      ok: false,
      status: 409,
      code: "DEVICE_ALREADY_REGISTERED",
      message: "This device already has an account. Please log in instead.",
    };
  }

  return { ok: true };
}

async function registerOrVerifyDevice({
  req,
  userId = null,
  allowAccountSwitch = false,
  deferAccountBinding = false,
}) {
  const signals = getDeviceSignals(req.body);
  const deviceId =
    signals.hardwareId || String(req.cookies?.device_id || "").trim();
  if (!deviceId || !isValidIdentifier(deviceId))
    return { ok: true, legacy: true, signals };

  // HMAC is for trusted mobile device payloads. Browser sessions use the
  // server-issued device cookie and must not be blocked by mobile headers.
  const isMobileDeviceRequest = Boolean(
    signals.hardwareId || signals.playIntegrityToken,
  );
  if (isMobileDeviceRequest && !req.playIntegrityVerified) {
    const hmac = verifyHmacRequest(req);
    if (
      (process.env.REQUIRE_DEVICE_HMAC === "true" || hmac.required) &&
      !hmac.verified
    ) {
      return {
        ok: false,
        status: 401,
        code: "INVALID_DEVICE_SIGNATURE",
        message: hmac.reason,
      };
    }
  }
  const integrity = req.playIntegrityVerified
    ? { verified: true, checked: true, reason: null }
    : await verifyPlayIntegrity(signals);
  const serverVirtual = serverVirtualCheck(req, signals);
  const existing = await Device.findOne({ device_id: deviceId });

  if (
    existing?.linked_user_id &&
    String(existing.linked_user_id) !== String(userId) &&
    !allowAccountSwitch
  ) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_ALREADY_LINKED",
      message: "This device is already linked to another account",
    };
  }

  const sameSsaidDifferentHardware = signals.ssaid
    ? await Device.findOne({
        ssaid: signals.ssaid,
        device_id: { $ne: deviceId },
      })
    : null;
  const cloneDetected = Boolean(
    sameSsaidDifferentHardware ||
    serverVirtual ||
    (integrity.checked && !integrity.verified),
  );
  const flagged = Boolean(existing?.is_flagged || cloneDetected);
  const record = await Device.findOneAndUpdate(
    { device_id: deviceId },
    {
      $set: {
        linked_user_id:
          deferAccountBinding
            ? existing?.linked_user_id || null
            : allowAccountSwitch && userId
              ? userId
              : existing?.linked_user_id || userId || null,
        ...(signals.ssaid ? { ssaid: signals.ssaid } : {}),
        ...(signals.deviceName ? { device_name: signals.deviceName } : {}),
        is_flagged: flagged,
        ...(cloneDetected
          ? {
              clone_detected: true,
              clone_reason: sameSsaidDifferentHardware
                ? "SSAAD matches another hardware ID"
                : integrity.reason || "Virtual or untrusted device",
            }
          : {}),
        trust_score: existing?.trust_score ?? 50,
        last_login: new Date(),
        play_integrity_verified: integrity.verified,
        ...(signals.installationPath
          ? { installation_path: signals.installationPath }
          : {}),
      },
      $setOnInsert: { device_id: deviceId },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );

  if (cloneDetected && userId) {
    await User.updateOne(
      { _id: userId },
      {
        $set: {
          rewardFrozen: true,
          rewardFrozenAt: new Date(),
          rewardFreezeReason: record.clone_reason,
        },
      },
    );
    await logFraudEvent({
      userId,
      eventType: "SUSPICIOUS_BEHAVIOR",
      severity: "high",
      deviceId,
      riskScoreImpact: 20,
      metadata: { reason: record.clone_reason, integrity },
    });
  }
  return {
    ok: true,
    legacy: false,
    deviceId,
    record,
    signals,
    integrity,
    cloneDetected,
  };
}

module.exports = {
  getDeviceSignals,
  verifyHmacRequest,
  verifyPlayIntegrity,
  requireAndroidSignupIntegrity,
  checkDeviceRegistrationAvailability,
  registerOrVerifyDevice,
  serverVirtualCheck,
};
