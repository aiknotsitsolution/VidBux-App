const { spawn } = require("child_process");
const http = require("http");
const net = require("net");
const fs = require("fs");
const path = require("path");
const { createServiceRestarter } = require("./serviceRestarts");

const root = path.resolve(__dirname, "..");
const rootEnvironment = require("dotenv").parse(
  fs.readFileSync(path.join(root, ".env")),
);
const sharedEnvironment = {};
for (const name of ["REDIS_URL", "REDIS_PASSWORD"]) {
  if (rootEnvironment[name]) sharedEnvironment[name] = rootEnvironment[name];
}
if (rootEnvironment.BULL_BOARD_PASSWORD || rootEnvironment.REDIS_PASSWORD) {
  sharedEnvironment.BULL_BOARD_PASSWORD =
    rootEnvironment.BULL_BOARD_PASSWORD || rootEnvironment.REDIS_PASSWORD;
}
if (rootEnvironment.BULL_BOARD_USER) {
  sharedEnvironment.BULL_BOARD_USER = rootEnvironment.BULL_BOARD_USER;
}
const nodeEnvironment =
  process.env.NODE_ENV || rootEnvironment.NODE_ENV || "development";
const appEnvironment =
  process.env.APP_ENV || rootEnvironment.APP_ENV || nodeEnvironment;
const allowIntegrityBypass =
  process.env.ALLOW_INTEGRITY_BYPASS ||
  rootEnvironment.ALLOW_INTEGRITY_BYPASS ||
  (appEnvironment === "development" ? "true" : "false");
const authReviewEnvironment = {};
for (const name of [
  "PLAY_STORE_REVIEW_MODE",
  "PLAY_STORE_REVIEW_EMAIL",
  "PLAY_STORE_PASSWORD",
  "PLAY_STORE_REVIEW_OTP",
]) {
  if (Object.prototype.hasOwnProperty.call(rootEnvironment, name)) {
    authReviewEnvironment[name] = rootEnvironment[name];
  }
}
const npmCli = process.env.npm_execpath?.endsWith(".js")
  ? process.env.npm_execpath
  : path.join(
      path.dirname(process.execPath),
      "node_modules",
      "npm",
      "bin",
      "npm-cli.js",
    );
const services = [
  ["gateway", "gateway", 5000],
  ["auth-service", "services/auth-service", 5001],
  ["admin-service", "services/admin-service", 5002],
  ["video-service", "services/video-service", 5003],
  ["category-service", "services/category-service", 5004],
  ["leaderboard-service", "services/leaderboard-service", 5005],
  ["notification-service", "services/notification-service", 5006],
  ["player-ad-service", "services/player-ad-service", 5007],
  ["copyright-service", "services/copyright-service", 5008],
  ["security-service", "services/security-service", 5009],
];

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

function checkHealth(port) {
  return new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port, path: "/health", timeout: 1500 },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.on("error", () => resolve(false));
    request.on("timeout", () => {
      request.destroy();
      resolve(false);
    });
  });
}

async function printStatus(statuses) {
  console.log("\nService status and ports:");
  services.forEach(([name, directory, port], index) => {
    const healthy = statuses[index];
    const status = healthy ? "RUNNING" : "UNHEALTHY";
    console.log(
      `[${name}] PORT=${port} ${status} http://192.168.1.20:5173/:${port}`,
    );
  });
  console.log("");
}

async function waitForServices() {
  let statuses = [];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    statuses = await Promise.all(
      services.map(([, , port]) => checkHealth(port)),
    );
    if (statuses.every(Boolean) || attempt === 19) {
      await printStatus(statuses);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const children = new Set();
let shuttingDown = false;

function launchService(service) {
  if (shuttingDown) return;
  const [name, directory, port] = service;
  const prefix = `[${name}]`;
  let child;
  try {
    child = spawn(process.execPath, [npmCli, "run", "start"], {
      cwd: path.join(root, directory),
      env: {
        ...sharedEnvironment,
        ...(name === "auth-service" ? authReviewEnvironment : {}),
        ...process.env,
        NODE_ENV: nodeEnvironment,
        APP_ENV: appEnvironment,
        ALLOW_INTEGRITY_BYPASS: allowIntegrityBypass,
        ANDROID_PACKAGE_NAME:
          process.env.ANDROID_PACKAGE_NAME ||
          rootEnvironment.ANDROID_PACKAGE_NAME ||
          "com.vidbuxapp.myapp",
        PORT: String(port),
      },
      stdio: ["inherit", "pipe", "pipe"],
      windowsHide: true,
    });
  } catch (error) {
    console.error(`${prefix} failed to start: ${error.message}`);
    serviceRestarter.restartAfterExit(service);
    return;
  }

  const startedAt = Date.now();
  children.add(child);
  child.stdout.on("data", (data) =>
    process.stdout.write(`${prefix} ${data}`),
  );
  child.stderr.on("data", (data) =>
    process.stderr.write(`${prefix} ${data}`),
  );
  child.on("error", (error) => {
    console.error(`${prefix} failed to start: ${error.message}`);
  });
  child.on("close", (code, signal) => {
    children.delete(child);
    if (shuttingDown) return;
    console.error(
      `${prefix} exited ${code === null ? `after signal ${signal}` : `with code ${code}`}`,
    );
    serviceRestarter.restartAfterExit(service, Date.now() - startedAt);
  });
}

const serviceRestarter = createServiceRestarter(launchService);

async function startServices() {
  for (const service of services) {
    const [name, , port] = service;
    if (await isPortOpen(port)) {
      console.log(`[${name}] already running on port ${port}`);
      continue;
    }

    launchService(service);
  }

  waitForServices().catch((error) =>
    console.error("Status check failed:", error),
  );
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  serviceRestarter.stop();
  children.forEach((child) => {
    if (process.platform === "win32" && child.pid) {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
    } else {
      child.kill();
    }
  });
  children.clear();
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startServices().catch((error) => {
  console.error(error);
  shutdown();
});
