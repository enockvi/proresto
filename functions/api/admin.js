// Proresto : API d'administration (liste, création, prolongation, libération d'appareils).
// Variable secrète requise : ADMIN_PASSWORD. Liaison KV requise : PROREST.

import { isBlocked, recordFailure, safeEqual, RATE_LIMIT_MESSAGE } from '../../lib/security.js';

const CODE_RE = /^PR-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const SCOPE = 'admin';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, message: 'Requête invalide.' }, 400);
  }

  if (await isBlocked(env.PROREST, SCOPE, request)) {
    return json({ ok: false, message: RATE_LIMIT_MESSAGE }, 429);
  }
  if (!env.ADMIN_PASSWORD || !safeEqual(body.pw, env.ADMIN_PASSWORD)) {
    await recordFailure(env.PROREST, SCOPE, request);
    return json({ ok: false, message: 'Mot de passe incorrect.' }, 401);
  }
  if (body.action === 'check') return json({ ok: true });

  if (body.action === 'list') {
    const listing = await env.PROREST.list({ prefix: 'r:' });
    const restos = [];
    for (const k of listing.keys) {
      const raw = await env.PROREST.get(k.name);
      if (!raw) continue;
      const r = JSON.parse(raw);
      restos.push({
        key: k.name.slice(2),
        name: r.name,
        addr: r.addr,
        months: r.months || 0,
        exp: r.exp,
        created: r.created,
        devices: (r.devices || []).map((d) => ({ name: d.name, added: d.added })),
      });
    }
    return json({ ok: true, restos });
  }

  const code = String(body.code || '').toUpperCase().trim();
  if (!CODE_RE.test(code)) return json({ ok: false, message: 'Code invalide.' }, 400);
  const key = 'r:' + code;
  const raw = await env.PROREST.get(key);

  switch (body.action) {
    case 'create': {
      if (raw) return json({ ok: false, message: 'Ce code existe déjà. Recommencez.' }, 409);
      const name = String(body.name || '').trim().slice(0, 120);
      const addr = String(body.addr || '').trim().slice(0, 200);
      const exp = Number(body.exp);
      if (name.length < 2 || addr.length < 2 || !(exp > 0)) {
        return json({ ok: false, message: 'Données incomplètes.' }, 400);
      }
      const months = Number(body.months) || 0;
      await env.PROREST.put(key, JSON.stringify({ name, addr, months, exp, created: Date.now(), devices: [], data: null, version: 0 }));
      return json({ ok: true });
    }
    case 'update': {
      if (!raw) return json({ ok: false, message: 'Restaurant introuvable.' }, 404);
      const rec = JSON.parse(raw);
      if (body.exp) rec.exp = Number(body.exp);
      if (body.months !== undefined) rec.months = Number(body.months) || 0;
      await env.PROREST.put(key, JSON.stringify(rec));
      return json({ ok: true });
    }
    case 'reset': {
      if (!raw) return json({ ok: false, message: 'Restaurant introuvable.' }, 404);
      const rec = JSON.parse(raw);
      rec.devices = [];
      await env.PROREST.put(key, JSON.stringify(rec));
      return json({ ok: true });
    }
    default:
      return json({ ok: false, message: 'Action inconnue.' }, 400);
  }
}
