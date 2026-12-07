import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked, recordFailure, safeEqual, clientIp, MAX_FAILURES, WINDOW_SEC } from '../lib/security.js';
import { memoryKV } from './helpers.js';

const req = (ip) => new Request('https://proresto.test/', { headers: ip ? { 'CF-Connecting-IP': ip } : {} });

test('safeEqual compare les chaînes exactement', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual(undefined, 'abc'), false);
  assert.equal(safeEqual('abc', undefined), false);
  assert.equal(safeEqual(12345, 12345), false, 'seules les chaînes sont acceptées');
});

test('clientIp lit CF-Connecting-IP et tombe sur une valeur par défaut', () => {
  assert.equal(clientIp(req('198.51.100.7')), '198.51.100.7');
  assert.equal(clientIp(req(null)), 'inconnu');
});

test('une adresse est bloquée après MAX_FAILURES échecs dans la fenêtre', async () => {
  const kv = memoryKV();
  const now = 1_000_000_000_000;
  for (let i = 0; i < MAX_FAILURES - 1; i++) await recordFailure(kv, 'admin', req('192.0.2.1'), now);
  assert.equal(await isBlocked(kv, 'admin', req('192.0.2.1'), now), false);
  await recordFailure(kv, 'admin', req('192.0.2.1'), now);
  assert.equal(await isBlocked(kv, 'admin', req('192.0.2.1'), now), true);
});

test('les échecs ne bloquent ni une autre adresse ni un autre domaine', async () => {
  const kv = memoryKV();
  const now = 1_000_000_000_000;
  for (let i = 0; i < MAX_FAILURES; i++) await recordFailure(kv, 'admin', req('192.0.2.1'), now);
  assert.equal(await isBlocked(kv, 'admin', req('192.0.2.2'), now), false);
  assert.equal(await isBlocked(kv, 'sync', req('192.0.2.1'), now), false);
});

test('le compteur repart à zéro à la fenêtre suivante', async () => {
  const kv = memoryKV();
  const now = 1_000_000_000_000;
  for (let i = 0; i < MAX_FAILURES; i++) await recordFailure(kv, 'sync', req('192.0.2.9'), now);
  assert.equal(await isBlocked(kv, 'sync', req('192.0.2.9'), now), true);
  const later = now + WINDOW_SEC * 1000;
  assert.equal(await isBlocked(kv, 'sync', req('192.0.2.9'), later), false);
});
