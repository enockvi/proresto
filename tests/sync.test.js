import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost as syncPost } from '../functions/api/sync.js';
import { onRequestPost as adminPost } from '../functions/api/admin.js';
import { MAX_FAILURES } from '../lib/security.js';
import { makeEnv, post, TEST_PASSWORD } from './helpers.js';

const CODE = 'PR-WXYZ-4567';
const DEV1 = 'device0001';
const DEV2 = 'device0002';
const DEV3 = 'device0003';

async function setupResto() {
  const env = makeEnv();
  await post(adminPost, { pw: TEST_PASSWORD, action: 'create', code: CODE, name: 'Maquis Test', addr: 'Cotonou', exp: Date.now() + 86_400_000, months: 1 }, { env, ip: '10.0.0.1' });
  return env;
}

test('active jusqu’à 2 appareils, refuse le 3e', async () => {
  const env = await setupResto();
  const a1 = await post(syncPost, { code: CODE, dev: DEV1, action: 'activate', devName: 'Tel 1' }, { env, ip: '10.1.0.1' });
  const a2 = await post(syncPost, { code: CODE, dev: DEV2, action: 'activate', devName: 'Tel 2' }, { env, ip: '10.1.0.2' });
  const a3 = await post(syncPost, { code: CODE, dev: DEV3, action: 'activate', devName: 'Tel 3' }, { env, ip: '10.1.0.3' });
  assert.equal((await a1.json()).ok, true);
  assert.equal((await a2.json()).ok, true);
  assert.equal(a3.status, 403);
  assert.equal((await a3.json()).error, 'limit');
});

test('pull et push exigent un appareil relié, puis versionnent les données', async () => {
  const env = await setupResto();
  await post(syncPost, { code: CODE, dev: DEV1, action: 'activate' }, { env, ip: '10.2.0.1' });

  const stranger = await post(syncPost, { code: CODE, dev: DEV3, action: 'pull' }, { env, ip: '10.2.0.3' });
  assert.equal(stranger.status, 403);

  const pushed = await (await post(syncPost, { code: CODE, dev: DEV1, action: 'push', data: { sales: [1, 2] } }, { env, ip: '10.2.0.1' })).json();
  assert.equal(pushed.ok, true);
  assert.equal(pushed.version, 1);

  const pulled = await (await post(syncPost, { code: CODE, dev: DEV1, action: 'pull' }, { env, ip: '10.2.0.1' })).json();
  assert.deepEqual(pulled.data, { sales: [1, 2] });
  assert.equal(pulled.version, 1);
});

test('code de synchronisation mal formé : 400 et échec compté', async () => {
  const env = await setupResto();
  const res = await post(syncPost, { code: 'n-importe-quoi', dev: DEV1, action: 'pull' }, { env, ip: '10.3.0.1' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'code');
});

test('bloque (429) une adresse qui devine des codes, même pour un code valide', async () => {
  const env = await setupResto();
  const guessIp = '10.4.0.99';
  for (let i = 0; i < MAX_FAILURES; i++) {
    const res = await post(syncPost, { code: 'PR-AAAA-2222', dev: DEV1, action: 'pull' }, { env, ip: guessIp });
    assert.equal(res.status, 404);
  }
  const blocked = await post(syncPost, { code: CODE, dev: DEV1, action: 'pull' }, { env, ip: guessIp });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, 'rate');

  const legit = await post(syncPost, { code: CODE, dev: DEV1, action: 'activate' }, { env, ip: '10.4.0.1' });
  assert.equal(legit.status, 200, 'les autres restaurants et adresses restent accessibles');
});

test('les requêtes valides ne consomment pas le compteur d’échecs', async () => {
  const env = await setupResto();
  await post(syncPost, { code: CODE, dev: DEV1, action: 'activate' }, { env, ip: '10.5.0.1' });
  for (let i = 0; i < MAX_FAILURES + 5; i++) {
    const res = await post(syncPost, { code: CODE, dev: DEV1, action: 'pull' }, { env, ip: '10.5.0.1' });
    assert.equal(res.status, 200);
  }
});
