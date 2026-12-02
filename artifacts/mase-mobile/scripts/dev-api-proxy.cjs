const fs = require("fs");
const http = require("http");
const path = require("path");

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
}

loadEnv(path.join(__dirname, "..", ".env.server.local"));

const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const anonKey = process.env.SUPABASE_ANON_KEY || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const port = Number(process.env.MASE_PROXY_PORT || 8787);
const projectRef = supabaseUrl ? new URL(supabaseUrl).hostname.split(".")[0] : "mase";

const actorsByAuthUser = new Map();

const drafts = new Map();

function featuresFor(actorType) {
  const staff = actorType === "staff";
  return {
    accountDeletion: false,
    consents: false,
    takehome: !staff,
    alerts: true,
    pushDevices: false,
    checkIn: !staff,
    checkInQueue: false,
    intake: !staff,
    devices: staff,
    appointments: !staff,
    messages: true,
    telehealth: true,
    evv: staff,
    evaSessions: false,
    staffTimeClock: staff,
  };
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error("Request body is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { reject(new Error("Request body must be JSON.")); }
    });
    request.on("error", reject);
  });
}

async function supabase(pathname, { method = "GET", body, key = anonKey, token = key } = {}) {
  const response = await fetch(`${supabaseUrl}${pathname}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  if (text) {
    try { json = JSON.parse(text); } catch { json = { message: text.slice(0, 300) }; }
  }
  return { ok: response.ok, status: response.status, json };
}

async function firstRow(table, column, value, token, key) {
  const operator = column === "email" ? "ilike" : "eq";
  const filter = `${encodeURIComponent(column)}=${operator}.${encodeURIComponent(value)}`;
  const result = await supabase(`/rest/v1/${table}?select=*&${filter}&limit=1`, { token, key });
  if (!result.ok || !Array.isArray(result.json) || !result.json[0]) return null;
  return result.json[0];
}

async function findProfile(table, user, token, key) {
  const columns = ["id", "auth_user_id", "user_id", "user_account_id", "email"];
  for (const column of columns) {
    const value = column === "email" ? user.email : user.id;
    if (!value) continue;
    const row = await firstRow(table, column, value, token, key);
    if (row) return row;
  }
  return null;
}

async function organizationId(row, token, key) {
  const fromRow = row?.organization_id || row?.org_id || row?.organizationId;
  if (typeof fromRow === "string" && fromRow.trim()) return fromRow;
  const result = await supabase("/rest/v1/organizations?select=id&limit=1", { token, key });
  const id = Array.isArray(result.json) ? result.json[0]?.id : null;
  return typeof id === "string" && id.trim() ? id : projectRef;
}

function nameOf(row, user) {
  const metadata = user.user_metadata || {};
  const first = row?.first_name || row?.firstName || metadata.first_name || metadata.given_name || null;
  const last = row?.last_name || row?.lastName || metadata.last_name || metadata.family_name || null;
  const full = [first, last].filter(Boolean).join(" ") || metadata.full_name || metadata.name || null;
  return {
    firstName: typeof first === "string" ? first : (typeof full === "string" ? full.split(" ")[0] : null),
    lastName: typeof last === "string" ? last : null,
    fullName: typeof full === "string" ? full : null,
  };
}

async function resolveActor(actorType, user, accessToken) {
  const lookups = [
    ["staff", accessToken, anonKey],
    ["providers", accessToken, anonKey],
    ["patients", accessToken, anonKey],
  ];
  if (serviceKey) {
    lookups.push(["staff", serviceKey, serviceKey], ["providers", serviceKey, serviceKey], ["patients", serviceKey, serviceKey]);
  }
  const found = { staff: null, providers: null, patients: null };
  for (const [table, token, key] of lookups) {
    if (found[table]) continue;
    try {
      found[table] = await findProfile(table, user, token, key);
    } catch {
      found[table] = null;
    }
  }
  const staff = found.staff || found.providers;
  const patient = found.patients;
  if (actorType === "staff" && !staff && patient) {
    return { error: "This email is a patient account. Choose Patient and sign in again.", status: 403 };
  }
  if (actorType === "patient" && !patient && staff) {
    return { error: "This email is a staff account. Choose Staff and sign in again.", status: 403 };
  }
  const row = actorType === "staff" ? staff : patient;
  if (row && row.is_active === false) return { error: "This account is inactive.", status: 403 };
  const names = nameOf(row, user);
  const actor = {
    actorType,
    id: typeof row?.id === "string" ? row.id : user.id,
    organizationId: await organizationId(row, accessToken, anonKey).catch(() => projectRef),
    email: user.email || null,
    firstName: names.firstName,
    lastName: names.lastName,
  };
  if (actorType === "patient") {
    actor.clientNumber = typeof row?.client_number === "string" ? row.client_number : (typeof row?.mrn === "string" ? row.mrn : null);
  } else {
    actor.role = typeof row?.role === "string" ? row.role : "staff";
    actor.fullName = names.fullName;
    actor.employeeId = [row?.employee_id, row?.employee_number, row?.id, user.id].find((value) => typeof value === "string" && value.trim()) || user.id;
  }
  return { actor };
}

function authPayload(session, actor) {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    tokenType: "Bearer",
    expiresIn: session.expires_in,
    actor,
  };
}

async function login(body) {
  const actorType = body.actorType;
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if ((actorType !== "patient" && actorType !== "staff") || !email || !password) {
    return { status: 400, body: { error: "Enter an account type, email, and password." } };
  }
  const session = await supabase("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password },
  });
  if (!session.ok) {
    const message = session.json?.error_description || session.json?.msg || session.json?.message || "";
    if (/confirm/i.test(message)) return { status: 403, body: { error: "Confirm this email in Supabase before signing in." } };
    return { status: 401, body: { error: "Invalid email or password." } };
  }
  const resolved = await resolveActor(actorType, session.json.user, session.json.access_token);
  if (resolved.error) return { status: resolved.status, body: { error: resolved.error } };
  actorsByAuthUser.set(session.json.user.id, resolved.actor);
  return { status: 200, body: authPayload(session.json, resolved.actor) };
}

async function refresh(body) {
  const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : "";
  if (!refreshToken) return { status: 401, body: { error: "Refresh token is missing." } };
  const session = await supabase("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
  if (!session.ok || !session.json?.access_token) return { status: 401, body: { error: "Your MASE session is no longer authorized." } };
  return {
    status: 200,
    body: {
      accessToken: session.json.access_token,
      refreshToken: session.json.refresh_token || refreshToken,
      tokenType: "Bearer",
      expiresIn: session.json.expires_in,
    },
  };
}

async function linkedKind(user, token) {
  const keys = [[token, anonKey]];
  if (serviceKey) keys.push([serviceKey, serviceKey]);
  let staff = false;
  let patient = false;
  for (const [authToken, key] of keys) {
    if (!staff) staff = Boolean(await findProfile("staff", user, authToken, key) || await findProfile("providers", user, authToken, key));
    if (!patient) patient = Boolean(await findProfile("patients", user, authToken, key));
  }
  if (staff && !patient) return "staff";
  if (patient && !staff) return "patient";
  return null;
}

async function capabilities(authorization) {
  const token = (authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { status: 401, body: { error: "A signed-in MASE session is required." } };
  const userResult = await supabase("/auth/v1/user", { token });
  if (!userResult.ok || !userResult.json?.id) return { status: 401, body: { error: "Your MASE session is no longer authorized." } };
  let actor = actorsByAuthUser.get(userResult.json.id);
  if (!actor) {
    const kind = await linkedKind(userResult.json, token);
    if (!kind) return { status: 403, body: { error: "Sign in again so this device can load your account type." } };
    const resolved = await resolveActor(kind, userResult.json, token);
    actor = resolved.actor;
    if (actor) actorsByAuthUser.set(userResult.json.id, actor);
  }
  if (!actor) return { status: 403, body: { error: "Sign in again so this device can load your account type." } };
  return {
    status: 200,
    body: {
      actorId: actor.id,
      actorType: actor.actorType,
      organizationId: actor.organizationId,
      features: featuresFor(actor.actorType),
    },
  };
}

const server = http.createServer((request, response) => {
  const origin = request.headers.origin || "http://localhost:8081";
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    Vary: "Origin",
  };
  const send = (status, body) => {
    if (response.headersSent || response.writableEnded) return;
    response.writeHead(status, { ...cors, "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };

  if (request.method === "OPTIONS") {
    response.writeHead(204, cors);
    response.end();
    return;
  }

  const url = new URL(request.url || "/", "http://127.0.0.1");
  void (async () => {
    if (!supabaseUrl || !anonKey) {
      send(500, { error: "Supabase URL or anon key is missing from the local server environment." });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/v1/mobile/auth/login") {
      const result = await login(await readBody(request));
      send(result.status, result.body);
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/v1/mobile/auth/refresh") {
      const result = await refresh(await readBody(request));
      send(result.status, result.body);
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/v1/mobile/capabilities") {
      const result = await capabilities(request.headers.authorization);
      send(result.status, result.body);
      return;
    }
    if (request.method === "GET" && (url.pathname === "/api/v1/mobile/messages" || url.pathname === "/api/v1/mobile/appointments")) {
      const result = await capabilities(request.headers.authorization);
      if (result.status !== 200) { send(result.status, result.body); return; }
      send(200, url.pathname.endsWith("/messages") ? { messages: [] } : { appointment: null });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/v1/mobile/alerts") {
      const result = await capabilities(request.headers.authorization);
      if (result.status !== 200) { send(result.status, result.body); return; }
      send(200, { actorId: result.body.actorId, actorType: result.body.actorType, organizationId: result.body.organizationId, alerts: [] });
      return;
    }
    if (request.method === "GET" && (url.pathname === "/api/v1/mobile/evv/visits" || url.pathname === "/api/v1/mobile/devices")) {
      const result = await capabilities(request.headers.authorization);
      if (result.status !== 200) { send(result.status, result.body); return; }
      if (result.body.actorType !== "staff") { send(403, { error: "Staff access is required." }); return; }
      send(200, url.pathname.endsWith("/visits") ? { visits: [] } : { devices: [] });
      return;
    }
    if (url.pathname.startsWith("/api/v1/mobile/time-clock/")) {
      const result = await capabilities(request.headers.authorization);
      if (result.status !== 200) { send(result.status, result.body); return; }
      send(404, { error: "Staff time clock is not available for this account yet." });
      return;
    }
    if (url.pathname === "/api/v1/mobile/assessments/bio-psycho-social") {
      const result = await capabilities(request.headers.authorization);
      if (result.status !== 200) { send(result.status, result.body); return; }
      const key = result.body.actorId;
      if (request.method === "GET") {
        send(200, { draft: drafts.get(key) || { social: {}, cultural: {}, biological: {}, psychological: {} } });
        return;
      }
      if (request.method === "PUT") {
        const body = await readBody(request);
        const draft = body.draft || body;
        drafts.set(key, draft);
        send(200, { draft });
        return;
      }
    }
    send(404, { error: "This mobile feature is not available from the connected database yet." });
  })().catch((error) => {
    send(500, { error: error instanceof Error ? error.message : "Unable to reach the database." });
  });
});

server.on("clientError", (_error, socket) => socket.destroy());
server.listen(port, "127.0.0.1", () => {
  console.log(`MASE login server on http://127.0.0.1:${port} -> ${supabaseUrl}`);
});
