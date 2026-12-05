const {
  areOtpSendLimitsDisabled,
  getOtpSendRecipientKey,
} = require("../utils/otpSendLimitPolicy");

describe("OTP send-limit environment policy", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAppEnv = process.env.APP_ENV;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = originalAppEnv;
  });

  test.each(["development", "test"])(
    "disables OTP send limits in %s",
    (environment) => {
      process.env.NODE_ENV = environment;
      process.env.APP_ENV = environment;

      expect(areOtpSendLimitsDisabled()).toBe(true);
    },
  );

  test.each([
    ["production", "production"],
    ["development", "staging"],
  ])(
    "keeps OTP send limits for NODE_ENV=%s and APP_ENV=%s",
    (nodeEnv, appEnv) => {
      process.env.NODE_ENV = nodeEnv;
      process.env.APP_ENV = appEnv;

      expect(areOtpSendLimitsDisabled()).toBe(false);
    },
  );

  test("creates a separate privacy-safe rate-limit key for each email recipient", () => {
    const firstRequest = {
      originalUrl: "/api/forgot-password",
      body: { email: "User@Example.com " },
    };
    const sameRecipient = {
      originalUrl: "/api/forgot-password",
      body: { email: "user@example.com" },
    };
    const otherRecipient = {
      originalUrl: "/api/forgot-password",
      body: { email: "other@example.com" },
    };

    expect(getOtpSendRecipientKey(firstRequest)).toBe(
      getOtpSendRecipientKey(sameRecipient),
    );
    expect(getOtpSendRecipientKey(firstRequest)).not.toBe(
      getOtpSendRecipientKey(otherRecipient),
    );
    expect(getOtpSendRecipientKey(firstRequest)).not.toContain("user@example.com");
  });

  test("normalizes equivalent phone formats to the same recipient key", () => {
    expect(
      getOtpSendRecipientKey({
        originalUrl: "/api/phone-auth/request-otp",
        body: { phone: "9876543210" },
      }),
    ).toBe(
      getOtpSendRecipientKey({
        originalUrl: "/api/phone-auth/request-otp",
        body: { phone: "+91 98765-43210" },
      }),
    );
  });
});
