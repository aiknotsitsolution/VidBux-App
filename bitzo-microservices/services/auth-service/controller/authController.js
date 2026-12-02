const User = require("../models/usermodel");
const WatchSession = require("../models/WatchSession");
const RefreshToken = require("../models/RefreshToken");
const Device = require("../models/Device");
const DeviceFingerprint = require("../models/DeviceFingerprintModel");
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
} = require("../utils/tokenService");
const bcrypt = require("bcryptjs"); // ΓåÉ make sure this is installed
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const mongoose = require("mongoose");
const imagekit = require("../utils/imagekit.js");
const path = require("path");
const { resolveDeviceId } = require("../utils/deviceCookie");
const {
  REFRESH_COOKIE,
  setRefreshCookie,
  clearRefreshCookie,
} = require("../utils/refreshCookie");

const {
  detectVPN,
  getClientIp,
} = require("../services/vpn.service/vpn.service.js");
const { evaluateSignupRequest } = require("../services/signupPolicy");
const {
  logFraudEvent,
  analyzeBehavior,
  applyRiskToUser,
  applyTrustRule,
} = require("../services/vpn.service/fraud.service.js");
const { logAuditEvent } = require("../services/auditEventService");
const {
  registerOrVerifyDevice,
  requireAndroidSignupIntegrity,
  checkDeviceRegistrationAvailability,
} = require("../services/deviceSecurityService");
const {
  checkClientHardwareBinding,
  bindClientHardwareUuid,
} = require("../services/clientHardwareBindingService");
const {
  checkWebsiteDeviceBinding,
  claimWebsiteDeviceBinding,
} = require("../services/browserDeviceBindingService");
const transporter = require("../Email/nodemailer.js");
const getRegisterMailOptions = require("../Email/register.js");
const getLoginMailOptions = require("../Email/login.js");
const getPasswordResetMailOptions = require("../Email/password.js");
const {
  classifySmtpError,
  EMAIL_PROVIDER_LIMIT_CODE,
} = require("../Email/classifySmtpError");
const getPasswordChangeConfirmationMailOptions = require("../Email/passwordReset.js");
const { getPlayStoreReviewConfig } = require("../services/playStoreReviewConfig");

const timingSafeStringEqual = (candidate, expected) => {
  if (typeof candidate !== "string" || typeof expected !== "string") {
    return false;
  }
  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  return (
    candidateBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(candidateBuffer, expectedBuffer)
  );
};

// Creates a refresh-token session for a user/admin and returns the raw token.
// Only the hash is persisted. The caller sets the httpOnly cookie.
const createAuthSession = async (userId, kind = "user") => {
  const refreshToken = signRefreshToken({ sub: String(userId), kind });
  await RefreshToken.create({
    userId,
    kind,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });
  return refreshToken;
};

