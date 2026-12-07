// Proresto : outils de sécurité partagés par les fonctions Pages.
//
// Limitation de débit : on compte les ÉCHECS (mauvais mot de passe, code de synchronisation inconnu)
// par adresse IP et par fenêtre de temps, dans le KV "PROREST". Au-delà de MAX_FAILURES échecs
// dans la fenêtre, la même adresse reçoit une réponse 429 jusqu'à la fenêtre suivante.
//
// Seuls les échecs sont écrits dans le KV : les requêtes légitimes ne coûtent que des lectures,
// ce qui reste dans le quota gratuit de Cloudflare KV.
//
// Limite connue : le KV n'est pas transactionnel. Sous forte charge, quelques essais de plus
// que MAX_FAILURES peuvent passer. C'est suffisant pour freiner le devinage, pas pour une garantie stricte.

export const WINDOW_SEC = 15 * 60; // fenêtre de 15 minutes
export const MAX_FAILURES = 10; // échecs autorisés par fenêtre, par adresse et par domaine

export const RATE_LIMIT_MESSAGE = 'Trop de tentatives. Réessayez dans quelques minutes.';

// Adresse IP du client. Cloudflare la transmet dans CF-Connecting-IP.
export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'inconnu';
}

function bucketKey(scope, ip, now) {
  const window = Math.floor(now / 1000 / WINDOW_SEC);
  return `rl:${scope}:${ip}:${window}`;
}

// true si cette adresse a déjà trop échoué dans la fenêtre courante.
export async function isBlocked(kv, scope, request, now = Date.now()) {
  const n = Number(await kv.get(bucketKey(scope, clientIp(request), now))) || 0;
  return n >= MAX_FAILURES;
}

// Enregistre un échec pour cette adresse.
export async function recordFailure(kv, scope, request, now = Date.now()) {
  const key = bucketKey(scope, clientIp(request), now);
  const n = Number(await kv.get(key)) || 0;
  await kv.put(key, String(n + 1), { expirationTtl: 2 * WINDOW_SEC });
}

// Comparaison de chaînes en temps constant (ne dépend pas de la position du premier caractère faux).
export function safeEqual(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) {
    diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
