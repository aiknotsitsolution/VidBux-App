jest.mock("axios", () => ({
  post: jest.fn(),
}));
jest.mock("../models/PhoneOtp", () => ({
  create: jest.fn(),
  deleteOne: jest.fn(),
  findOne: jest.fn(),
  updateOne: jest.fn(),
}));
jest.mock("../models/usermodel", () => ({
  findOne: jest.fn(),
}));
jest.mock("../models/RefreshToken", () => ({
  create: jest.fn(),
}));
jest.mock("../Email/nodemailer", () => ({
  sendMail: jest.fn(),
}));
jest.mock("../Email/login", () => jest.fn());
jest.mock("../utils/tokenService", () => ({
  signAccessToken: jest.fn(),
  signRefreshToken: jest.fn(),
  hashToken: jest.fn(() => "refresh-token-hash"),
  REFRESH_TOKEN_TTL_MS: 60_000,
}));
jest.mock("../utils/deviceCookie", () => ({
  resolveDeviceId: jest.fn(() => "test-device"),
}));
jest.mock("../utils/refreshCookie", () => ({
  setRefreshCookie: jest.fn(),
}));
jest.mock("../services/deviceSecurityService", () => ({
  registerOrVerifyDevice: jest.fn(),
  requireAndroidSignupIntegrity: jest.fn(),
  checkDeviceRegistrationAvailability: jest.fn(),
}));
jest.mock("../services/clientHardwareBindingService", () => ({
  checkClientHardwareBinding: jest.fn(),
  bindClientHardwareUuid: jest.fn(),
}));
jest.mock("../services/vpn.service/vpn.service", () => ({
  getClientIp: jest.fn(),
}));
jest.mock("../services/signupPolicy", () => ({
  evaluateSignupRequest: jest.fn(),
}));

const axios = require("axios");
const PhoneOtp = require("../models/PhoneOtp");
const User = require("../models/usermodel");
const {
  checkClientHardwareBinding,
  bindClientHardwareUuid,
} = require("../services/clientHardwareBindingService");
const { registerOrVerifyDevice } = require("../services/deviceSecurityService");
const { requestPhoneOtp } = require("../controller/phoneAuthController");

describe("phone OTP send limits", () => {
  const originalEnvironment = {};

  beforeAll(() => {
    ["NODE_ENV", "APP_ENV", "MSG91_AUTH_KEY", "MSG91_TEMPLATE_ID"].forEach(
      (key) => {
        originalEnvironment[key] = process.env[key];
      },
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = "test";
    process.env.APP_ENV = "test";
    process.env.MSG91_AUTH_KEY = "test-auth-key";
    process.env.MSG91_TEMPLATE_ID = "test-template";
    User.findOne.mockResolvedValue({
      _id: "user-123",
      phone: "+919876543210",
      phoneVerified: true,
    });
    PhoneOtp.findOne.mockResolvedValue({
      _id: "otp-123",
      lastSentAt: new Date(Date.now() - 1_000),
      sendWindowStartedAt: new Date(Date.now() - 1_000),
      sendsInWindow: 3,
    });
    PhoneOtp.updateOne.mockResolvedValue({ modifiedCount: 1 });
    checkClientHardwareBinding.mockResolvedValue({
      ok: true,
      clientHardwareUuid: "hardware-123",
    });
    registerOrVerifyDevice.mockResolvedValue({
      ok: true,
      deviceId: "test-device",
    });
    bindClientHardwareUuid.mockResolvedValue({ ok: true });
    axios.post.mockResolvedValue({
      data: { type: "success", request_id: "request-123" },
    });
  });

  afterAll(() => {
    Object.entries(originalEnvironment).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  });

  const makeResponse = () => {
    const response = {
      status: jest.fn(),
      json: jest.fn(),
    };
    response.status.mockReturnValue(response);
    response.json.mockReturnValue(response);
    return response;
  };

  const makeRequest = () => ({
    body: {
      phone: "9876543210",
      clientHardwareUuid: "hardware-123",
    },
    headers: {},
  });

  test("allows resend in development/test and omits the cooldown hint", async () => {
    const response = makeResponse();

    await requestPhoneOtp(makeRequest(), response);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(response.json.mock.calls[0][0].retryAfterSeconds).toBeUndefined();
  });

  test("enforces cooldown outside development/test", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    PhoneOtp.findOne.mockResolvedValueOnce({
      _id: "otp-123",
      lastSentAt: new Date(),
      sendWindowStartedAt: new Date(),
      sendsInWindow: 1,
    });
    const response = makeResponse();

    await requestPhoneOtp(makeRequest(), response);

    expect(response.status).toHaveBeenCalledWith(429);
    expect(axios.post).not.toHaveBeenCalled();
  });
});
