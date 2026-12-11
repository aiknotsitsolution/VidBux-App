const express = require("express");
const request = require("supertest");
const { otpSendLimiter } = require("../middlewares/rateLimit");

describe("OTP recipient rate limits", () => {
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
    app.post("/api/forgot-password", otpSendLimiter, (_req, res) =>
      res.sendStatus(200),
    );
    return app;
  };

  test("limits one recipient without consuming another recipient's allowance", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();

    await request(app)
      .post("/api/forgot-password")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ email: "first@example.com" })
      .expect(200);
    await request(app)
      .post("/api/forgot-password")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ email: "first@example.com" })
      .expect(429);
    await request(app)
      .post("/api/forgot-password")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ email: "second@example.com" })
      .expect(200);
  });

  test("allows 1000 distinct recipients across IPs within the shared-IP cap", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();

    const responses = await Promise.all(
      Array.from({ length: 1000 }, (_, index) =>
        request(app)
          .post("/api/forgot-password")
          .set("X-Forwarded-For", `198.51.100.${Math.floor(index / 50) + 1}`)
          .send({ email: `load-test-user-${index}@example.com` }),
      ),
    );
    const rejectedIndexes = responses.flatMap((response, index) =>
      response.status === 200 ? [] : [index],
    );

    expect(rejectedIndexes).toEqual([]);
  }, 30_000);

  test("allows 1000 distinct recipients from one IP in test mode", async () => {
    process.env.NODE_ENV = "test";
    process.env.APP_ENV = "test";
    const app = createApp();

    const responses = await Promise.all(
      Array.from({ length: 1000 }, (_, index) =>
        request(app)
          .post("/api/forgot-password")
          .set("X-Forwarded-For", "203.0.113.100")
          .send({ email: `test-mode-user-${index}@example.com` }),
      ),
    );
    const rejectedIndexes = responses.flatMap((response, index) =>
      response.status === 200 ? [] : [index],
    );

    expect(rejectedIndexes).toEqual([]);
  }, 30_000);

  test("limits a shared IP to 60 OTP requests per minute", async () => {
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    const app = createApp();

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await request(app)
        .post("/api/forgot-password")
        .set("X-Forwarded-For", "203.0.113.11")
        .send({ email: `ip-limit-${attempt}@example.com` })
        .expect(200);
    }

    await request(app)
      .post("/api/forgot-password")
      .set("X-Forwarded-For", "203.0.113.11")
      .send({ email: "ip-limit-overflow@example.com" })
      .expect(429);
  });

  test("does not apply send limits in development/test", async () => {
    process.env.NODE_ENV = "development";
    process.env.APP_ENV = "development";
    const app = createApp();

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await request(app)
        .post("/api/forgot-password")
        .send({ email: "dev-user@example.com" })
        .expect(200);
    }
  });
});
