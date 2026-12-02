# Android Play Integrity setup

Android signup now requires a Play Integrity token from the official app build. Configure both sides before releasing the app:

1. In Google Play Console, link the app to a Google Cloud project and enable the Play Integrity API.
2. Give the auth service's service account permission to decode Play Integrity tokens and configure `ANDROID_PACKAGE_NAME=com.vidbuxapp.myapp`. Docker Compose mounts `services/auth-service/credentials/play-integrity-service-account.json` as a read-only secret and sets `GOOGLE_APPLICATION_CREDENTIALS` for auth-service. Keep that JSON out of source control and the app; if you run auth-service outside Compose, set `GOOGLE_APPLICATION_CREDENTIALS` to its protected file path.
3. Set `EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER` to the linked Google Cloud project number in the Android build environment (EAS environment or local `MyApp/.env`). `app.config.js` embeds it in Expo `extra` for the native app. This project number is not a secret; never put the service-account JSON in the app.
4. Build and install a new Android app after adding `expo-play-integrity`, for example with `eas build --platform android --profile preview` or `npx expo run:android`. The app must be a native build that includes the module; Expo Go cannot provide it. Start Metro with `npm start` to use the development client. An Expo OTA update cannot add this native module to an already-installed app.
5. Test signup using a Play-distributed build. Older builds without the module, unsupported devices, or missing cloud configuration fail closed and cannot register.

Expo Go and development builds use the `DEV_BYPASS_TOKEN` signup proof instead of calling the native Play Integrity module. Configure the auth service to accept this marker only in development; never accept it in production. Release builds continue to require a real Play Integrity proof.

The server validates the package name, one-time nonce, token age, recognized app/device verdicts, and rejects reused tokens. Play Integrity and browser private-mode checks are risk signals, not guarantees against every modified device, network, or browser implementation.

## Account binding by device

Each recognized website device fingerprint or Android device can register only one account, while separate devices can register from the same public IP/network. Website login and registration compare a hashed set of browser-independent device signals across browser profiles; a different browser on a matching fingerprint cannot register or log in, including the already-bound account. This is best-effort rather than a hardware identity: similar devices may match, and changed screens, platform settings, or browser privacy behavior may cause the same device to appear different. The website does not use public IP as the device identity. Logging out does not make a registered device available for another account. Public IP is still checked for VPN/proxy risk and production signup requires a verifiable public IP, but IP address alone does not limit the number of accounts.
