// Outils de test : KV en mémoire et requêtes POST simulées (aucune dépendance externe).

// Mot de passe factice, utilisé uniquement pendant les tests. Le vrai mot de passe admin
// ne doit jamais figurer dans ce dépôt public : il est fourni par l'environnement.
export const TEST_PASSWORD = 'mot-de-passe-de-test-ne-pas-utiliser';

export function memoryKV() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

export function makeEnv(overrides = {}) {
  return { PROREST: memoryKV(), ADMIN_PASSWORD: TEST_PASSWORD, ...overrides };
}

// Envoie une requête POST JSON à un handler Pages Function et renvoie la Response.
export function post(handler, body, { env, ip = '203.0.113.10', path = '/api/test' } = {}) {
  const request = new Request('https://proresto.test' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return handler({ request, env });
}

export function get(handler, { env } = {}) {
  const request = new Request('https://proresto.test/api/catalog', { method: 'GET' });
  return handler({ request, env });
}
