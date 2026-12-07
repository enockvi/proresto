// Proresto : synchronisation par restaurant (Cloudflare Pages Function).
// Liaison KV requise : PROREST. Une entrée par restaurant, clé "r:<CODE>".

import { isBlocked, recordFailure, RATE_LIMIT_MESSAGE } from '../../lib/security.js';

const MAX_DEVICES = 2;
const CODE_RE = /^PR-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const DEV_RE = /^[a-z0-9]{8,40}$/i;
const MAX_BYTES = 8 * 1024 * 1024;
const SCOPE = 'sync';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
const fail = (error, message, status) => json({ ok: false, error, message }, status);
const success = (rec) =>
  json({ ok: true, name: rec.name, addr: rec.addr, exp: rec.exp, version: rec.version || 0, data: rec.data || null });

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail('bad', 'Requête invalide.', 400);
  }

  if (await isBlocked(env.PROREST, SCOPE, request)) {
    return fail('rate', RATE_LIMIT_MESSAGE, 429);
  }

  const code = String(body.code || '').toUpperCase().trim();
  const dev = String(body.dev || '');
  if (!CODE_RE.test(code)) {
    await recordFailure(env.PROREST, SCOPE, request);
    return fail('code', 'Code de synchronisation invalide.', 400);
  }
  if (!DEV_RE.test(dev)) return fail('bad', 'Appareil non reconnu. Rechargez la page.', 400);

  const key = 'r:' + code;
  const raw = await env.PROREST.get(key);
  if (!raw) {
    await recordFailure(env.PROREST, SCOPE, request);
    return fail('code', 'Code de synchronisation inconnu. Vérifiez-le ou contactez Proresto.', 404);
  }
  const rec = JSON.parse(raw);
  rec.devices = rec.devices || [];
  const linked = rec.devices.some((d) => d.id === dev);
  const unlinked = () =>
    fail('device', 'Cet appareil n’est plus relié à ce restaurant. Entrez le code de synchronisation pour le relier à nouveau.', 403);

  switch (body.action) {
    case 'activate': {
      if (!linked) {
        if (rec.devices.length >= MAX_DEVICES) {
          return fail('limit', 'Limite atteinte : 2 appareils sont déjà reliés à ce restaurant. Contactez Proresto pour en libérer un.', 403);
        }
        rec.devices.push({ id: dev, name: String(body.devName || 'Appareil').slice(0, 60), added: Date.now() });
        await env.PROREST.put(key, JSON.stringify(rec));
      }
      return success(rec);
    }
    case 'pull':
      if (!linked) return unlinked();
      return success(rec);
    case 'push': {
      if (!linked) return unlinked();
      if (!body.data || typeof body.data !== 'object') return fail('bad', 'Données manquantes.', 400);
      if (JSON.stringify(body.data).length > MAX_BYTES) return fail('size', 'Données trop volumineuses.', 413);
      rec.data = body.data;
      rec.version = (rec.version || 0) + 1;
      rec.updated = Date.now();
      await env.PROREST.put(key, JSON.stringify(rec));
      return json({ ok: true, version: rec.version });
    }
    default:
      return fail('bad', 'Action inconnue.', 400);
  }
}
