// masroor.info – self-hosted visit & click analytics (Cloudflare Worker + D1)
//   POST /t            record an event (sent by track.js; no auth, validated)
//   GET  /stats?days=N  aggregated statistics (requires Authorization: Bearer <STATS_KEY>)
//   GET  /health        simple check

const DEFAULT_ORIGINS = 'https://masroor.info,https://www.masroor.info,https://mmasroor.github.io';
const DEFAULT_TZ = 'America/New_York';
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|headless|lighthouse|pingdom|monitor|curl|wget|python|httpclient|axios|node-fetch/i;
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const TYPES = new Set(['pageview', 'click', 'engage']);
const DIMENSIONS = {
  countries: 'country', browsers: 'browser', systems: 'os', devices: 'device',
  languages: 'lang', screens: 'screen', referrers: 'ref',
  utm_sources: 'utm_source', utm_mediums: 'utm_medium', utm_campaigns: 'utm_campaign', paths: 'path',
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const headers = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return empty(204, headers);
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';

    try {
      if (url.pathname === '/t' && req.method === 'POST') {
        const body = await req.text();
        // Only accept events sent by browsers on our own sites, and drop floods
        if (isAllowedOrigin(req, env) && !flooded(ip)) ctx.waitUntil(record(req, env, body).catch(() => {}));
        return empty(204, headers);
      }
      if (url.pathname === '/stats' && req.method === 'GET') {
        await ensureAuthTable(env);
        const h = await ipHash(ip, env);
        if (await lockedOut(env, h)) return json({ error: 'too many attempts, try again in 15 minutes' }, 429, { ...headers, 'Retry-After': '900' });
        if (!authorized(req, env)) {
          await recordFail(env, h);
          await new Promise(r => setTimeout(r, 800));   // slow down guessing
          return json({ error: 'unauthorized' }, 401, headers);
        }
        return json(await stats(env, url), 200, { ...headers, 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/health') return json({ ok: true }, 200, headers);
      return json({ error: 'not found' }, 404, headers);
    } catch (e) {
      return json({ error: 'server error' }, 500, headers);
    }
  },
};

// ---------- helpers ----------
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};
function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, ...SECURITY_HEADERS, 'Content-Type': 'application/json' } });
}
function empty(status, headers) {
  return new Response(null, { status, headers: { ...headers, ...SECURITY_HEADERS } });
}
function isAllowedOrigin(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
  return allowed.includes(origin) || /^https:\/\/([a-z0-9-]+\.)?masroor\.info$/.test(origin);
}

// ---------- abuse protection ----------
// Event flood limit (per client IP, per Worker instance): 120 events / minute
const floods = new Map();
function flooded(ip) {
  const now = Date.now(), w = floods.get(ip);
  if (!w || now - w.t > 60000) { floods.set(ip, { t: now, n: 1 }); if (floods.size > 5000) floods.clear(); return false; }
  return ++w.n > 120;
}
// Password guessing: 5 wrong attempts per IP in 15 minutes -> locked out for 15 minutes (stored in D1, IPs are hashed)
const LOCK_WINDOW = 15 * 60 * 1000, MAX_FAILS = 5;
async function ipHash(ip, env) {
  const data = new TextEncoder().encode('masroor-stats:' + ip + ':' + (env.STATS_KEY || '').length);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function ensureAuthTable(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS auth_fail (ip TEXT NOT NULL, ts INTEGER NOT NULL)').run();
}
async function lockedOut(env, h) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_fail WHERE ip = ? AND ts > ?').bind(h, Date.now() - LOCK_WINDOW).first();
  return (r?.n || 0) >= MAX_FAILS;
}
async function recordFail(env, h) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO auth_fail (ip, ts) VALUES (?, ?)').bind(h, Date.now()),
    env.DB.prepare('DELETE FROM auth_fail WHERE ts < ?').bind(Date.now() - 24 * 3600 * 1000),
  ]);
}