const detachPreviousDeviceOwner = async (deviceId, userId) => {
  if (!deviceId) return;

  const previousOwners = await User.find({
    deviceId,
    _id: { $ne: userId },
  })
    .select("_id")
    .lean();
  if (previousOwners.length === 0) return;

  const previousUserIds = previousOwners.map((owner) => owner._id);
  await User.updateMany(
    { _id: { $in: previousUserIds }, deviceId },
    { $unset: { deviceId: 1 } },
  );
  await RefreshToken.updateMany(
    { userId: { $in: previousUserIds }, kind: "user", revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
};

const generateOtp = () => String(Math.floor(100000 + Math.random() * 900000));
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_WINDOW_MS = 15 * 60 * 1000;
const MAX_OTP_SENDS = 3;
const MAX_OTP_ATTEMPTS = 5;

const otpError = (message, statusCode, code = "OTP_REQUEST_FAILED") => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
};

const sendMailSafely = async (mailOptions) => {
  if (!mailOptions?.to || !transporter?.sendMail) {
    return { sent: false, reason: "mailer-not-configured" };
  }

  try {
    const result = await transporter.sendMail(mailOptions);
    if (result && result.accepted && result.accepted.length === 0) {
      return { sent: false, reason: "smtp-rejected" };
    }
    return {
      sent: true,
      messageId: result?.messageId || null,
      acceptedCount: Array.isArray(result?.accepted)
        ? result.accepted.length
        : null,
    };
  } catch (error) {
    console.error("Email send failed:", error.message);
    return {
      sent: false,
      reason: error.message,
      ...classifySmtpError(error),
    };
  }
};

const issueOtpToDevice = async ({
  deviceId,
  user,
  purpose = "login",
  browserFingerprint = null,
  userId = null,
  otpOverride = null,
  skipEmailDelivery = false,
}) => {
  if (!deviceId || !user?.email) return null;

  const now = new Date();
  const existing = await DeviceFingerprint.findOne({ deviceId });
  if (
    existing?.lastOtpSentAt &&
    new Date(existing.lastOtpSentAt).getTime() > now.getTime() - OTP_COOLDOWN_MS
  ) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (new Date(existing.lastOtpSentAt).getTime() +
          OTP_COOLDOWN_MS -
          now.getTime()) /
          1000,
      ),
    );
    const error = otpError(
      `Please wait ${retryAfterSeconds} seconds before requesting another code`,
      429,
      "OTP_COOLDOWN",
    );
    error.retryAfterSeconds = retryAfterSeconds;
    throw error;
  }

  const inWindow =
    existing?.otpSendWindowStartedAt &&
    new Date(existing.otpSendWindowStartedAt).getTime() >
      now.getTime() - OTP_WINDOW_MS;
  const windowStartedAt = inWindow
    ? new Date(existing.otpSendWindowStartedAt)
    : now;
  const sendsInWindow = inWindow ? existing.otpSendsInWindow || 0 : 0;
  if (sendsInWindow >= MAX_OTP_SENDS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (windowStartedAt.getTime() + OTP_WINDOW_MS - now.getTime()) / 1000,
      ),
    );
    const error = otpError(
      "OTP resend limit reached. Try again later.",
      429,
      "OTP_RESEND_LIMIT",
    );
    error.retryAfterSeconds = retryAfterSeconds;
    throw error;
  }

  const otp = otpOverride || generateOtp();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  try {
    await DeviceFingerprint.findOneAndUpdate(
      existing?.lastOtpSentAt
        ? { deviceId, lastOtpSentAt: existing.lastOtpSentAt }
        : { deviceId },
      {
        $set: {
          ...(userId ? { userId } : {}),
          pendingOtp: otp,
          otpExpiresAt: expiresAt,
          otpPurpose: purpose,
          pendingOtpEmail: String(user.email).trim().toLowerCase(),
          ...(browserFingerprint ? { pendingOtpFingerprint: browserFingerprint } : {}),
          lastOtpSentAt: now,
          otpAttempts: 0,
          otpSendWindowStartedAt: windowStartedAt,
          otpSendsInWindow: sendsInWindow + 1,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (error.code === 11000) {
      throw otpError(
        "An OTP request is already being processed",
        429,
        "OTP_DUPLICATE_REQUEST",
      );
    }
    throw error;
  }

  if (!skipEmailDelivery) {
    const mailResult = await sendMailSafely(
      getLoginMailOptions(user.email, user.name, otp),
    );
    if (!mailResult.sent) {
      const deliveryError = mailResult.code
        ? mailResult
        : {
            code: "OTP_EMAIL_SEND_FAILED",
            message: "Verification email could not be sent. Please try again later.",
          };
      await DeviceFingerprint.updateOne(
        { deviceId },
        {
          $unset: {
            pendingOtp: 1,
            otpExpiresAt: 1,
            otpPurpose: 1,
            pendingOtpEmail: 1,
            pendingOtpFingerprint: 1,
          },
        },
      );

      throw otpError(
        deliveryError.message,
        503,
        deliveryError.code,
      );
    }
  }

  return otp;
};

/* ===================== REGISTER ===================== */
exports.registerUser = async (req, res) => {
  try {
    const { name, email, password, otp } = req.body;
    if (req.body.termsAccepted !== true) {
      return res.status(400).json({
        success: false,
        code: "TERMS_ACCEPTANCE_REQUIRED",
        message: "Accept the Terms of Service and Privacy Policy to create an account.",
      });
    }
    if (req.body.ageConfirmed !== true) {
      return res.status(400).json({
        success: false,
        code: "AGE_CONFIRMATION_REQUIRED",
        message: "You must confirm that you are at least 18 years old.",
      });
    }
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";
    const phoneInput =
      typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const phoneDigits =
      typeof req.body.phone === "string"
        ? req.body.phone.replace(/\D/g, "")
        : "";
    const phone =
      phoneDigits.length === 10
        ? `+91${phoneDigits}`
        : phoneDigits.length === 12 && phoneDigits.startsWith("91")
          ? `+${phoneDigits}`
          : "";

    // Which client registered this user — used by the admin panel to
    // show/filter "Website" vs "App" signups. The mobile app sends an
    // `X-Client-Platform: app` header (see MyApp/config/api.tsx); the
    // website sends nothing and defaults to "website". A `platform`
    // field in the body (if a client ever sends one) wins over the header.
    const headerPlatform = String(
      req.headers["x-client-platform"] || "",
    ).toLowerCase();
    const bodyPlatform = String(req.body.platform || "").toLowerCase();
    const platform =
      bodyPlatform === "app" || headerPlatform === "app" ? "app" : "website";

    if (
      !normalizedName ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
      !password ||
      (phoneInput && !phone)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter your name, a valid email, and a password.",
      });
    }

    if (String(password).length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
    }

    let deviceId = resolveDeviceId(req, res);
    const registrationDeviceId = String(
      req.body.Hardware_ID || req.body.hardwareId || deviceId,
    ).trim();
    const ip = getClientIp(req);
    const ua = req.headers["user-agent"] || "unknown";

    const previousRegistration = registrationDeviceId
      ? await User.findOne({
          deviceId: registrationDeviceId,
          email: normalizedEmail,
        }).select("+password")
      : null;

    if (previousRegistration) {
      const browserBinding = await checkWebsiteDeviceBinding({
        req,
        deviceId: registrationDeviceId,
        userId: previousRegistration._id,
        action: "login",
      });
      if (!browserBinding.ok) {
        return res.status(browserBinding.status).json({
          success: false,
          code: browserBinding.code,
          message: browserBinding.message,
        });
      }

      if (
        (previousRegistration.status &&
          previousRegistration.status !== "active") ||
        !(await bcrypt.compare(password, previousRegistration.password))
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid email or password",
        });
      }

      const hardwareBindingCheck = await checkClientHardwareBinding({
        clientHardwareUuid: req.body.clientHardwareUuid,
        userId: previousRegistration._id,
      });
      if (!hardwareBindingCheck.ok) {
        return res.status(hardwareBindingCheck.status).json({
          success: false,
          code: hardwareBindingCheck.code,
          message: hardwareBindingCheck.message,
        });
      }

      if (!otp) {
        const otpCode = await issueOtpToDevice({
          deviceId: registrationDeviceId,
          user: previousRegistration,
          purpose: "register",
          browserFingerprint: browserBinding.fingerprint,
        });

        return res.status(200).json({
          success: true,
          requiresOtp: true,
          message: "Email OTP has been sent. Verify it to finish registration.",
          otpCode: process.env.NODE_ENV !== "production" ? otpCode : undefined,
        });
      }

      const fingerprintRecord = await DeviceFingerprint.findOne({
        deviceId: registrationDeviceId,
      });
      if (
        !fingerprintRecord ||
        !fingerprintRecord.pendingOtp ||
        fingerprintRecord.otpPurpose !== "register" ||
        fingerprintRecord.pendingOtpEmail !== normalizedEmail ||
        (browserBinding.fingerprint &&
          fingerprintRecord.pendingOtpFingerprint !==
            browserBinding.fingerprint)
      ) {
        return res.status(401).json({
          success: false,
          message: "OTP session expired. Please register again.",
        });
      }

      const otpMatches =
        String(fingerprintRecord.pendingOtp) === String(otp);
      const otpExpired =
        !fingerprintRecord.otpExpiresAt ||
        new Date(fingerprintRecord.otpExpiresAt).getTime() < Date.now();
      if (!otpMatches || otpExpired) {
        if (otpExpired) {
          await DeviceFingerprint.updateOne(
            { deviceId: registrationDeviceId },
            { $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 } },
          );
        } else {
          const attempts = (fingerprintRecord.otpAttempts || 0) + 1;
          if (attempts >= MAX_OTP_ATTEMPTS) {
            await DeviceFingerprint.updateOne(
              { deviceId: registrationDeviceId },
              {
                $set: { otpAttempts: attempts },
                $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 },
              },
            );
            return res.status(401).json({
              success: false,
              code: "OTP_ATTEMPTS_EXCEEDED",
              message: "Too many incorrect attempts. Please request a new code.",
            });
          }
          await DeviceFingerprint.updateOne(
            { deviceId: registrationDeviceId },
            { $set: { otpAttempts: attempts } },
          );
        }
        return res.status(401).json({
          success: false,
          message: "Invalid or expired OTP.",
        });
      }

      const hardwareBinding = await bindClientHardwareUuid({
        clientHardwareUuid: req.body.clientHardwareUuid,
        userId: previousRegistration._id,
      });
      if (!hardwareBinding.ok) {
        return res.status(hardwareBinding.status).json({
          success: false,
          code: hardwareBinding.code,
          message: hardwareBinding.message,
        });
      }

      const deviceCheck = await registerOrVerifyDevice({
        req,
        userId: previousRegistration._id,
      });
      if (!deviceCheck.ok) {
        return res.status(deviceCheck.status).json({
          success: false,
          code: deviceCheck.code,
          message: deviceCheck.message,
        });
      }

      await DeviceFingerprint.updateOne(
        { deviceId: registrationDeviceId },
        {
          $set: {
            userId: previousRegistration._id,
            lastIp: ip,
            userAgent: ua,
            lastSeen: new Date(),
            ...(browserBinding.fingerprint
              ? { fingerprint: browserBinding.fingerprint }
              : {}),
          },
          $addToSet: { associatedUsers: previousRegistration._id },
          $unset: {
            pendingOtp: 1,
            otpExpiresAt: 1,
            otpPurpose: 1,
            pendingOtpEmail: 1,
            pendingOtpFingerprint: 1,
          },
        },
      );

      const token = signAccessToken({
        userId: previousRegistration._id,
        role: previousRegistration.role,
        deviceId: registrationDeviceId,
      });
      const refreshToken = await createAuthSession(
        previousRegistration._id,
        "user",
      );
      setRefreshCookie(res, refreshToken, "user");

      return res.status(201).json({
        success: true,
        message: "Registration completed successfully",
        token,
        user: {
          _id: previousRegistration._id,
          name: previousRegistration.name,
          email: previousRegistration.email,
          phone: previousRegistration.phone,
          phoneVerified: previousRegistration.phoneVerified,
          emailVerified: previousRegistration.emailVerified,
          role: previousRegistration.role,
          trustScore: previousRegistration.trustScore,
          avatar: previousRegistration.avatar || null,
          platform: previousRegistration.platform,
          needsPhoneBinding: !previousRegistration.phone,
        },
      });
    }

    const signupCheck = await evaluateSignupRequest(req);
    if (!signupCheck.ok) {
      if (signupCheck.code === "VPN_OR_PROXY_DETECTED") {
        await logFraudEvent({
          userId: null,
          eventType: signupCheck.vpnInfo.isVPN
            ? "VPN_DETECTED"
            : "PROXY_DETECTED",
          severity: "high",
          ip,
          deviceId,
          userAgent: ua,
          isVPN: signupCheck.vpnInfo.isVPN,
          isProxy: signupCheck.vpnInfo.isProxy,
          riskScoreImpact: 25,
          metadata: { action: "blocked_register" },
        });
      }
      return res.status(signupCheck.status).json({
        success: false,
        code: signupCheck.code,
        message: signupCheck.message,
      });
    }
    const { ipHash, vpnInfo } = signupCheck;

    const deviceRegistrationCheck =
      await checkDeviceRegistrationAvailability(req);
    if (!deviceRegistrationCheck.ok) {
      return res.status(deviceRegistrationCheck.status).json({
        success: false,
        code: deviceRegistrationCheck.code,
        message: deviceRegistrationCheck.message,
      });
    }
    const browserFingerprint = deviceRegistrationCheck.fingerprint || null;

    if (platform === "app") {
      const integrityCheck = await requireAndroidSignupIntegrity(req);
      if (!integrityCheck.ok) {
        return res.status(integrityCheck.status).json({
          success: false,
          code: integrityCheck.code,
          message: integrityCheck.message,
        });
      }
    }

    const hardwareBindingCheck = await checkClientHardwareBinding({
      clientHardwareUuid: req.body.clientHardwareUuid,
      userId: null,
    });
    if (!hardwareBindingCheck.ok) {
      return res.status(hardwareBindingCheck.status).json({
        success: false,
        code: hardwareBindingCheck.code,
        message: hardwareBindingCheck.message,
      });
    }

    const deviceCheck = await registerOrVerifyDevice({ req });
    if (!deviceCheck.ok) {
      return res.status(deviceCheck.status).json({
        success: false,
        code: deviceCheck.code,
        message: deviceCheck.message,
      });
    }
    if (!deviceCheck.legacy && deviceCheck.deviceId) {
      deviceId = deviceCheck.deviceId;
    }

    const userExists = await User.findOne({ email: normalizedEmail });
    if (userExists) {
      return res.status(400).json({
        success: false,
        message: "Email already registered",
      });
    }
    const phoneExists = phone
      ? await User.findOne({ phone }).select("_id").lean()
      : null;
    if (phoneExists) {
      return res.status(409).json({
        success: false,
        code: "PHONE_ALREADY_REGISTERED",
        message: "This mobile number is already linked to an account.",
      });
    }

    if (otp) {
      const fingerprintRecord = await DeviceFingerprint.findOne({ deviceId });
      if (
        !fingerprintRecord ||
        !fingerprintRecord.pendingOtp ||
        fingerprintRecord.otpPurpose !== "register" ||
        fingerprintRecord.pendingOtpEmail !== normalizedEmail ||
        (browserFingerprint &&
          fingerprintRecord.pendingOtpFingerprint !== browserFingerprint)
      ) {
        return res.status(401).json({
          success: false,
          message: "OTP session expired. Please register again.",
        });
      }

      const otpMatches = String(fingerprintRecord.pendingOtp) === String(otp);
      const otpExpired =
        !fingerprintRecord.otpExpiresAt ||
        new Date(fingerprintRecord.otpExpiresAt).getTime() < Date.now();
      if (!otpMatches || otpExpired) {
        if (otpExpired) {
          await DeviceFingerprint.updateOne(
            { deviceId },
            { $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 } },
          );
        } else {
          const attempts = (fingerprintRecord.otpAttempts || 0) + 1;
          if (attempts >= MAX_OTP_ATTEMPTS) {
            await DeviceFingerprint.updateOne(
              { deviceId },
              {
                $set: { otpAttempts: attempts },
                $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 },
              },
            );
            return res.status(401).json({
              success: false,
              code: "OTP_ATTEMPTS_EXCEEDED",
              message: "Too many incorrect attempts. Please request a new code.",
            });
          }
          await DeviceFingerprint.updateOne(
            { deviceId },
            { $set: { otpAttempts: attempts } },
          );
        }
        return res.status(401).json({
          success: false,
          message: "Invalid or expired OTP.",
        });
      }

      const duplicateAccount = await User.findOne({
        $or: [
          { email: normalizedEmail },
          ...(phone ? [{ phone }] : []),
        ],
      })
        .select("_id")
        .lean();
      if (duplicateAccount) {
        await DeviceFingerprint.updateOne(
          { deviceId },
          { $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 } },
        );
        return res.status(409).json({
          success: false,
          message: "This email or mobile number is already linked to an account.",
        });
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);

      const user = await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        emailVerified: true,
        phone: phone || null,
        phoneVerified: false,
        deviceId,
        deviceVerified: true,
        ipAddress: ip,
        signupIpHash: ipHash,
        platform,
      });

      const hardwareBinding = await bindClientHardwareUuid({
        clientHardwareUuid: req.body.clientHardwareUuid,
        userId: user._id,
      });
      if (!hardwareBinding.ok) {
        await User.deleteOne({ _id: user._id });
        return res.status(hardwareBinding.status).json({
          success: false,
          code: hardwareBinding.code,
          message: hardwareBinding.message,
        });
      }

      await registerOrVerifyDevice({ req, userId: user._id });

      await DeviceFingerprint.updateOne(
        { deviceId },
        {
          $set: {
            userId: user._id,
            lastIp: ip,
            userAgent: ua,
            lastSeen: new Date(),
            ...(browserFingerprint
              ? { browserDeviceFingerprint: browserFingerprint }
              : {}),
          },
          $addToSet: { associatedUsers: user._id },
          $unset: {
            pendingOtp: 1,
            otpExpiresAt: 1,
            otpPurpose: 1,
            pendingOtpEmail: 1,
            pendingOtpFingerprint: 1,
          },
        },
      );

      await logFraudEvent({
        userId: user._id,
        eventType: "REGISTER",
        severity: "low",
        ip,
        deviceId,
        userAgent: ua,
        isVPN: false,
        isProxy: false,
        riskScoreImpact: 0,
        metadata: vpnInfo ? { country: vpnInfo.country } : {},
      });

      await sendMailSafely(getRegisterMailOptions(user.email, user.name));

      const token = signAccessToken({
        userId: user._id,
        role: user.role,
        deviceId,
      });
      const refreshToken = await createAuthSession(user._id, "user");
      setRefreshCookie(res, refreshToken, "user");

      return res.status(201).json({
        success: true,
        message: "User registered successfully",
        token,
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          phoneVerified: user.phoneVerified,
          emailVerified: user.emailVerified,
          role: user.role,
          trustScore: user.trustScore,
          avatar: user.avatar || null,
          platform: user.platform,
          needsPhoneBinding: !user.phone,
        },
      });
    }

    const otpCode = await issueOtpToDevice({
      deviceId,
      user: {
        email: normalizedEmail,
        name: normalizedName,
      },
      purpose: "register",
      browserFingerprint,
    });

    return res.status(200).json({
      success: true,
      requiresOtp: true,
      message: "Email OTP has been sent. Verify it to complete registration.",
      otpCode: process.env.NODE_ENV !== "production" ? otpCode : undefined,
    });
  } catch (error) {
    console.error("Register error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      retryAfterSeconds: error.retryAfterSeconds,
      message: error.statusCode === 429
        ? error.message
        : error.statusCode === 503
          ? error.message
          : "Registration failed",
    });
  }
};

