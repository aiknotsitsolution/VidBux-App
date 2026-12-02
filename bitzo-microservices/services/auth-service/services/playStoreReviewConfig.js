const REVIEW_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REVIEW_OTP_PATTERN = /^\d{6}$/;

const getPlayStoreReviewConfig = () => {
  const mode = process.env.PLAY_STORE_REVIEW_MODE?.trim().toLowerCase();
  if (!mode || mode === "false") return null;
  if (mode !== "true") {
    throw new Error("PLAY_STORE_REVIEW_MODE must be true or false.");
  }

  const email = process.env.PLAY_STORE_REVIEW_EMAIL?.trim().toLowerCase();
  const password = process.env.PLAY_STORE_PASSWORD?.trim();
  const otp = process.env.PLAY_STORE_REVIEW_OTP?.trim();
  if (
    !REVIEW_EMAIL_PATTERN.test(email || "") ||
    !password ||
    password.length < 8 ||
    !REVIEW_OTP_PATTERN.test(otp || "")
  ) {
    throw new Error(
      "Play Store review mode requires a valid PLAY_STORE_REVIEW_EMAIL, a PLAY_STORE_PASSWORD of at least eight characters, and a six-digit PLAY_STORE_REVIEW_OTP.",
    );
  }

  return { email, password, otp };
};

module.exports = { getPlayStoreReviewConfig };
