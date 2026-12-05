const express = require("express");
const request = require("supertest");
const originalEnableRateLimits = process.env.ENABLE_RATE_LIMITS;
const originalRedisUrl = process.env.REDIS_URL;
process.env.ENABLE_RATE_LIMITS = "true";
delete process.env.REDIS_URL;
const { loginLimiter, otpSendLimiter } = require("../middlewares/rateLimit");
if (originalEnableRateLimits === undefined) delete process.env.ENABLE_RATE_LIMITS;
else process.env.ENABLE_RATE_LIMITS = originalEnableRateLimits;
if (originalRedisUrl === undefined) delete process.env.REDIS_URL;
else process.env.REDIS_URL = originalRedisUrl;

describe("login limiter concurrent-load simulation", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAppEnv = process.env.APP_ENV;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = originalAppEnv;
  });

  const createApp = () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.post("/login/verify", loginLimiter, (_req, res) => res.sendStatus(204));
    app.post("/login/start", otpSendLimiter, (_req, res) => res.sendStatus(204));
    return app;
  };

  test("measures 1000 concurrent login requests from separate IPs", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();
    const startedAt = Date.now();

    const responses = await Promise.all(
      Array.from({ length: 1000 }, (_, index) =>
        request(app)
          .post("/login/verify")
          .set(
            "X-Forwarded-For",
            `198.18.${Math.floor(index / 254)}.${(index % 254) + 1}`,
          )
          .send({ user: `load-test-user-${index}` }),
      ),
    );
    const elapsedMs = Date.now() - startedAt;
    const accepted = responses.filter((response) => response.status === 204).length;
    const rejected = responses.filter((response) => response.status === 429).length;

    console.info(
      `[login-load-test] 1000 distinct IPs: ${accepted} accepted, ${rejected} rate-limited in ${elapsedMs}ms`,
    );
    expect(accepted).toBe(1000);
    expect(rejected).toBe(0);
  }, 30000);

  test("accepts 1000 same-IP login verifications and blocks the next request", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();
    const startedAt = Date.now();

    const responses = await Promise.all(
      Array.from({ length: 1000 }, (_, index) =>
        request(app)
          .post("/login/verify")
          .set("X-Forwarded-For", "198.18.20.1")
          .send({ user: `same-ip-user-${index}` }),
      ),
    );
    const elapsedMs = Date.now() - startedAt;
    const accepted = responses.filter((response) => response.status === 204).length;
    const rejected = responses.filter((response) => response.status === 429).length;

    console.info(
      `[login-load-test] 1 IP burst: ${accepted} accepted, ${rejected} rate-limited in ${elapsedMs}ms`,
    );
    expect(accepted).toBe(1000);
    expect(rejected).toBe(0);
    await request(app)
      .post("/login/verify")
      .set("X-Forwarded-For", "198.18.20.1")
      .send({ user: "same-ip-overflow" })
      .expect(429);
  }, 30000);

  test("limits OTP starts from one IP independently of login verification limits", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();
    const startedAt = Date.now();

    const responses = await Promise.all(
      Array.from({ length: 1000 }, (_, index) =>
        request(app)
          .post("/login/start")
          .set("X-Forwarded-For", "198.18.30.1")
          .send({ email: `otp-load-user-${index}@example.com` }),
      ),
    );
    const elapsedMs = Date.now() - startedAt;
    const accepted = responses.filter((response) => response.status === 204).length;
    const rejected = responses.filter((response) => response.status === 429).length;

    console.info(
      `[login-load-test] 1 IP OTP starts: ${accepted} accepted, ${rejected} rate-limited in ${elapsedMs}ms`,
    );
    expect(accepted).toBe(60);
    expect(rejected).toBe(940);
  }, 30000);
});
