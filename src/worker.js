/**
 * Asian Elite Hotel School — edge worker
 *
 * Serves the static site and handles the two forms. Every submission is
 * written to KV first and only then fanned out to email, so an enquiry is
 * never lost because a downstream notifier was down or unconfigured.
 */

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), interest-cohort=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "script-src 'self'",
    "connect-src 'self'",
    "frame-src https://www.openstreetmap.org",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests'
  ].join('; ')
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });

/* ---------- validation ---------- */

const trim = (v, max) => String(v ?? '').trim().slice(0, max);
const isEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v);
const isPhone = (v) => /^(?:\+94|0)\d{9}$/.test(v.replace(/[\s\-()]/g, ''));

const FIELD_LIMITS = {
  name: 120, nic: 40, dob: 20, gender: 40, phone: 40, email: 160, address: 300,
  course: 80, schedule: 60, education: 60, experience: 60, source: 60,
  notes: 2000, message: 2000, declaration: 10, marketing: 10
};

function clean(raw, keys) {
  const out = {};
  for (const key of keys) out[key] = trim(raw[key], FIELD_LIMITS[key] ?? 200);
  return out;
}

function validate(data, required) {
  const errors = [];
  for (const key of required) {
    if (!data[key]) errors.push(`${key} is required`);
  }
  if (data.email && !isEmail(data.email)) errors.push('email is not valid');
  if (data.phone && !isPhone(data.phone)) errors.push('phone is not a valid Sri Lankan number');
  return errors;
}

/* ---------- reference + rate limit ---------- */

function makeRef(prefix) {
  const now = new Date();
  const stamp =
    String(now.getUTCFullYear()).slice(2) +
    String(now.getUTCMonth() + 1).padStart(2, '0') +
    String(now.getUTCDate()).padStart(2, '0');
  const bytes = crypto.getRandomValues(new Uint8Array(3));
  const tail = [...bytes].map((b) => b.toString(36).toUpperCase().padStart(2, '0')).join('').slice(0, 4);
  return `${prefix}-${stamp}-${tail}`;
}

async function rateLimited(env, ip) {
  if (!env.SUBMISSIONS) return false;
  const key = `rl:${ip}:${Math.floor(Date.now() / 3_600_000)}`;
  const count = Number((await env.SUBMISSIONS.get(key)) || 0);
  if (count >= 8) return true;
  await env.SUBMISSIONS.put(key, String(count + 1), { expirationTtl: 3600 });
  return false;
}

/* ---------- notification (best effort, never blocks the reply) ---------- */

async function notify(env, kind, ref, data) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) return;

  const lines = Object.entries(data)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'Asian Elite Website <onboarding@resend.dev>',
        to: [env.NOTIFY_EMAIL],
        subject: `${kind} — ${ref}${data.name ? ` — ${data.name}` : ''}`,
        text: `Reference: ${ref}\n\n${lines}\n`
      })
    });
  } catch (err) {
    console.error('notify failed', err);
  }
}

/* ---------- handlers ---------- */

async function handleSubmission(request, env, ctx, config) {
  let raw;
  try {
    raw = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }

  // Honeypot — silently accept so a bot does not learn it was caught
  if (trim(raw.website, 200)) {
    return json({ ok: true, ref: makeRef(config.prefix) });
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await rateLimited(env, ip)) {
    return json({ ok: false, error: 'Too many submissions. Please call 077 730 5244.' }, 429);
  }

  const data = clean(raw, config.fields);
  const errors = validate(data, config.required);
  if (errors.length) {
    return json({ ok: false, error: errors[0] }, 422);
  }

  const ref = makeRef(config.prefix);
  const record = {
    ref,
    kind: config.kind,
    received: new Date().toISOString(),
    ip,
    country: request.headers.get('CF-IPCountry') || null,
    userAgent: request.headers.get('User-Agent')?.slice(0, 300) || null,
    data
  };

  if (!env.SUBMISSIONS) {
    // No store bound means we cannot promise the enquiry was kept.
    return json({ ok: false, error: 'Submissions are not configured yet.' }, 503);
  }

  await env.SUBMISSIONS.put(`${config.kind}:${record.received}:${ref}`, JSON.stringify(record));
  ctx.waitUntil(notify(env, config.subject, ref, data));

  return json({ ok: true, ref });
}

async function handleList(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!env.SUBMISSIONS) return json({ ok: false, error: 'No store bound' }, 503);

  const url = new URL(request.url);
  const prefix = url.searchParams.get('kind') ? `${url.searchParams.get('kind')}:` : '';
  const list = await env.SUBMISSIONS.list({ prefix, limit: 200 });

  const items = await Promise.all(
    list.keys
      .filter((k) => !k.name.startsWith('rl:'))
      .map(async (k) => JSON.parse((await env.SUBMISSIONS.get(k.name)) || 'null'))
  );

  return json({ ok: true, count: items.length, items: items.filter(Boolean).reverse() });
}

/* ---------- entry ---------- */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/enquiry' && request.method === 'POST') {
        return handleSubmission(request, env, ctx, {
          kind: 'enquiry',
          prefix: 'AE-E',
          subject: 'Website enquiry',
          fields: ['name', 'phone', 'email', 'course', 'message'],
          required: ['name', 'phone', 'message']
        });
      }

      if (url.pathname === '/api/register' && request.method === 'POST') {
        return handleSubmission(request, env, ctx, {
          kind: 'registration',
          prefix: 'AE-R',
          subject: 'Student registration',
          fields: [
            'name', 'nic', 'dob', 'gender', 'phone', 'email', 'address',
            'course', 'schedule', 'education', 'experience', 'source', 'notes',
            'declaration', 'marketing'
          ],
          required: ['name', 'nic', 'dob', 'phone', 'address', 'course', 'education', 'declaration']
        });
      }

      if (url.pathname === '/api/submissions' && request.method === 'GET') {
        return handleList(request, env);
      }

      return json({ ok: false, error: 'Not found' }, 404);
    }

    // html_handling is "none" so directory paths never resolve on their own.
    let assetRequest = request;
    if (url.pathname === '/' || url.pathname.endsWith('/')) {
      const rewritten = new URL(url);
      rewritten.pathname += 'index.html';
      assetRequest = new Request(rewritten, request);
    }

    // Static assets, with security headers layered on
    const response = await env.ASSETS.fetch(assetRequest);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
};