exports.saveDeviceFingerprint = async (req, res) => {
  try {
    const { fingerprint } = req.body || {};
    const deviceId = resolveDeviceId(req, res);
    const rawUserId = req.user?.id || req.user?._id || req.body?.userId || null;
    const userId = rawUserId
      ? new mongoose.Types.ObjectId(String(rawUserId))
      : null;
    const ip = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "unknown";

    if (userId) {
      const user = await User.findById(userId).select("deviceId name email");
      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      const otherUserWithThisDevice = await User.findOne({
        deviceId,
        _id: { $ne: userId },
      }).select("_id");

      if (otherUserWithThisDevice) {
        return res.status(409).json({
          success: false,
          message:
            "This device is already linked to another user. One user can have only one active device.",
        });
      }

      if (user.deviceId && user.deviceId !== deviceId) {
        const existingOtherRecord = await DeviceFingerprint.findOne({
          userId,
        });

        if (
          existingOtherRecord &&
          String(existingOtherRecord.deviceId) !== String(deviceId)
        ) {
          existingOtherRecord.deviceId = deviceId;
          existingOtherRecord.fingerprint =
            fingerprint || existingOtherRecord.fingerprint;
          existingOtherRecord.userAgent = userAgent;
          existingOtherRecord.lastIp = ip;
          existingOtherRecord.lastSeen = new Date();
          existingOtherRecord.associatedUsers = [userId];
          existingOtherRecord.userId = userId;
          await existingOtherRecord.save();

          user.deviceId = deviceId;
          user.deviceVerified = true;
          user.deviceFingerprint = fingerprint || user.deviceFingerprint;
          user.ipAddress = ip;
          await user.save();

          return res.status(200).json({
            success: true,
            deviceId,
            fingerprint: existingOtherRecord.fingerprint,
          });
        }
      }

      if (!user.deviceId || user.deviceId === deviceId) {
        user.deviceId = deviceId;
        if (req.user?.id || req.user?._id) {
          user.deviceVerified = true;
          user.deviceFingerprint = fingerprint || user.deviceFingerprint;
          user.ipAddress = ip;
        }
        await user.save();
      }
    }

    const existingByDevice = await DeviceFingerprint.findOne({ deviceId });
    const existingByUser = userId
      ? await DeviceFingerprint.findOne({ userId })
      : null;

    if (
      existingByUser &&
      existingByDevice &&
      String(existingByUser._id) !== String(existingByDevice._id)
    ) {
      await DeviceFingerprint.deleteOne({ _id: existingByUser._id });
    }

    const existing = existingByDevice || existingByUser;
    if (existing) {
      existing.deviceId = deviceId;
      existing.userId = userId || existing.userId;
      existing.fingerprint = fingerprint || existing.fingerprint;
      existing.userAgent = userAgent;
      existing.lastIp = ip;
      existing.lastSeen = new Date();

      if (userId) {
        existing.associatedUsers = existing.associatedUsers.some(
          (id) => String(id) === String(userId),
        )
          ? existing.associatedUsers
          : [...existing.associatedUsers, userId];
      }

      await existing.save();
      if (userId && (req.user?.id || req.user?._id)) {
        await User.findByIdAndUpdate(userId, {
          $set: {
            deviceVerified: true,
            ...(fingerprint ? { deviceFingerprint: fingerprint } : {}),
            ipAddress: ip,
          },
        });
      }
      return res.status(200).json({
        success: true,
        deviceId,
        fingerprint: existing.fingerprint,
      });
    }

    const record = await DeviceFingerprint.create({
      deviceId,
      userId,
      fingerprint: fingerprint || null,
      userAgent,
      lastIp: ip,
      lastSeen: new Date(),
      associatedUsers: userId ? [userId] : [],
    });

    if (userId) {
      const user = await User.findById(userId).select("name email");
      if (user) {
        if (req.user?.id || req.user?._id) {
          await User.updateOne(
            { _id: userId },
            {
              $set: {
                deviceVerified: true,
                ...(fingerprint ? { deviceFingerprint: fingerprint } : {}),
                ipAddress: ip,
              },
            },
          );
        }
        await sendMailSafely(getLoginMailOptions(user.email, user.name));
      }
    }

    return res.status(200).json({
      success: true,
      deviceId,
      fingerprint: record.fingerprint,
    });
  } catch (error) {
    console.error("Device fingerprint save error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to save device fingerprint",
    });
  }
};

