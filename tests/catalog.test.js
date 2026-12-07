import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet as catGet, onRequestPost as catPost } from '../functions/api/catalog.js';
import { MAX_FAILURES } from '../lib/security.js';
import { makeEnv, get, post, TEST_PASSWORD } from './helpers.js';

const CATALOG = { categories: [{ id: 'plats' }], meals: [{ id: 'm1', name: 'Riz sauce' }], ingredients: [{ id: 'i1', name: 'Riz' }] };
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('la lecture du catalogue est publique et renvoie null tant qu’il est vide', async () => {
  const res = await get(catGet, { env: makeEnv() });
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.cat, null);
  assert.deepEqual(j.photos, {});
});

test('l’écriture du catalogue exige le mot de passe admin', async () => {
  const res = await post(catPost, { pw: 'mauvais', action: 'cat', cat: CATALOG }, { env: makeEnv() });
  assert.equal(res.status, 401);
});

test('le catalogue enregistré avec le bon mot de passe est relu publiquement', async () => {
  const env = makeEnv();
  const saved = await post(catPost, { pw: TEST_PASSWORD, action: 'cat', cat: CATALOG }, { env });
  assert.equal((await saved.json()).ok, true);
  const j = await (await get(catGet, { env })).json();
  assert.deepEqual(j.cat, CATALOG);
});

test('refuse un catalogue mal structuré', async () => {
  const res = await post(catPost, { pw: TEST_PASSWORD, action: 'cat', cat: { meals: 'pas une liste' } }, { env: makeEnv() });
  assert.equal(res.status, 400);
});

test('n’accepte que les images data:image et ignore les identifiants invalides', async () => {
  const env = makeEnv();
  const ok = await post(catPost, { pw: TEST_PASSWORD, action: 'photos', photos: { m1: PNG, 'mauvais id !': PNG } }, { env });
  assert.equal((await ok.json()).ok, true);
  const j = await (await get(catGet, { env })).json();
  assert.deepEqual(j.photos, { m1: PNG });

  const bad = await post(catPost, { pw: TEST_PASSWORD, action: 'photos', photos: { m2: 'https://exemple.test/x.png' } }, { env });
  assert.equal(bad.status, 400);
});

test('bloque l’écriture après trop d’échecs (budget partagé avec l’admin)', async () => {
  const env = makeEnv();
  for (let i = 0; i < MAX_FAILURES; i++) {
    await post(catPost, { pw: 'x' + i, action: 'cat', cat: CATALOG }, { env, ip: '198.51.100.77' });
  }
  const res = await post(catPost, { pw: TEST_PASSWORD, action: 'cat', cat: CATALOG }, { env, ip: '198.51.100.77' });
  assert.equal(res.status, 429);
});
