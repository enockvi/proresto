import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as adminPost } from '../functions/api/admin.js';
import { MAX_FAILURES } from '../lib/security.js';
import { makeEnv, post, TEST_PASSWORD } from './helpers.js';

const CODE = 'PR-ABCD-2345';

test('refuse un mauvais mot de passe avec 401', async () => {
  const res = await post(adminPost, { pw: 'faux', action: 'check' }, { env: makeEnv() });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).ok, false);
});

test('refuse tout accès si ADMIN_PASSWORD n’est pas configuré', async () => {
  const env = makeEnv({ ADMIN_PASSWORD: undefined });
  const res = await post(adminPost, { pw: '', action: 'check' }, { env });
  assert.equal(res.status, 401);
});

test('accepte le bon mot de passe', async () => {
  const res = await post(adminPost, { pw: TEST_PASSWORD, action: 'check' }, { env: makeEnv() });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test('crée un restaurant puis le liste avec ses appareils', async () => {
  const env = makeEnv();
  const exp = Date.now() + 86_400_000;
  const created = await post(adminPost, { pw: TEST_PASSWORD, action: 'create', code: CODE, name: 'Chez Awa', addr: 'Porto-Novo', exp, months: 1 }, { env });
  assert.equal((await created.json()).ok, true);

  const listed = await (await post(adminPost, { pw: TEST_PASSWORD, action: 'list' }, { env })).json();
  assert.equal(listed.restos.length, 1);
  assert.equal(listed.restos[0].key, CODE);
  assert.equal(listed.restos[0].name, 'Chez Awa');
  assert.deepEqual(listed.restos[0].devices, []);
});

test('refuse la création d’un code déjà existant', async () => {
  const env = makeEnv();
  const body = { pw: TEST_PASSWORD, action: 'create', code: CODE, name: 'Chez Awa', addr: 'Porto-Novo', exp: Date.now() + 1000, months: 1 };
  await post(adminPost, body, { env });
  const again = await post(adminPost, body, { env });
  assert.equal(again.status, 409);
});

test('bloque l’admin (429) après trop d’échecs, même avec le bon mot de passe', async () => {
  const env = makeEnv();
  for (let i = 0; i < MAX_FAILURES; i++) {
    const res = await post(adminPost, { pw: 'essai-' + i, action: 'check' }, { env, ip: '198.51.100.50' });
    assert.equal(res.status, 401);
  }
  const blocked = await post(adminPost, { pw: TEST_PASSWORD, action: 'check' }, { env, ip: '198.51.100.50' });
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).message, /Trop de tentatives/);

  const other = await post(adminPost, { pw: TEST_PASSWORD, action: 'check' }, { env, ip: '198.51.100.51' });
  assert.equal(other.status, 200, 'une autre adresse n’est pas touchée');
});