exports.loginUser = async (req, res) => {
  try {
    if (req.body?.ageConfirmed !== true) {
      return res.status(400).json({
        success: false,
        code: "AGE_CONFIRMATION_REQUIRED",
        message: "You must confirm that you are at least 18 years old.",
      });
    }
    if (req.body?.termsAccepted !== true) {
      return res.status(400).json({
        success: false,
        code: "TERMS_ACCEPTANCE_REQUIRED",
        message: "Accept the Terms of Service and Privacy Policy to continue.",
      });
    }
    const { email, password } = req.body;
    let otp = req.body?.otp;
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";
    const playStoreReviewConfig = getPlayStoreReviewConfig();
    const isPlayStoreReviewer =
      playStoreReviewConfig?.email === normalizedEmail;

    if (!normalizedEmail) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const ip = getClientIp(req);
    const ua = req.headers["user-agent"] || "unknown";
    let deviceId = resolveDeviceId(req, res);
    let browserFingerprint = null;

    let user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user) {
      if (
        isPlayStoreReviewer &&
        timingSafeStringEqual(password, playStoreReviewConfig.password)
      ) {
        const hashedPassword = await bcrypt.hash(
          playStoreReviewConfig.password,
          10,
        );
        try {
          user = await User.create({
            name: "Play Store Reviewer",
            email: normalizedEmail,
            password: hashedPassword,
            emailVerified: true,
            platform: "app",
            role: "viewer",
          });
        } catch (error) {
          if (error.code !== 11000) throw error;
          user = await User.findOne({ email: normalizedEmail }).select(
            "+password",
          );
        }
      }
    }

    if (!user) {
      await logFraudEvent({
        userId: null,
        eventType: "LOGIN_FAILED",
        severity: "medium",
        ip,
        deviceId,
        userAgent: ua,
        riskScoreImpact: 8,
        metadata: { reason: "user_not_found" },
      });

      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // ========== PASSWORD STEP (no OTP yet) ==========
    if (!otp || isPlayStoreReviewer) {
      if (!password) {
        return res.status(400).json({
          success: false,
          message: "Password is required",
        });
      }

      const passwordMatches = isPlayStoreReviewer
        ? timingSafeStringEqual(password, playStoreReviewConfig.password)
        : await bcrypt.compare(password, user.password);
      if (!passwordMatches) {
        await logFraudEvent({
          userId: user._id,
          eventType: "LOGIN_FAILED",
          severity: "medium",
          ip,
          deviceId,
          userAgent: ua,
          riskScoreImpact: 8,
          metadata: { reason: "wrong_password" },
        });

        const { riskPoints, reasons } = await analyzeBehavior(user._id);
        if (riskPoints > 0) {
          await applyRiskToUser(user._id, riskPoints, reasons);
        }

        return res.status(401).json({
          success: false,
          message: "Invalid email or password",
        });
      }

      const browserBinding = await checkWebsiteDeviceBinding({
        req,
        deviceId,
        userId: user._id,
        action: "login",
      });
      if (!browserBinding.ok) {
        return res.status(browserBinding.status).json({
          success: false,
          code: browserBinding.code,
          message: browserBinding.message,
        });
      }
      browserFingerprint = browserBinding.fingerprint;

      const hardwareBindingCheck = await checkClientHardwareBinding({
        clientHardwareUuid: req.body.clientHardwareUuid,
        userId: user._id,
        allowAccountSwitch: true,
      });
      if (!hardwareBindingCheck.ok) {
        return res.status(hardwareBindingCheck.status).json({
          success: false,
          code: hardwareBindingCheck.code,
          message: hardwareBindingCheck.message,
        });
      }

      const deviceCheck = await registerOrVerifyDevice({
        req,
        userId: user._id,
        allowAccountSwitch: true,
        deferAccountBinding: true,
      });
      if (!deviceCheck.ok) {
        return res.status(deviceCheck.status).json({
          success: false,
          code: deviceCheck.code,
          message: deviceCheck.message,
        });
      }
      if (!deviceCheck.legacy && deviceCheck.deviceId) {
        deviceId = deviceCheck.deviceId;
      }

      // Keep device ownership unchanged until the login OTP is verified.

      // ---------- VPN / Proxy check ----------
      if (!isPlayStoreReviewer) {
        const vpnInfo = await detectVPN(ip);
        if (vpnInfo.isVPN || vpnInfo.isProxy) {
          await logFraudEvent({
            userId: user._id,
            eventType: vpnInfo.isVPN ? "VPN_DETECTED" : "PROXY_DETECTED",
            severity: "high",
            ip,
            deviceId,
            userAgent: ua,
            isVPN: vpnInfo.isVPN,
            isProxy: vpnInfo.isProxy,
            riskScoreImpact: 25,
            metadata: {
              country: vpnInfo.country,
              action: "blocked_login",
            },
          });

          await applyRiskToUser(user._id, 25, [
            vpnInfo.isVPN ? "VPN detected on login" : "Proxy detected on login",
          ]);

          return res.status(403).json({
            success: false,
            code: "VPN_OR_PROXY_DETECTED",
            message:
              "Login is not allowed over VPN or proxy. Please disable it and try again.",
          });
        }
      }

      // Issue OTP
      const otpCode = await issueOtpToDevice({
        deviceId,
        user,
        purpose: "login",
        browserFingerprint: browserBinding.fingerprint,
        ...(isPlayStoreReviewer
          ? {
              otpOverride: playStoreReviewConfig.otp,
              skipEmailDelivery: true,
            }
          : {}),
      });

      if (isPlayStoreReviewer) {
        otp = playStoreReviewConfig.otp;
      } else {
        return res.status(200).json({
          success: true,
          requiresOtp: true,
          message: "OTP has been sent to your email. Verify it to complete login.",
          otpCode: process.env.NODE_ENV !== "production" ? otpCode : undefined,
        });
      }
    }

    // ========== OTP VERIFICATION STEP ==========
    const otpBrowserBinding = await checkWebsiteDeviceBinding({
      req,
      deviceId,
      userId: user._id,
      action: "login",
    });
    if (!otpBrowserBinding.ok) {
      return res.status(otpBrowserBinding.status).json({
        success: false,
        code: otpBrowserBinding.code,
        message: otpBrowserBinding.message,
      });
    }
    browserFingerprint = otpBrowserBinding.fingerprint;

    const otpDeviceCheck = await registerOrVerifyDevice({
      req,
      userId: user._id,
      allowAccountSwitch: true,
      deferAccountBinding: true,
    });
    if (!otpDeviceCheck.ok) {
      return res.status(otpDeviceCheck.status).json({
        success: false,
        code: otpDeviceCheck.code,
        message: otpDeviceCheck.message,
      });
    }
    if (!otpDeviceCheck.legacy && otpDeviceCheck.deviceId) {
      deviceId = otpDeviceCheck.deviceId;
    }

    const fingerprintRecord = await DeviceFingerprint.findOne({ deviceId });
    if (
      !fingerprintRecord ||
      !fingerprintRecord.pendingOtp ||
      fingerprintRecord.otpPurpose !== "login" ||
      fingerprintRecord.pendingOtpEmail !== normalizedEmail ||
      (browserFingerprint &&
        fingerprintRecord.pendingOtpFingerprint !== browserFingerprint)
    ) {
      return res.status(401).json({
        success: false,
        message: "OTP session expired. Please log in again.",
      });
    }

    const otpMatches = String(fingerprintRecord.pendingOtp) === String(otp);
    const otpExpired =
      !fingerprintRecord.otpExpiresAt ||
      new Date(fingerprintRecord.otpExpiresAt).getTime() < Date.now();

    if (!otpMatches || otpExpired) {
      if (otpExpired) {
        await DeviceFingerprint.updateOne(
          { deviceId },
          { $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 } },
        );
      } else {
        const attempts = (fingerprintRecord.otpAttempts || 0) + 1;
        if (attempts >= MAX_OTP_ATTEMPTS) {
          await DeviceFingerprint.updateOne(
            { deviceId },
            {
              $set: { otpAttempts: attempts },
              $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 },
            },
          );
          return res.status(401).json({
            success: false,
            code: "OTP_ATTEMPTS_EXCEEDED",
            message: "Too many incorrect attempts. Please request a new code.",
          });
        }
        await DeviceFingerprint.updateOne(
          { deviceId },
          { $set: { otpAttempts: attempts } },
        );
      }
      return res.status(401).json({
        success: false,
        message: "Invalid or expired OTP.",
      });
    }

    const verifiedDeviceCheck = await registerOrVerifyDevice({
      req,
      userId: user._id,
      allowAccountSwitch: true,
    });
    if (!verifiedDeviceCheck.ok) {
      return res.status(verifiedDeviceCheck.status).json({
        success: false,
        code: verifiedDeviceCheck.code,
        message: verifiedDeviceCheck.message,
      });
    }
    if (!verifiedDeviceCheck.legacy && verifiedDeviceCheck.deviceId) {
      deviceId = verifiedDeviceCheck.deviceId;
    }

    const hardwareBinding = await bindClientHardwareUuid({
      clientHardwareUuid: req.body.clientHardwareUuid,
      userId: user._id,
      allowAccountSwitch: true,
    });
    if (!hardwareBinding.ok) {
      return res.status(hardwareBinding.status).json({
        success: false,
        code: hardwareBinding.code,
        message: hardwareBinding.message,
      });
    }

    // Clear OTP
    await DeviceFingerprint.updateOne(
      { deviceId },
      {
        $unset: {
          pendingOtp: 1,
          otpExpiresAt: 1,
          otpPurpose: 1,
          pendingOtpEmail: 1,
          pendingOtpFingerprint: 1,
        },
      },
    );

    // Final device binding after successful OTP
    const deviceChanged = Boolean(user.deviceId && user.deviceId !== deviceId);

    if (user.deviceId !== deviceId) {
      user.deviceId = deviceId;
      await user.save();
    }
    await detachPreviousDeviceOwner(deviceId, user._id);

    if (deviceChanged) {
      await RefreshToken.updateMany(
        { userId: user._id, kind: "user", revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      await applyTrustRule(
        user._id,
        "DEVICE_CHANGE",
        "Verified login from a changed device",
        {
          deviceId,
          ipAddress: ip,
          eventKey: `device-change:${user._id}:${deviceId}`,
        },
      );
    }

    if (browserFingerprint) {
      const previousBrowserBinding = await claimWebsiteDeviceBinding({
        fingerprint: browserFingerprint,
        deviceId,
        userId: user._id,
        ip,
        userAgent: ua,
      });
      if (
        previousBrowserBinding?.userId &&
        String(previousBrowserBinding.userId) !== String(user._id)
      ) {
        await detachPreviousDeviceOwner(
          previousBrowserBinding.deviceId,
          user._id,
        );
      }
    } else {
      await DeviceFingerprint.deleteOne({
        userId: user._id,
        deviceId: { $ne: deviceId },
      });
      await DeviceFingerprint.updateOne(
        { deviceId },
        {
          $set: {
            userId: user._id,
            lastIp: ip,
            userAgent: ua,
            lastSeen: new Date(),
          },
          $addToSet: { associatedUsers: user._id },
        },
      );
    }

    // Risk analysis
    const { riskPoints, reasons } = await analyzeBehavior(user._id);
    if (riskPoints > 0) {
      await applyRiskToUser(user._id, riskPoints, reasons);
    }

    await logFraudEvent({
      userId: user._id,
      eventType: "LOGIN_SUCCESS",
      severity: "low",
      ip,
      deviceId,
      userAgent: ua,
      isVPN: false,
      isProxy: false,
      riskScoreImpact: 0,
    });

    await logAuditEvent({
      userId: user._id,
      eventType: "USER_LOGIN",
      ip,
      deviceId,
      userAgent: ua,
      metadata: { email: user.email },
    });

    await sendMailSafely(getLoginMailOptions(user.email, user.name));

    const token = signAccessToken({
      userId: user._id,
      role: user.role,
      deviceId,
    });
    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const refreshToken = await createAuthSession(user._id, "user");
    setRefreshCookie(res, refreshToken, "user");

    const now = new Date();
    user.emailVerified = true;
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          emailVerified: true,
          lastLoginAt: now,
          lastActivityAt: now,
        },
      },
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || null,
        phoneVerified: Boolean(user.phoneVerified),
        emailVerified: true,
        needsPhoneBinding: !user.phone,
        role: user.role,
        token: token,
        trustScore: user.trustScore,
        avatar: user.avatar || null,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      retryAfterSeconds: error.retryAfterSeconds,
      message:
        error.statusCode === 429 || error.statusCode === 503
          ? error.message
          : "Internal server error",
    });
  }
};

