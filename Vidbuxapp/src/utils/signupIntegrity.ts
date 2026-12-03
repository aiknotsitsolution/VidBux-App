import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

type SignupIntegrityProof = {
  integrityNonce?: string;
  playIntegrityToken?: string;
};

export const getSignupIntegrityProof =
  async (): Promise<SignupIntegrityProof> => {
    console.log("[DEBUG] __DEV__:", __DEV__);
    console.log(
      "[DEBUG] executionEnvironment:",
      Constants.executionEnvironment,
    );
    console.log("[DEBUG] appOwnership:", Constants.appOwnership);
    console.log("[DEBUG] Expo project owner:", Constants.expoConfig?.owner);

    if (Platform.OS !== "android") {
      return {};
    }

    const integrityNonce = Crypto.randomUUID();

    if (__DEV__) {
      console.info(
        "[SignupIntegrity] Development mode: using development-only marker.",
      );
      return {
        integrityNonce,
        playIntegrityToken: "DEV_BYPASS_TOKEN",
      };
    }

    const cloudProjectNumber = Number(
      Constants.expoConfig?.extra?.playIntegrityCloudProjectNumber ??
        process.env.EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER,
    );

    if (
      !Number.isSafeInteger(cloudProjectNumber) ||
      cloudProjectNumber <= 0
    ) {
      throw new Error("Play Integrity cloud project number is not configured.");
    }

    try {
      const { requestIntegrityToken } = await import("expo-play-integrity");
      const playIntegrityToken = await requestIntegrityToken(
        cloudProjectNumber,
        integrityNonce,
      );

      if (!playIntegrityToken) {
        throw new Error("Empty Play Integrity token.");
      }

      console.info("[SignupIntegrity] Native Play Integrity token acquired.");
      return { integrityNonce, playIntegrityToken };
    } catch (error) {
      console.error("[SignupIntegrity] Play Integrity verification failed:", {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message : String(error),
        executionEnvironment: Constants.executionEnvironment,
        appOwnership: Constants.appOwnership,
      });

      throw new Error(
        error instanceof Error &&
          error.message.includes("Cannot find native module 'PlayIntegrity'")
          ? "Play Integrity is missing from this native Android build. Rebuild and reinstall the app with the module."
          : "Android registration security is temporarily unavailable.",
      );
    }
  };
