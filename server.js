const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const RECORDS_FILE = path.join(DATA_DIR, "records.json");
const PUBLIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/styles.css", "styles.css"],
  ["/app.js", "app.js"],
  ["/local-icons.js", "local-icons.js"],
  ["/manifest.json", "manifest.json"],
  ["/sw.js", "sw.js"],
  ["/icon.svg", "icon.svg"]
]);
const sessions = new Map();

function blankRecords() {
  return {
    members: [],
    welfare: [],
    loans: [],
    loanPayments: [],
    merryContributions: [],
    merryPayouts: []
  };
}

async function ensureFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await ensureJson(USERS_FILE, { user: null });
  await ensureJson(RECORDS_FILE, blankRecords());
}

async function ensureJson(file, fallback) {
  try {
    await fs.access(file);
  } catch {
    await writeJson(file, fallback);
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(data, null, 2)}\n`);
  await fs.rename(temp, file);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, user) {
  const attempted = hashPassword(password, user.salt).hash;
  return crypto.timingSafeEqual(Buffer.from(attempted, "hex"), Buffer.from(user.hash, "hex"));
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").filter(Boolean).map((cookie) => {
    const index = cookie.indexOf("=");
    return [cookie.slice(0, index).trim(), decodeURIComponent(cookie.slice(index + 1))];
  }));
}

function getSessionUser(req) {
  const token = parseCookies(req).mw_session;
  if (!token) return null;
  const session = sessions.get(token);
  if (!session || session.expires < Date.now()) {
    sessions.delete(token);
    return null;
  }
  session.expires = Date.now() + 1000 * 60 * 60 * 8;
  return session.username;
}

function createSession(username, res) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { username, expires: Date.now() + 1000 * 60 * 60 * 8 });
  res.setHeader("Set-Cookie", `mw_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`);
}

function clearSession(req, res) {
  const token = parseCookies(req).mw_session;
  if (token) sessions.delete(token);
  res.setHeader("Set-Cookie", "mw_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function cleanRecords(records) {
  return { ...blankRecords(), ...records };
}

async function handleApi(req, res, pathname) {
  const users = await readJson(USERS_FILE, { user: null });
  const username = getSessionUser(req);

  if (req.method === "GET" && pathname === "/api/session") {
    return sendJson(res, 200, { configured: Boolean(users.user), authenticated: Boolean(username), username });
  }

  if (req.method === "POST" && pathname === "/api/setup") {
    if (users.user) return sendError(res, 409, "Login already exists");
    const body = await readBody(req);
    if (!body.username || !body.password || body.password.length < 4) return sendError(res, 400, "Username and password are required");
    const password = hashPassword(body.password);
    users.user = { username: body.username.trim(), ...password, createdAt: new Date().toISOString() };
    await writeJson(USERS_FILE, users);
    createSession(users.user.username, res);
    return sendJson(res, 201, { ok: true, username: users.user.username });
  }

  if (req.method === "POST" && pathname === "/api/login") {
    if (!users.user) return sendError(res, 400, "Create login first");
    const body = await readBody(req);
    if (body.username !== users.user.username || !verifyPassword(body.password || "", users.user)) {
      return sendError(res, 401, "Wrong username or password");
    }
    createSession(users.user.username, res);
    return sendJson(res, 200, { ok: true, username: users.user.username });
  }

  if (req.method === "POST" && pathname === "/api/logout") {
    clearSession(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (!username) return sendError(res, 401, "Login required");

  if (req.method === "POST" && pathname === "/api/change-login") {
    const body = await readBody(req);
    if (!verifyPassword(body.currentPassword || "", users.user)) return sendError(res, 401, "Current password is wrong");
    if (!body.username || !body.password || body.password.length < 4) return sendError(res, 400, "New username and password are required");
    users.user = { username: body.username.trim(), ...hashPassword(body.password), updatedAt: new Date().toISOString() };
    await writeJson(USERS_FILE, users);
    clearSession(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "GET" && pathname === "/api/data") {
    return sendJson(res, 200, cleanRecords(await readJson(RECORDS_FILE, blankRecords())));
  }

  if (req.method === "PUT" && pathname === "/api/data") {
    const body = cleanRecords(await readBody(req));
    await writeJson(RECORDS_FILE, body);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, "Not found");
}

async function serveStatic(res, pathname) {
  const file = PUBLIC_FILES.get(pathname);
  if (!file) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const fullPath = path.join(ROOT, file);
  const type = file.endsWith(".css") ? "text/css"
    : file.endsWith(".js") ? "text/javascript"
      : file.endsWith(".json") ? "application/manifest+json"
        : file.endsWith(".svg") ? "image/svg+xml"
          : "text/html";
  res.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
  res.end(await fs.readFile(fullPath));
}

async function start() {
  await ensureFiles();
  const server = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, `http://${req.headers.host}`);
      if (pathname.startsWith("/api/")) return await handleApi(req, res, pathname);
      await serveStatic(res, pathname);
    } catch (error) {
      console.error(error);
      sendError(res, 500, "Server error");
    }
  });
  server.listen(PORT, HOST, () => {
    console.log(`Merry Welfare Manager running at http://${HOST}:${PORT}`);
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is already in use on ${HOST}.`);
      console.error(`Open http://${HOST}:${PORT} if the app is already running, stop the other server, or start this one with a different port.`);
      console.error("PowerShell example: $env:PORT='4174'; npm start");
      process.exit(1);
    }
    throw error;
  });
}

start();