exports.googleLogin = async (req, res) => {
  try {
    const intent = req.body?.intent === "signup" ? "signup" : "login";
    if (req.body?.termsAccepted !== true) {
      return res.status(400).json({
        success: false,
        code: "TERMS_ACCEPTANCE_REQUIRED",
        message: "Accept the Terms of Service and Privacy Policy to continue.",
      });
    }
    if (req.body?.ageConfirmed !== true) {
      return res.status(400).json({
        success: false,
        code: "AGE_CONFIRMATION_REQUIRED",
        message: "You must confirm that you are at least 18 years old.",
      });
    }
    const credential =
      typeof req.body?.credential === "string" ? req.body.credential : "";
    const clientIds = Array.from(
      new Set(
        [
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_WEB_CLIENT_ID,
          process.env.GOOGLE_ANDROID_CLIENT_ID,
          process.env.GOOGLE_IOS_CLIENT_ID,
        ]
          .map((clientId) => String(clientId || "").trim())
          .filter(Boolean),
      ),
    );
    if (!credential) {
      return res.status(400).json({
        success: false,
        message: "Google credential is required.",
      });
    }
    if (clientIds.length === 0) {
      console.error("Google sign-in is unavailable: no OAuth client IDs are configured.");
      return res.status(503).json({
        success: false,
        message: "Google sign-in is temporarily unavailable.",
      });
    }

    let ticket;
    try {
      ticket = await new OAuth2Client(clientIds[0]).verifyIdToken({
        idToken: credential,
        audience: clientIds,
      });
    } catch {
      return res.status(401).json({
        success: false,
        message: "Google credential is invalid or expired.",
      });
    }
    const payload = ticket.getPayload();
    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      return res.status(401).json({
        success: false,
        message: "Google account email must be verified.",
      });
    }

    const email = payload.email.trim().toLowerCase();
    const ip = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "unknown";
    let deviceId = resolveDeviceId(req, res);

    let user = await User.findOne({ googleId: payload.sub });
    if (user && user.email !== email) {
      return res.status(409).json({
        success: false,
        message: "This Google account is linked to a different email.",
      });
    }
    if (!user) {
      user = await User.findOne({ email });
      if (user?.googleId && user.googleId !== payload.sub) {
        return res.status(409).json({
          success: false,
          message: "This email is linked to a different Google account.",
        });
      }
    }

    if (user?.status && user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "This account is not available.",
      });
    }

    const browserBinding = await checkWebsiteDeviceBinding({
      req,
      deviceId,
      userId: user?._id || null,
      action: user ? "login" : "register",
    });
    if (!browserBinding.ok) {
      return res.status(browserBinding.status).json({
        success: false,
        code: browserBinding.code,
        message: browserBinding.message,
      });
    }

    let signupCheck = null;
    if (!user) {
      const deviceRegistrationCheck =
        await checkDeviceRegistrationAvailability(req);
      if (!deviceRegistrationCheck.ok) {
        return res.status(deviceRegistrationCheck.status).json({
          success: false,
          code: deviceRegistrationCheck.code,
          message: deviceRegistrationCheck.message,
        });
      }

      signupCheck = await evaluateSignupRequest(req);
      if (!signupCheck.ok) {
        return res.status(signupCheck.status).json({
          success: false,
          code: signupCheck.code,
          message: signupCheck.message,
        });
      }
    }

    const hardwareBindingCheck = await checkClientHardwareBinding({
      clientHardwareUuid: req.body.clientHardwareUuid,
      userId: user?._id || null,
      allowAccountSwitch: Boolean(user),
    });
    if (!hardwareBindingCheck.ok) {
      return res.status(hardwareBindingCheck.status).json({
        success: false,
        code: hardwareBindingCheck.code,
        message: hardwareBindingCheck.message,
      });
    }

    const deviceCheck = await registerOrVerifyDevice({
      req,
      userId: user?._id || null,
      allowAccountSwitch: Boolean(user),
      deferAccountBinding: Boolean(user),
    });
    if (!deviceCheck.ok) {
      return res.status(deviceCheck.status).json({
        success: false,
        code: deviceCheck.code,
        message: deviceCheck.message,
      });
    }
    if (!deviceCheck.legacy && deviceCheck.deviceId) {
      deviceId = deviceCheck.deviceId;
    }

    const vpnInfo = signupCheck?.vpnInfo || (await detectVPN(ip));
    if (vpnInfo.isVPN || vpnInfo.isProxy) {
      await logFraudEvent({
        userId: user?._id || null,
        eventType: vpnInfo.isVPN ? "VPN_DETECTED" : "PROXY_DETECTED",
        severity: "high",
        ip,
        deviceId,
        userAgent,
        isVPN: vpnInfo.isVPN,
        isProxy: vpnInfo.isProxy,
        riskScoreImpact: 25,
        metadata: {
          country: vpnInfo.country,
          action: user ? "blocked_login" : "blocked_register",
        },
      });
      return res.status(403).json({
        success: false,
        code: "VPN_OR_PROXY_DETECTED",
        message:
          "Sign-in is not allowed over VPN or proxy. Please disable it and try again.",
      });
    }

    let isNewAccount = !user;
    if (!user) {
      const generatedPassword = crypto.randomBytes(32).toString("hex");
      try {
        user = await User.create({
          name:
            typeof payload.name === "string" && payload.name.trim()
              ? payload.name.trim()
              : email.split("@")[0],
          email,
          password: await bcrypt.hash(generatedPassword, 10),
          googleId: payload.sub,
          emailVerified: true,
          deviceId,
          deviceVerified: true,
          ipAddress: ip,
          signupIpHash: signupCheck.ipHash,
          platform: "website",
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        user = await User.findOne({
          $or: [{ googleId: payload.sub }, { email }],
        });
        if (!user || (user.googleId && user.googleId !== payload.sub)) {
          return res.status(409).json({
            success: false,
            message: "This email is already linked to another account.",
          });
        }
        isNewAccount = false;
      }
    }

    if (user.status && user.status !== "active") {
      if (isNewAccount) await User.deleteOne({ _id: user._id });
      return res.status(403).json({
        success: false,
        message: "This account is not available.",
      });
    }

    const boundDevice = await registerOrVerifyDevice({
      req,
      userId: user._id,
      allowAccountSwitch: !isNewAccount,
    });
    if (!boundDevice.ok) {
      if (isNewAccount) await User.deleteOne({ _id: user._id });
      return res.status(boundDevice.status).json({
        success: false,
        code: boundDevice.code,
        message: boundDevice.message,
      });
    }
    if (!boundDevice.legacy && boundDevice.deviceId) {
      deviceId = boundDevice.deviceId;
    }

    const hardwareBinding = await bindClientHardwareUuid({
      clientHardwareUuid: req.body.clientHardwareUuid,
      userId: user._id,
      allowAccountSwitch: !isNewAccount,
    });
    if (!hardwareBinding.ok) {
      if (isNewAccount) {
        await User.deleteOne({ _id: user._id });
        await Device.updateOne(
          { device_id: deviceId, linked_user_id: user._id },
          { $set: { linked_user_id: null } },
        );
      }
      return res.status(hardwareBinding.status).json({
        success: false,
        code: hardwareBinding.code,
        message: hardwareBinding.message,
      });
    }

    const deviceChanged = Boolean(user.deviceId && user.deviceId !== deviceId);
    if (deviceChanged) {
      await RefreshToken.updateMany(
        { userId: user._id, kind: "user", revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      await applyTrustRule(
        user._id,
        "DEVICE_CHANGE",
        "Verified Google sign-in from a changed device",
        {
          deviceId,
          ipAddress: ip,
          eventKey: `device-change:${user._id}:${deviceId}`,
        },
      );
    }

    user.googleId = payload.sub;
    user.emailVerified = true;
    user.deviceId = deviceId;
    user.lastLoginAt = new Date();
    user.lastActivityAt = new Date();
    await user.save();
    await detachPreviousDeviceOwner(deviceId, user._id);

    if (browserBinding.fingerprint) {
      const previousBrowserBinding = await claimWebsiteDeviceBinding({
        fingerprint: browserBinding.fingerprint,
        deviceId,
        userId: user._id,
        ip,
        userAgent,
      });
      if (
        previousBrowserBinding?.userId &&
        String(previousBrowserBinding.userId) !== String(user._id)
      ) {
        await detachPreviousDeviceOwner(
          previousBrowserBinding.deviceId,
          user._id,
        );
      }
    } else {
      await DeviceFingerprint.findOneAndUpdate(
        { deviceId },
        {
          $set: {
            userId: user._id,
            lastIp: ip,
            userAgent,
            lastSeen: new Date(),
          },
          $addToSet: { associatedUsers: user._id },
        },
        { upsert: true },
      );
    }
    await logAuditEvent({
      userId: user._id,
      eventType: isNewAccount ? "REGISTER" : "USER_LOGIN",
      ip,
      deviceId,
      userAgent,
      metadata: { email: user.email, method: "google" },
    });

    const token = signAccessToken({
      userId: user._id,
      role: user.role,
      deviceId,
    });
    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    const refreshToken = await createAuthSession(user._id, "user");
    setRefreshCookie(res, refreshToken, "user");

    if (isNewAccount) {
      await sendMailSafely(getRegisterMailOptions(user.email, user.name));
    } else {
      await sendMailSafely(getLoginMailOptions(user.email, user.name));
    }

    return res.status(isNewAccount ? 201 : 200).json({
      success: true,
      message: isNewAccount ? "Google account registered" : "Login successful",
      token,
      needsPhoneBinding: !user.phone,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || null,
        phoneVerified: Boolean(user.phoneVerified),
        emailVerified: true,
        role: user.role,
        avatar: user.avatar || null,
      },
    });
  } catch (error) {
    console.error("Google sign-in error:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        process.env.NODE_ENV === "development"
          ? error.message
          : "Google sign-in failed. Please try again.",
    });
  }
};

