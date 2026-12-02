jest.mock("google-auth-library", () => ({
  GoogleAuth: jest.fn(),
}));

jest.mock("../models/PlayIntegrityToken", () => ({
  collection: { createIndex: jest.fn().mockResolvedValue("index") },
  create: jest.fn().mockResolvedValue({}),
}));

jest.mock("../models/Device", () => ({}));
jest.mock("../models/usermodel", () => ({ updateOne: jest.fn() }));
jest.mock("../services/vpn.service/fraud.service", () => ({
  logFraudEvent: jest.fn(),
}));

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { GoogleAuth } = require("google-auth-library");
const PlayIntegrityToken = require("../models/PlayIntegrityToken");
const {
  requireAndroidSignupIntegrity,
} = require("../services/deviceSecurityService");

const requestDetails = {
  requestPackageName: "com.vidbuxapp.myapp",
  nonce: "0123456789abcdef",
  timestampMillis: String(Date.now()),
};

const validPayload = {
  requestDetails,
  appIntegrity: { appRecognitionVerdict: "PLAY_RECOGNIZED" },
  deviceIntegrity: {
    deviceRecognitionVerdict: ["MEETS_DEVICE_INTEGRITY"],
  },
};

const req = (body = {}) => ({
  body: {
    integrityNonce: requestDetails.nonce,
    playIntegrityToken: "signed-integrity-token",
    ...body,
  },
});

