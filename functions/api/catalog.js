// Proresto : catalogue officiel et photos des repas (Cloudflare Pages Function).
// GET : lecture publique par les restaurants. POST : écriture réservée à l'admin (ADMIN_PASSWORD).
// Liaison KV requise : PROREST. Clés : "catalog" (JSON du catalogue) et "photos" (map id -> data URL).

import { isBlocked, recordFailure, safeEqual, RATE_LIMIT_MESSAGE } from '../../lib/security.js';

const MAX_CAT_BYTES = 2 * 1024 * 1024;
const MAX_IMG_CHARS = 400 * 1024;
const ID_RE = /^[a-z0-9_-]{1,80}$/i;
const SCOPE = 'admin'; // même compteur que l'API admin : un seul budget d'essais par adresse

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function onRequestGet({ env }) {
  // Les valeurs stockées sont déjà du JSON valide : on les assemble sans les reparser.
  const cat = (await env.PROREST.get('catalog')) || 'null';
  const photos = (await env.PROREST.get('photos')) || '{}';
  return new Response(`{"ok":true,"cat":${cat},"photos":${photos}}`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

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

  switch (body.action) {
    case 'cat': {
      const c = body.cat;
      if (!c || !Array.isArray(c.meals) || !Array.isArray(c.ingredients) || !Array.isArray(c.categories)) {
        return json({ ok: false, message: 'Catalogue invalide.' }, 400);
      }
      const s = JSON.stringify(c);
      if (s.length > MAX_CAT_BYTES) return json({ ok: false, message: 'Catalogue trop volumineux.' }, 413);
      await env.PROREST.put('catalog', s);
      return json({ ok: true });
    }
    case 'photos': {
      const add = body.photos;
      if (!add || typeof add !== 'object') return json({ ok: false, message: 'Données manquantes.' }, 400);
      const cur = JSON.parse((await env.PROREST.get('photos')) || '{}');
      for (const [id, img] of Object.entries(add)) {
        if (!ID_RE.test(id)) continue;
        if (img === null) {
          delete cur[id];
        } else if (typeof img === 'string' && img.startsWith('data:image/') && img.length <= MAX_IMG_CHARS) {
          cur[id] = img;
        } else {
          return json({ ok: false, message: 'Image invalide ou trop lourde (400 Ko maximum).' }, 400);
        }
      }
      await env.PROREST.put('photos', JSON.stringify(cur));
      return json({ ok: true });
    }
    default:
      return json({ ok: false, message: 'Action inconnue.' }, 400);
  }
}