/* ===================== CLAIM DEVICE =====================
  After password re-verification, transfer this browser/device to the
  requested account. Any account previously using either this device or the
  requested account's old device is signed out. No tokens are issued here. */
exports.claimDevice = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const deviceId = resolveDeviceId(req, res);

    const currentDevice = await Device.findOne({ device_id: deviceId }).lean();
    const deviceOwner = await User.findOne({
      deviceId,
      _id: { $ne: user._id },
    })
      .select("_id deviceId")
      .lean();
    const previousDeviceOwnerId =
      currentDevice?.linked_user_id || deviceOwner?._id;
    const previousAccountIds = new Set();
    if (
      previousDeviceOwnerId &&
      String(previousDeviceOwnerId) !== String(user._id)
    ) {
      previousAccountIds.add(String(previousDeviceOwnerId));
    }

    // Release the requested account's old device so it can be used by another
    // account, and make old access tokens fail the deviceId middleware check.
    if (user.deviceId && user.deviceId !== deviceId) {
      await Device.updateOne(
        { device_id: user.deviceId, linked_user_id: user._id },
        { $set: { linked_user_id: null } },
      );
      await DeviceFingerprint.updateOne(
        { deviceId: user.deviceId, userId: user._id },
        {
          $unset: {
            userId: 1,
            pendingOtp: 1,
            otpExpiresAt: 1,
            otpPurpose: 1,
          },
        },
      );
    }

    // Release and sign out the account which previously owned this device.
    if (previousDeviceOwnerId) {
      const previousOwner = await User.findById(previousDeviceOwnerId).select(
        "deviceId",
      );
      if (previousOwner?.deviceId === deviceId) {
        previousOwner.deviceId = null;
        await previousOwner.save();
      }
    }

    const sessionsToRevoke = [user._id, ...previousAccountIds];
    await RefreshToken.updateMany(
      { userId: { $in: sessionsToRevoke }, kind: "user", revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    // DeviceFingerprint.userId is unique, so detach the target account's old
    // fingerprint before assigning this device's fingerprint to the target.
    await DeviceFingerprint.updateOne(
      { userId: user._id, deviceId: { $ne: deviceId } },
      {
        $unset: {
          userId: 1,
          pendingOtp: 1,
          otpExpiresAt: 1,
          otpPurpose: 1,
        },
      },
    );
    await DeviceFingerprint.findOneAndUpdate(
      { deviceId },
      {
        $set: {
          userId: user._id,
          lastIp: getClientIp(req),
          userAgent: req.headers["user-agent"] || "unknown",
          lastSeen: new Date(),
        },
        $addToSet: { associatedUsers: user._id },
        $unset: {
          pendingOtp: 1,
          otpExpiresAt: 1,
          otpPurpose: 1,
          pendingOtpEmail: 1,
          pendingOtpFingerprint: 1,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    await Device.findOneAndUpdate(
      { device_id: deviceId },
      {
        $set: { linked_user_id: user._id, last_login: new Date() },
        $setOnInsert: { device_id: deviceId },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    // Clear any auth cookies on this response (same as logout).
    clearRefreshCookie(res, "user");
    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    // Release the old binding and make this device the account's active device.
    await applyTrustRule(
      user._id,
      "DEVICE_CHANGE",
      "Account device was changed through device claim",
      {
        deviceId,
        ipAddress: getClientIp(req),
        eventKey: `device-claim:${user._id}:${deviceId}`,
      },
    );
    user.deviceId = deviceId;
    await user.save();

    await logAuditEvent({
      userId: user._id,
      eventType: "DEVICE_CLAIM",
      ip: getClientIp(req),
      deviceId,
      userAgent: req.headers["user-agent"] || "unknown",
      metadata: {
        email: user.email,
        displacedAccountIds: [...previousAccountIds],
      },
    });

    return res.status(200).json({
      success: true,
      message:
        "This device is now linked to your account. Sign-in will continue.",
    });
  } catch (error) {
    console.error("Γ¥î Claim device error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

exports.getMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const populatedUser = user.toObject();
    populatedUser.email = user.emailVerified ? user.email : null;
    populatedUser.emailVerified = user.emailVerified === true;
    populatedUser.totalVideos = populatedUser.videos?.length || 0;
    populatedUser.totalViews = Number(populatedUser.totalViews || 0);
    populatedUser.totalEarnings = Number(populatedUser.totalEarnings || 0);
    populatedUser.avgRPM = Number(populatedUser.avgRPM || 0);
    populatedUser.subscribers = Number(populatedUser.subscribers || 0);

    const tzOffset = Math.min(
      840,
      Math.max(-840, Number(req.query.tzOffsetMinutes) || 0),
    );
    const localNow = new Date(Date.now() - tzOffset * 60000);
    const localDayStart = new Date(localNow);
    localDayStart.setUTCHours(0, 0, 0, 0);
    const dayStartUtc = new Date(localDayStart.getTime() + tzOffset * 60000);

    const [todayResult] = await WatchSession.aggregate([
      { $match: { userId: user._id, startedAt: { $gte: dayStartUtc } } },
      { $group: { _id: null, seconds: { $sum: "$watchedSeconds" } } },
    ]);
    const [totalResult] = await WatchSession.aggregate([
      { $match: { userId: user._id } },
      { $group: { _id: null, seconds: { $sum: "$watchedSeconds" } } },
    ]);

    populatedUser.watchTimeTodaySeconds = todayResult?.seconds || 0;
    populatedUser.watchTimeTotalSeconds = totalResult?.seconds || 0;

    res.status(200).json({
      success: true,
      user: populatedUser,
    });
  } catch (error) {
    console.error("getMyProfile Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

const normalizePhone = (phone) =>
  typeof phone === "string" ? phone.trim().replace(/[\s()-]/g, "") : "";

const isValidPhone = (phone) => /^\+?[1-9]\d{7,14}$/.test(phone);

exports.mapRegistrationPhone = async (req, res) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!/^\+91[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid 10-digit Indian mobile number.",
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }
    if (!user.emailVerified) {
      return res.status(403).json({
        success: false,
        message: "Verify your email address before adding a mobile number.",
      });
    }
    if (user.phone && user.phone !== phone) {
      return res.status(409).json({
        success: false,
        message: "A mobile number is already linked to this account.",
      });
    }

    const phoneInUse = await User.findOne({
      phone,
      _id: { $ne: user._id },
    })
      .select("_id")
      .lean();
    if (phoneInUse) {
      return res.status(409).json({
        success: false,
        code: "PHONE_ALREADY_REGISTERED",
        message: "This mobile number is already linked to another account.",
      });
    }

    user.phone = phone;
    user.phoneVerified = false;
    await user.save();

    return res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        id: user._id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified === true,
        phone: user.phone,
        phoneVerified: false,
        role: user.role,
        avatar: user.avatar || null,
      },
    });
  } catch (error) {
    console.error("Registration phone mapping failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not save your mobile number. Please try again.",
    });
  }
};

exports.requestPhoneVerification = async (req, res) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!isValidPhone(phone)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid phone number with country code",
      });
    }

    const user = await User.findById(req.user.id).select("name email phone");
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const deviceId = resolveDeviceId(req, res);
    const otp = await issueOtpToDevice({
      deviceId,
      user,
      userId: user._id,
      purpose: "phone",
    });

    return res.status(200).json({
      success: true,
      message: "Verification code sent. Check your account email.",
      otpCode: process.env.NODE_ENV !== "production" ? otp : undefined,
    });
  } catch (error) {
    console.error("Phone verification request error:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      retryAfterSeconds: error.retryAfterSeconds,
      message: error.statusCode === 429 || error.statusCode === 503
        ? error.message
        : "Could not send verification code",
    });
  }
};