describe("Android signup Play Integrity enforcement", () => {
  let decodedPayload;
  let requestToken;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.ALLOW_INTEGRITY_BYPASS;
    delete process.env.APP_ENV;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    process.env.ANDROID_PACKAGE_NAME = "com.vidbuxapp.myapp";
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = JSON.stringify({
      type: "service_account",
      client_email: "integrity-test@example.iam.gserviceaccount.com",
      private_key: "test-private-key",
    });
    decodedPayload = validPayload;
    requestToken = jest.fn().mockImplementation(async () => ({
      data: { tokenPayloadExternal: decodedPayload },
    }));
    GoogleAuth.mockImplementation(() => ({
      getClient: jest.fn().mockResolvedValue({ request: requestToken }),
    }));
    PlayIntegrityToken.create.mockResolvedValue({});
  });

  afterAll(() => {
    delete process.env.ANDROID_PACKAGE_NAME;
    delete process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.ALLOW_INTEGRITY_BYPASS;
    delete process.env.APP_ENV;
  });

  test("requires a signed token and nonce", async () => {
    await expect(
      requireAndroidSignupIntegrity(req({ playIntegrityToken: "" })),
    ).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: "PLAY_INTEGRITY_REQUIRED",
    });
  });

  test.each([
    ["package", { requestPackageName: "com.other.app" }],
    ["nonce", { nonce: "different-nonce-1234" }],
    ["age", { timestampMillis: String(Date.now() - 3 * 60 * 1000) }],
  ])("rejects a token with an invalid %s", async (_label, requestChange) => {
    decodedPayload = {
      ...validPayload,
      requestDetails: { ...requestDetails, ...requestChange },
    };

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: "PLAY_INTEGRITY_REJECTED",
    });
    expect(PlayIntegrityToken.create).not.toHaveBeenCalled();
  });

  test("rejects devices without a recognized integrity verdict", async () => {
    decodedPayload = {
      ...validPayload,
      deviceIntegrity: { deviceRecognitionVerdict: [] },
    };

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 403,
      code: "PLAY_INTEGRITY_REJECTED",
    });
    expect(PlayIntegrityToken.create).not.toHaveBeenCalled();
  });

  test("accepts a fresh recognized app/device token and records it", async () => {
    await expect(requireAndroidSignupIntegrity(req())).resolves.toEqual({
      ok: true,
    });
    expect(PlayIntegrityToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    );
  });

  test("loads service-account JSON from GOOGLE_APPLICATION_CREDENTIALS", async () => {
    const credentialsDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "play-integrity-"),
    );
    const credentialsFile = path.join(credentialsDirectory, "credentials.json");
    const credentials = {
      type: "service_account",
      client_email: "integrity-test@example.iam.gserviceaccount.com",
      private_key: "test-private-key",
    };
    fs.writeFileSync(credentialsFile, JSON.stringify(credentials));
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "invalid-stale-value";
    process.env.GOOGLE_APPLICATION_CREDENTIALS = credentialsFile;

    try {
      await expect(requireAndroidSignupIntegrity(req())).resolves.toEqual({
        ok: true,
      });
      expect(GoogleAuth).toHaveBeenCalledWith({
        credentials,
        scopes: ["https://www.googleapis.com/auth/playintegrity"],
      });
    } finally {
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
      fs.rmSync(credentialsDirectory, { recursive: true, force: true });
    }
  });

  test("accepts the development token by default outside production", async () => {
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "not-json";

    await expect(
      requireAndroidSignupIntegrity(
        req({ playIntegrityToken: "DEV_BYPASS_TOKEN" }),
      ),
    ).resolves.toEqual({ ok: true });

    expect(GoogleAuth).not.toHaveBeenCalled();
    expect(PlayIntegrityToken.create).not.toHaveBeenCalled();
  });

  test("can explicitly disable the development bypass", async () => {
    process.env.ALLOW_INTEGRITY_BYPASS = "false";
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "";

    await expect(
      requireAndroidSignupIntegrity(
        req({ playIntegrityToken: "DEV_BYPASS_TOKEN" }),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
    });

    expect(GoogleAuth).not.toHaveBeenCalled();
  });

  test("does not bypass other tokens even when bypass is enabled", async () => {
    process.env.ALLOW_INTEGRITY_BYPASS = "true";
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "";

    await expect(
      requireAndroidSignupIntegrity(
        req({ playIntegrityToken: "another-token" }),
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
    });

    expect(GoogleAuth).not.toHaveBeenCalled();
  });

  test("allows the explicit bypass in staging even when NODE_ENV is production", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "staging";
    process.env.ALLOW_INTEGRITY_BYPASS = "true";
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "";

    try {
      await expect(
        requireAndroidSignupIntegrity(
          req({ playIntegrityToken: "DEV_BYPASS_TOKEN" }),
        ),
      ).resolves.toEqual({ ok: true });
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }

    expect(GoogleAuth).not.toHaveBeenCalled();
    expect(PlayIntegrityToken.create).not.toHaveBeenCalled();
  });

  test("does not allow the bypass in production without explicit staging environment", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    process.env.ALLOW_INTEGRITY_BYPASS = "true";
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "";

    try {
      await expect(
        requireAndroidSignupIntegrity(
          req({ playIntegrityToken: "DEV_BYPASS_TOKEN" }),
        ),
      ).resolves.toMatchObject({
        ok: false,
        status: 503,
        code: "PLAY_INTEGRITY_UNAVAILABLE",
      });
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }

    expect(GoogleAuth).not.toHaveBeenCalled();
  });

  test("rejects replayed integrity tokens", async () => {
    PlayIntegrityToken.create.mockRejectedValue({ code: 11000 });

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: "PLAY_INTEGRITY_REPLAYED",
    });
  });

  test("fails closed when server verification is not configured", async () => {
    delete process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS;

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
    });
  });

  test("fails closed with a configuration error for malformed service-account JSON", async () => {
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = "not-json";

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
    });
    expect(GoogleAuth).not.toHaveBeenCalled();
  });

  test("fails closed when service-account credentials are incomplete", async () => {
    process.env.GOOGLE_PLAY_INTEGRITY_CREDENTIALS = JSON.stringify({});

    await expect(requireAndroidSignupIntegrity(req())).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "PLAY_INTEGRITY_UNAVAILABLE",
    });
    expect(GoogleAuth).not.toHaveBeenCalled();
  });
});
