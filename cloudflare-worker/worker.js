/*
 * MUSIC NM Cloudflare Worker — PUBLIC BYOK PROXY (NO LOGIN)
 *
 * Used only for provider routes that need a server-side CORS/upload bridge.
 * Users must enter their OWN provider API keys in the MUSIC NM app.
 * Keys are accepted per request, are not stored by this Worker, and must
 * never be embedded in this repository or in the public frontend bundle.
 *
 * Configure SONGNMFY_ALLOWED_ORIGINS as a comma-separated list of trusted
 * website origins. The current GitHub Pages origin is allowed by default.
 * Origin/CORS filtering is browser protection, NOT authentication; do not
 * send the owner's private API key through this public app.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  "http://127.0.0.1:8000",
  "http://localhost:8000",
  "https://kampung-ombak.github.io",
];

const UPLOAD_UPSTREAMS = {
  "/kie-upload/api/file-base64-upload": "https://kieai.redpandaai.co/api/file-base64-upload",
  "/sunoapi-upload/api/file-base64-upload": "https://sunoapiorg.redpandaai.co/api/file-base64-upload",
};

const APIFRAME_PATH = "/Metadata/api/apiframe-proxy";
const MAX_UPLOAD_BYTES = 18 * 1024 * 1024;
const MAX_PROXY_JSON_BYTES = 128 * 1024;

function getAllowedOrigins(env) {
  const extra = String(env?.SONGNMFY_ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function corsHeaders(origin, allowedOrigins) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-API-Key, API-Key",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function jsonResponse(body, status, origin, allowedOrigins) {
  const headers = corsHeaders(origin, allowedOrigins);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

function getProviderApiKey(request) {
  // BYOK: the user supplies their own provider API key for this request only.
  const authorization = (request.headers.get("Authorization") || "").trim();
  if (/^Bearer\s+/i.test(authorization)) return authorization;
  const key = (request.headers.get("X-API-Key") || request.headers.get("API-Key") || "").trim();
  return key ? `Bearer ${key}` : "";
}

async function handleUpload(request, upstreamUrl, origin, allowedOrigins) {
  if (request.method !== "POST") {
    return jsonResponse({ success: false, code: 405, msg: "Gunakan metode POST." }, 405, origin, allowedOrigins);
  }
  const lengthHeader = request.headers.get("Content-Length");
  const contentLength = lengthHeader ? Number(lengthHeader) : 0;
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    return jsonResponse({ success: false, code: 413, msg: "File terlalu besar untuk jalur Base64. Maksimum permintaan 18 MiB." }, 413, origin, allowedOrigins);
  }
  if (!request.body) {
    return jsonResponse({ success: false, code: 400, msg: "Body upload kosong." }, 400, origin, allowedOrigins);
  }
  const apiKey = getProviderApiKey(request);
  if (!apiKey) {
    return jsonResponse({ success: false, code: 401, msg: "API Key penyedia tidak ditemukan." }, 401, origin, allowedOrigins);
  }
  try {
    const upstreamHeaders = new Headers({
      "Authorization": apiKey,
      "Content-Type": "application/json",
      "Accept": "application/json",
    });
    const bareKey = apiKey.replace(/^Bearer\s+/i, "");
    upstreamHeaders.set("X-API-Key", bareKey);
    upstreamHeaders.set("API-Key", bareKey);
    const upstreamResponse = await fetch(upstreamUrl, {
      method: "POST",
      headers: upstreamHeaders,
      body: request.body,
      redirect: "manual",
    });
    const headers = corsHeaders(origin, allowedOrigins);
    headers.set("Content-Type", upstreamResponse.headers.get("Content-Type") || "application/json; charset=utf-8");
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers,
    });
  } catch {
    return jsonResponse({ success: false, code: 502, msg: "Proxy tidak dapat menghubungi layanan upload. Coba lagi dan periksa status penyedia API." }, 502, origin, allowedOrigins);
  }
}

async function handleApiframe(request, origin, allowedOrigins) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Gunakan metode POST." }, 405, origin, allowedOrigins);
  }
  const lengthHeader = request.headers.get("Content-Length");
  const contentLength = lengthHeader ? Number(lengthHeader) : 0;
  if (Number.isFinite(contentLength) && contentLength > MAX_PROXY_JSON_BYTES) {
    return jsonResponse({ error: "Permintaan terlalu besar." }, 413, origin, allowedOrigins);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Body harus berupa JSON yang valid." }, 400, origin, allowedOrigins);
  }

  const action = String(body?.action || "").trim().toLowerCase();
  const apiKey = String(body?.apiKey || "").trim();
  const payload = body?.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};
  if (!apiKey || apiKey.length > 512) {
    return jsonResponse({ error: "API Key Apiframe tidak ditemukan atau formatnya tidak valid." }, 401, origin, allowedOrigins);
  }

  const baseUrl = String(body?.baseUrl || "https://api.apiframe.ai").replace(/\/+$/, "");
  if (baseUrl !== "https://api.apiframe.ai") {
    return jsonResponse({ error: "Base URL Apiframe tidak diizinkan. Gunakan https://api.apiframe.ai." }, 400, origin, allowedOrigins);
  }

  let method = "GET";
  let path = "";
  let upstreamBody;
  if (action === "account") {
    path = "/v2/me";
  } else if (action === "imagine" || action === "lyrics") {
    method = "POST";
    path = "/v2/music/generate";
    upstreamBody = JSON.stringify(payload);
  } else if (action === "writeLyrics") {
    const prompt = String(payload.prompt || "").trim();
    const duration = Number(payload.duration || 130);
    if (!prompt || prompt.length > 2000 || ![32, 65, 97, 130].includes(duration)) {
      return jsonResponse({ error: "Prompt lirik Apiframe wajib diisi (maksimal 2.000 karakter) dan durasi harus 32, 65, 97, atau 130 detik." }, 400, origin, allowedOrigins);
    }
    method = "POST";
    path = "/v2/music/udio/lyrics";
    upstreamBody = JSON.stringify({ prompt, duration });
  } else if (action === "cover") {
    const parentJobId = String(payload.parentJobId || "").trim();
    const hasTrackId = !!String(payload.trackId || "").trim();
    const hasIndex = payload.index === 1 || payload.index === 2;
    if (!parentJobId || payload.action !== "cover" || hasTrackId === hasIndex) {
      return jsonResponse({ error: "Cover Apiframe memerlukan parentJobId dan tepat satu pilihan trackId atau index (1/2)." }, 400, origin, allowedOrigins);
    }
    method = "POST";
    path = "/v2/music/suno/action";
    upstreamBody = JSON.stringify(payload);
  } else if (action === "fetch") {
    const jobId = String(payload.jobId || "").trim();
    if (!jobId || jobId.length > 200) {
      return jsonResponse({ error: "jobId wajib diisi untuk memeriksa status pekerjaan." }, 400, origin, allowedOrigins);
    }
    path = `/v2/jobs/${encodeURIComponent(jobId)}`;
  } else {
    return jsonResponse({ error: "Action Apiframe tidak dikenal." }, 400, origin, allowedOrigins);
  }

  const target = `https://api.apiframe.ai${path}`;
  try {
    const headers = new Headers({ "X-API-Key": apiKey, "Accept": "application/json" });
    if (upstreamBody) headers.set("Content-Type", "application/json");
    const upstream = await fetch(target, {
      method,
      headers,
      ...(upstreamBody ? { body: upstreamBody } : {}),
      redirect: "manual",
    });
    const raw = await upstream.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; }
    catch { data = { raw: raw.slice(0, 2000) }; }
    return jsonResponse({ upstream_status: upstream.status, auth_mode: "proxy", target, data }, upstream.status, origin, allowedOrigins);
  } catch {
    return jsonResponse({ error: "Worker tidak dapat menghubungi Apiframe. Coba lagi beberapa saat." }, 502, origin, allowedOrigins);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = getAllowedOrigins(env || {});

    if (path === "/health" && request.method === "GET") {
      return jsonResponse({ ok: true, service: "MUSIC NM BYOK proxy", auth: "none; user-supplied provider key required per request", routes: ["kie-upload", "sunoapi-upload", "apiframe"] }, 200, origin, allowedOrigins);
    }

    if (request.method === "OPTIONS") {
      if (!allowedOrigins.has(origin)) return jsonResponse({ error: "Origin tidak diizinkan." }, 403, origin, allowedOrigins);
      return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
    }
    if (!allowedOrigins.has(origin)) {
      return jsonResponse({ error: "Origin tidak diizinkan." }, 403, origin, allowedOrigins);
    }

    if (path === APIFRAME_PATH) return handleApiframe(request, origin, allowedOrigins);
    const upstreamUrl = UPLOAD_UPSTREAMS[path];
    if (upstreamUrl) return handleUpload(request, upstreamUrl, origin, allowedOrigins);
    return jsonResponse({ error: "Rute tidak dikenal." }, 404, origin, allowedOrigins);
  },
};