exports.verifyPhone = async (req, res) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    const otp = String(req.body?.otp || "").trim();
    if (!isValidPhone(phone) || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: "Phone number and six-digit verification code are required",
      });
    }

    const deviceId = resolveDeviceId(req, res);
    const fingerprintRecord = await DeviceFingerprint.findOne({
      deviceId,
      userId: req.user.id,
      otpPurpose: "phone",
    });
    const otpExpired =
      !fingerprintRecord?.otpExpiresAt ||
      new Date(fingerprintRecord.otpExpiresAt).getTime() < Date.now();

    if (
      !fingerprintRecord ||
      otpExpired ||
      String(fingerprintRecord.pendingOtp) !== otp
    ) {
      if (fingerprintRecord && !otpExpired) {
        const attempts = (fingerprintRecord.otpAttempts || 0) + 1;
        await DeviceFingerprint.updateOne(
          { _id: fingerprintRecord._id },
          attempts >= MAX_OTP_ATTEMPTS
            ? {
                $set: { otpAttempts: attempts },
                $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 },
              }
            : { $set: { otpAttempts: attempts } },
        );
        if (attempts >= MAX_OTP_ATTEMPTS) {
          return res.status(401).json({
            success: false,
            code: "OTP_ATTEMPTS_EXCEEDED",
            message: "Too many incorrect attempts. Please request a new code.",
          });
        }
      }
      return res.status(401).json({
        success: false,
        message: "Invalid or expired verification code",
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { phone, phoneVerified: true } },
      { returnDocument: "after", runValidators: true },
    ).select("-password");

    await DeviceFingerprint.updateOne(
      { _id: fingerprintRecord._id },
      { $unset: { pendingOtp: 1, otpExpiresAt: 1, otpPurpose: 1 } },
    );

    return res.status(200).json({
      success: true,
      message: "Phone verified successfully",
      user,
    });
  } catch (error) {
    console.error("Phone verification error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not verify phone number",
    });
  }
};