function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function authorized(req, env) {
  const key = env.STATS_KEY || '';
  const got = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!key || got.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

function parseUA(ua) {
  let browser = 'Other', os = 'Other', device = 'desktop';
  if (/FBAN|FBAV/.test(ua)) browser = 'Facebook app';
  else if (/Instagram/.test(ua)) browser = 'Instagram app';
  else if (/LinkedInApp/.test(ua)) browser = 'LinkedIn app';
  else if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/.test(ua)) browser = 'Samsung Internet';
  else if (/CriOS|Chrome\//.test(ua)) browser = 'Chrome';
  else if (/FxiOS|Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = 'Safari';

  if (/Windows NT/.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'tablet';
  else if (/Mobi|iPhone|iPod/.test(ua)) device = 'mobile';
  return { browser, os, device };
}

function refHost(ref, ownHost) {
  if (!ref) return null;
  try {
    const u = new URL(ref);
    if (u.protocol === 'android-app:') return u.host;                // e.g. com.linkedin.android
    const host = u.hostname.replace(/^www\./, '');
    if (!host || host === ownHost.replace(/^www\./, '')) return null;  // internal navigation
    if (/(^|\.)masroor\.info$|mmasroor\.github\.io$/.test(host)) return null;
    return host.slice(0, 100);
  } catch { return null; }
}

function localParts(ts, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ts));
  const get = t => parts.find(p => p.type === t)?.value;
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: parseInt(get('hour'), 10) % 24 };
}

