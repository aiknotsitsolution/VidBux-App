const crypto = require("node:crypto");

const LOCAL_ENVIRONMENTS = new Set(["development", "test"]);

const areOtpSendLimitsDisabled = () => {
  const nodeEnvironment = process.env.NODE_ENV;
  const appEnvironment = process.env.APP_ENV || nodeEnvironment;

  return (
    LOCAL_ENVIRONMENTS.has(nodeEnvironment) &&
    LOCAL_ENVIRONMENTS.has(appEnvironment)
  );
};

const getOtpSendRecipientKey = (req) => {
  const pathname = String(req.originalUrl || req.url || "")
    .split("?")[0]
    .replace(/^\/api(?=\/)/, "")
    .replace(/\/+$/, "");
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const phoneDigits =
    typeof req.body?.phone === "string"
      ? req.body.phone.replace(/\D/g, "")
      : "";
  const phone =
    phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;

  let recipient;
  if (pathname === "/phone-auth/migrate") {
    if (email && phone) recipient = `email:${email}:phone:${phone}`;
  } else if (
    ["/phone/request-otp", "/phone-auth/request-otp"].includes(pathname)
  ) {
    if (phone) recipient = `phone:${phone}`;
  } else if (pathname === "/phone-auth/email/request-otp") {
    if (email) recipient = `email:${email}`;
  } else if (email) {
    recipient = `email:${email}`;
  }

  if (!recipient) return null;

  const hash = crypto.createHash("sha256").update(recipient).digest("hex");
  return `otp:${pathname}:${hash}`;
};

module.exports = {
  areOtpSendLimitsDisabled,
  getOtpSendRecipientKey,
};