exports.updatePassword = async (req, res) => {
  try {
    // Authorization identity comes from the JWT (authMiddleware), never from
    // req.params.id. The :id URL parameter is kept for frontend compatibility.
    if (req.params.id && String(req.params.id) !== String(req.user?.id)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { oldPassword, newPassword } = req.body || {};

    if (!oldPassword) {
      return res
        .status(400)
        .json({ success: false, message: "Old password is required" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters long",
      });
    }

    const user = await User.findById(userId).select("+password");

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const isMatch = await user.comparePassword(oldPassword);

    if (!isMatch) {
      return res
        .status(400)
        .json({ success: false, message: "Old password incorrect" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;

    await user.save();

    await logAuditEvent({
      userId,
      eventType: "PASSWORD_CHANGE",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || "unknown",
    });

    res.status(200).json({
      success: true,
      message: "Password updated",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.UserEdit = async (req, res) => {
  try {
    const userId = req.user.id;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid user ID format" });
    }

    const user = await User.findById(userId).select(
      "+avatar +avatarFileId +name +email +phone +phoneVerified",
    );
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const updateData = {};
    const oldAvatarFileId = user.avatarFileId;

    const profileFields = [
      "advertisingId",
      "deviceFingerprint",
      "country",
      "timezone",
      "simMcc",
    ];
    for (const field of profileFields) {
      if (req.body?.[field] !== undefined) {
        const value = String(req.body[field]).trim();
        if (value.length > 120) {
          return res.status(400).json({
            success: false,
            message: `${field} is too long`,
          });
        }
        updateData[field] = value || null;
      }
    }

    if (req.body?.phone !== undefined && String(req.body.phone).trim()) {
      const phone = normalizePhone(req.body.phone);
      if (!isValidPhone(phone)) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid phone number with country code",
        });
      }
      if (phone !== user.phone) {
        updateData.phone = phone;
        updateData.phoneVerified = false;
      }
    }

    updateData.ipAddress = getClientIp(req);

    // ====================== AVATAR ======================
    if (req.file) {
      const file = req.file;

      if (!file.mimetype?.startsWith("image/")) {
        return res
          .status(400)
          .json({ success: false, message: "Only image files are allowed" });
      }
      if (file.size > 5 * 1024 * 1024) {
        return res
          .status(400)
          .json({ success: false, message: "Image must be less than 5MB" });
      }

      const fileExt = path.extname(file.originalname || ".jpg").toLowerCase();
      const fileName = `avatar_${user._id}_${Date.now()}${fileExt}`;

      const uploadResponse = await imagekit.upload({
        file: file.buffer,
        fileName,
        folder: "/avatars",
        useUniqueFileName: true,
      });

      updateData.avatar = uploadResponse.url;
      updateData.avatarFileId = uploadResponse.fileId; // ΓåÉ Ye important hai
    }

    // ====================== NAME ======================
    if (req.body?.name !== undefined) {
      const trimmedName = String(req.body.name).trim();

      if (!trimmedName) {
        return res
          .status(400)
          .json({ success: false, message: "Name cannot be empty" });
      }
      if (trimmedName.length < 2 || trimmedName.length > 50) {
        return res.status(400).json({
          success: false,
          message: "Name must be 2-50 characters long",
        });
      }
      if (trimmedName !== user.name) {
        updateData.name = trimmedName;
      }
    }

    // ====================== EMAIL ======================
    if (req.body?.email !== undefined) {
      const newEmail = String(req.body.email).trim().toLowerCase();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid email format" });
      }

      if (newEmail !== user.email) {
        if (user.phoneVerified) {
          return res.status(403).json({
            success: false,
            code: "EMAIL_VERIFICATION_REQUIRED",
            message: "Verify the new email address before changing your profile email.",
          });
        }
        const emailExists = await User.findOne({ email: newEmail }).lean();
        if (emailExists) {
          return res
            .status(409)
            .json({ success: false, message: "Email already in use" });
        }
        updateData.email = newEmail;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(200).json({
        success: true,
        message: "No changes provided",
        user: user.toObject({ versionKey: false }),
      });
    }

    // Update user
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { returnDocument: "after", runValidators: true },
    )
      .select(
        "-password -__v -googleId -deviceId -createdAt -updatedAt -avatarFileId",
      )
      .lean();

    // ====================== DELETE OLD AVATAR (Non-blocking) ======================
    if (updateData.avatar && oldAvatarFileId) {
      (async () => {
        try {
          await imagekit.deleteFile(oldAvatarFileId);
          console.log(`Old avatar deleted: ${oldAvatarFileId}`);
        } catch (err) {
          console.warn(
            "[Non-critical] Failed to delete old avatar:",
            err.message,
          );
        }
      })();
    }

    await logAuditEvent({
      userId,
      eventType: "PROFILE_UPDATE",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || "unknown",
      metadata: { fields: Object.keys(updateData) },
    });

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("UserEdit error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update profile",
      ...(process.env.NODE_ENV === "development" && { debug: error.message }),
    });
  }
};

/* ===================== REFRESH (rotation + reuse detection) ===================== */
exports.refreshToken = async (req, res) => {
  try {
    const kind = "user";
    const presented = req.cookies && req.cookies[REFRESH_COOKIE];

    if (!presented) {
      return res
        .status(401)
        .json({ success: false, message: "Unauthorized - No refresh session" });
    }

    let payload;
    try {
      payload = verifyRefreshToken(presented);
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Invalid refresh session",
      });
    }

    if (!payload.sub) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Invalid refresh session",
      });
    }

    const tokenHash = hashToken(presented);
    const session = await RefreshToken.findOne({ tokenHash }).lean();

    if (!session || session.kind !== kind) {
      clearRefreshCookie(res, "user");
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Refresh session not found",
      });
    }

    // Rotated token being reused ΓåÆ treat as theft: revoke the whole family.
    if (session.replacedBy) {
      await RefreshToken.updateMany(
        { userId: session.userId, kind },
        { $set: { revokedAt: new Date() } },
      );
      clearRefreshCookie(res, "user");
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Refresh session reused",
      });
    }

    if (session.revokedAt) {
      clearRefreshCookie(res, "user");
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Refresh session revoked",
      });
    }

    if (new Date(session.expiresAt).getTime() < Date.now()) {
      await RefreshToken.deleteOne({ _id: session._id });
      clearRefreshCookie(res, "user");
      return res.status(401).json({
        success: false,
        message: "Unauthorized - Refresh session expired",
      });
    }

    const user = await User.findById(session.userId);
    if (!user) {
      await RefreshToken.deleteOne({ _id: session._id });
      clearRefreshCookie(res, "user");
      return res
        .status(401)
        .json({ success: false, message: "Unauthorized - User not found" });
    }

    // Rotate: revoke this session, create a child session.
    const newRefreshToken = await createAuthSession(user._id, "user");
    const child = await RefreshToken.findOne({
      tokenHash: hashToken(newRefreshToken),
    }).lean();
    await RefreshToken.updateOne(
      { _id: session._id },
      { $set: { replacedBy: child._id, revokedAt: new Date() } },
    );

    const token = signAccessToken({
      userId: user._id,
      role: user.role,
      deviceId: user.deviceId,
    });
    setRefreshCookie(res, newRefreshToken, "user");

    return res.status(200).json({
      success: true,
      message: "Token refreshed",
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar || null,
      },
    });
  } catch (error) {
    console.error("Refresh error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* ===================== LOGOUT (real server-side revocation) ===================== */
exports.logout = async (req, res) => {
  try {
    const presented = req.cookies && req.cookies[REFRESH_COOKIE];
    if (presented) {
      await RefreshToken.updateOne(
        { tokenHash: hashToken(presented), kind: "user", revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }

    await logAuditEvent({
      userId: req.user?.id || null,
      eventType: "USER_LOGOUT",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || "unknown",
    });

    clearRefreshCookie(res, "user");
    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    return res
      .status(200)
      .json({ success: true, message: "Logged out successfully" });
  } catch (error) {
    console.error("Logout error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* ===================== LOGOUT ALL (revoke every user session) ===================== */
// Revokes ALL active refresh-token sessions for the authenticated user.
// The backend cannot delete cookies from other browsers/devices: their refresh
// sessions die server-side and their next refresh returns 401, at which point
// the frontend clears local auth state. Existing stateless access JWTs expire
// naturally (short-lived); no JWT blacklist is introduced.
exports.logoutAll = async (req, res) => {
  try {
    const userId = req.user && req.user.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    await RefreshToken.updateMany(
      { userId, kind: "user", revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    await logAuditEvent({
      userId,
      eventType: "USER_LOGOUT_ALL",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || "unknown",
    });

    clearRefreshCookie(res, "user");
    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    return res.status(200).json({
      success: true,
      message: "Signed out from all browsers and devices",
    });
  } catch (error) {
    console.error("Logout all error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* ===================== FORGOT PASSWORD ===================== */
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
      !normalizedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    const user = await User.findOne({ email: normalizedEmail });

    if (user) {
      const now = new Date();
      if (
        user.resetOtpSentAt &&
        new Date(user.resetOtpSentAt).getTime() >
          now.getTime() - OTP_COOLDOWN_MS
      ) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(
            (new Date(user.resetOtpSentAt).getTime() +
              OTP_COOLDOWN_MS -
              now.getTime()) /
              1000,
          ),
        );
        return res.status(429).json({
          success: false,
          code: "OTP_COOLDOWN",
          retryAfterSeconds,
          message: `Please wait ${retryAfterSeconds} seconds before requesting another code`,
        });
      }

      const inWindow =
        user.resetOtpSendWindowStartedAt &&
        new Date(user.resetOtpSendWindowStartedAt).getTime() >
          now.getTime() - OTP_WINDOW_MS;
      const sendsInWindow = inWindow ? user.resetOtpSendsInWindow || 0 : 0;
      if (sendsInWindow >= MAX_OTP_SENDS) {
        return res.status(429).json({
          success: false,
          code: "OTP_RESEND_LIMIT",
          message: "OTP resend limit reached. Try again later.",
        });
      }

      const otp = crypto.randomInt(100000, 1000000).toString();
      const otpHash = await bcrypt.hash(otp, 10);
      const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            resetOtpHash: otpHash,
            resetOtpExpires: expiresAt,
            resetOtpAttempts: 0,
            resetOtpSentAt: now,
            resetOtpSendWindowStartedAt: inWindow
              ? user.resetOtpSendWindowStartedAt
              : now,
            resetOtpSendsInWindow: sendsInWindow + 1,
          },
        },
      );

      await logAuditEvent({
        userId: user._id,
        eventType: "PASSWORD_RESET_REQUEST",
        ip: getClientIp(req),
        userAgent: req.headers["user-agent"] || "unknown",
        metadata: { email: normalizedEmail },
      });

      const mailResult = await sendMailSafely(
        getPasswordResetMailOptions(user.email, user.name, otp),
      );
      if (!mailResult.sent) {
        console.error("[password-reset] SMTP delivery failed", {
          reason: mailResult.reason,
        });
        await User.updateOne(
          { _id: user._id },
          {
            $unset: {
              resetOtpHash: 1,
              resetOtpExpires: 1,
              resetOtpAttempts: 1,
            },
          },
        );
        return res.status(503).json({
          success: false,
          code: mailResult.code || "OTP_EMAIL_SEND_FAILED",
          message:
            mailResult.code === EMAIL_PROVIDER_LIMIT_CODE
              ? mailResult.message
              : "Verification email could not be sent. Please try again later.",
        });
      }
      console.info("[password-reset] SMTP accepted reset email", {
        messageId: mailResult.messageId,
        acceptedCount: mailResult.acceptedCount,
      });
    }

    // Generic response: never reveal whether the email exists.
    return res.status(200).json({
      success: true,
      message:
        "If an account exists with this email, a verification code has been sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error.message);
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      message: error.statusCode === 503
        ? error.message
        : "Server error",
    });
  }
};

/* ===================== VERIFY RESET OTP ===================== */
exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body || {};
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
      !normalizedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 6-digit verification code.",
      });
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+resetOtpHash",
    );

    if (!user || !user.resetOtpHash) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid or expired verification code. Please request a new one.",
      });
    }

    if (
      !user.resetOtpExpires ||
      new Date(user.resetOtpExpires).getTime() < Date.now()
    ) {
      await User.updateOne(
        { _id: user._id },
        {
          $unset: { resetOtpHash: 1, resetOtpExpires: 1, resetOtpAttempts: 1 },
        },
      );
      return res.status(400).json({
        success: false,
        message:
          "This verification code has expired. Please request a new one.",
      });
    }

    if (user.resetOtpAttempts >= 5) {
      await User.updateOne(
        { _id: user._id },
        {
          $unset: { resetOtpHash: 1, resetOtpExpires: 1, resetOtpAttempts: 1 },
        },
      );
      return res.status(400).json({
        success: false,
        message: "Too many incorrect attempts. Please request a new code.",
      });
    }

    const otpValid = await bcrypt.compare(otp, user.resetOtpHash);

    if (!otpValid) {
      const newAttempts = (user.resetOtpAttempts || 0) + 1;
      if (newAttempts >= 5) {
        await User.updateOne(
          { _id: user._id },
          {
            $unset: {
              resetOtpHash: 1,
              resetOtpExpires: 1,
              resetOtpAttempts: 1,
            },
          },
        );
        return res.status(400).json({
          success: false,
          message: "Too many incorrect attempts. Please request a new code.",
        });
      }
      await User.updateOne(
        { _id: user._id },
        { $set: { resetOtpAttempts: newAttempts } },
      );
      return res.status(400).json({
        success: false,
        message: "The verification code is incorrect.",
      });
    }

    // OTP verified — generate a short-lived, single-use reset token.
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHashVal = hashToken(resetToken);
    const resetTokenExpiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetTokenHash: resetTokenHashVal,
          resetTokenExpires: resetTokenExpiresAt,
        },
        $unset: { resetOtpHash: 1, resetOtpExpires: 1, resetOtpAttempts: 1 },
      },
    );

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify reset OTP error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* ===================== RESET PASSWORD ===================== */
exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};

    if (typeof token !== "string" || !token) {
      return res
        .status(400)
        .json({ success: false, message: "Reset token is required" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
    }

    const tokenHash = hashToken(token);
    const user = await User.findOne({ resetTokenHash: tokenHash }).select(
      "+resetTokenHash",
    );

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Your password reset session has expired. Please start again.",
      });
    }

    if (
      !user.resetTokenExpires ||
      new Date(user.resetTokenExpires).getTime() < Date.now()
    ) {
      // Expired token: clear it so it cannot be reused.
      await User.updateOne(
        { _id: user._id },
        {
          $unset: {
            resetTokenHash: 1,
            resetTokenExpires: 1,
            resetOtpHash: 1,
            resetOtpExpires: 1,
            resetOtpAttempts: 1,
          },
        },
      );
      return res.status(400).json({
        success: false,
        message: "Your password reset session has expired. Please start again.",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await User.updateOne(
      { _id: user._id },
      {
        $set: { password: hashedPassword },
        $unset: {
          resetTokenHash: 1,
          resetTokenExpires: 1,
          resetOtpHash: 1,
          resetOtpExpires: 1,
          resetOtpAttempts: 1,
        },
      },
    );

    // Revoke all existing refresh sessions for this user after a reset.
    await RefreshToken.updateMany(
      { userId: user._id, kind: "user", revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    await logAuditEvent({
      userId: user._id,
      eventType: "PASSWORD_RESET_COMPLETE",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || "unknown",
    });

    clearRefreshCookie(res, "user");

    await sendMailSafely(
      getPasswordChangeConfirmationMailOptions(user.email, user.name),
    );

    return res
      .status(200)
      .json({ success: true, message: "Password has been reset successfully" });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};