// ---------- collect ----------
async function record(req, env, text) {
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua)) return;
  if (!text || text.length > 4000) return;
  let d; try { d = JSON.parse(text); } catch { return; }
  if (!d || !TYPES.has(d.t)) return;

  const name = d.t === 'click' ? clip(d.n, 40) : null;
  if (d.t === 'click' && !(name && NAME_RE.test(name))) return;
  const dur = d.t === 'engage' ? Math.max(0, Math.min(3600000, parseInt(d.d, 10) || 0)) : null;

  const cf = req.cf || {};
  const ts = Date.now();
  const { day, hour } = localParts(ts, env.TIMEZONE || DEFAULT_TZ);
  const { browser, os, device } = parseUA(ua);
  let ownHost = '';
  try { ownHost = new URL(req.headers.get('Origin') || '').hostname; } catch {}
  const lat = parseFloat(cf.latitude), lon = parseFloat(cf.longitude);

  await env.DB.prepare(
    `INSERT INTO events (ts, day, hour, type, name, path, ref, utm_source, utm_medium, utm_campaign,
       country, region, city, lat, lon, browser, os, device, lang, screen, dur, vid, sid)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    ts, day, hour, d.t, name, clip(d.p, 200), refHost(d.r, ownHost),
    clip(d.us, 60)?.toLowerCase() ?? null, clip(d.um, 60)?.toLowerCase() ?? null, clip(d.uc, 80),
    clip(cf.country, 2), clip(cf.region, 80), clip(cf.city, 80),
    Number.isFinite(lat) ? Math.round(lat * 100) / 100 : null,
    Number.isFinite(lon) ? Math.round(lon * 100) / 100 : null,
    browser, os, device, clip(d.l, 20), clip(d.s, 20), dur, clip(d.v, 64), clip(d.ss, 64),
  ).run();
}

// ---------- report ----------
async function stats(env, url) {
  const days = Math.max(1, Math.min(3650, parseInt(url.searchParams.get('days'), 10) || 30));
  const since = Date.now() - days * 86400000;
  const db = env.DB;
  const q = (sql, ...args) => db.prepare(sql).bind(since, ...args);

  const dimQueries = Object.entries(DIMENSIONS).map(([, col]) => q(
    `SELECT COALESCE(NULLIF(${col}, ''), '') AS k, COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors
       FROM events WHERE ts >= ? AND type = 'pageview' GROUP BY k ORDER BY views DESC LIMIT 30`));

  const results = await db.batch([
    q(`SELECT SUM(type='pageview') AS pageviews,
              COUNT(DISTINCT CASE WHEN type='pageview' THEN vid END) AS visitors,
              COUNT(DISTINCT CASE WHEN type='pageview' THEN sid END) AS sessions,
              SUM(type='click') AS clicks,
              COUNT(DISTINCT CASE WHEN type='click' THEN vid END) AS clickers
         FROM events WHERE ts >= ?`),
    q(`SELECT AVG(m) AS avg_ms, COUNT(*) AS n FROM
         (SELECT sid, MAX(dur) AS m FROM events WHERE ts >= ? AND type='engage' AND dur > 0 GROUP BY sid)`),
    q(`SELECT SUM(first >= ?1) AS new_visitors, SUM(first < ?1) AS returning_visitors FROM
         (SELECT vid, MIN(ts) AS first FROM events
           WHERE vid IN (SELECT DISTINCT vid FROM events WHERE ts >= ?1 AND type='pageview') GROUP BY vid)`),
    q(`SELECT day, SUM(type='pageview') AS pageviews,
              COUNT(DISTINCT CASE WHEN type='pageview' THEN vid END) AS visitors,
              SUM(type='click') AS clicks
         FROM events WHERE ts >= ? GROUP BY day ORDER BY day`),
    q(`SELECT hour, COUNT(*) AS views FROM events WHERE ts >= ? AND type='pageview' GROUP BY hour ORDER BY hour`),
    q(`SELECT name, COUNT(*) AS clicks, COUNT(DISTINCT vid) AS visitors
         FROM events WHERE ts >= ? AND type='click' GROUP BY name ORDER BY clicks DESC`),
    q(`SELECT COALESCE(country,'') AS country, COALESCE(region,'') AS region, COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors
         FROM events WHERE ts >= ? AND type='pageview' GROUP BY country, region ORDER BY views DESC LIMIT 40`),
    q(`SELECT COALESCE(city,'') AS city, COALESCE(region,'') AS region, COALESCE(country,'') AS country,
              ROUND(AVG(lat),2) AS lat, ROUND(AVG(lon),2) AS lon, COUNT(*) AS views, COUNT(DISTINCT vid) AS visitors
         FROM events WHERE ts >= ? AND type='pageview' GROUP BY city, region, country ORDER BY views DESC LIMIT 200`),
    q(`SELECT ts, type, name, country, region, city, device, browser, os, ref, utm_source
         FROM events WHERE ts >= ? AND type IN ('pageview','click') ORDER BY ts DESC LIMIT 60`),
    ...dimQueries,
  ]);

  const rows = i => results[i].results || [];
  const t = rows(0)[0] || {};
  const pageviews = t.pageviews || 0, clicks = t.clicks || 0, visitors = t.visitors || 0;
  const dims = {};
  Object.keys(DIMENSIONS).forEach((k, i) => { dims[k] = rows(9 + i); });

  return {
    range_days: days,
    generated_at: new Date().toISOString(),
    timezone: env.TIMEZONE || DEFAULT_TZ,
    totals: {
      pageviews, visitors, sessions: t.sessions || 0, clicks,
      clickers: t.clickers || 0,
      click_through_rate: visitors ? (t.clickers || 0) / visitors : 0,
      clicks_per_view: pageviews ? clicks / pageviews : 0,
      avg_engaged_seconds: rows(1)[0]?.avg_ms ? Math.round(rows(1)[0].avg_ms / 1000) : 0,
      new_visitors: rows(2)[0]?.new_visitors || 0,
      returning_visitors: rows(2)[0]?.returning_visitors || 0,
    },
    daily: rows(3),
    hourly: rows(4),
    clicks: rows(5),
    regions: rows(6),
    cities: rows(7),
    recent: rows(8),
    ...dims,
  };
}
