// Vérifications des fichiers statiques et de configuration, pour un dépôt public.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (f) => readFile(new URL('../' + f, import.meta.url), 'utf8');

test('l’application n’affiche plus d’indice sur le mot de passe', async () => {
  const html = await read('index.html');
  assert.equal(html.includes('mot de passe est'), false);
  assert.equal(/proresto<\/b>/.test(html), false);
});

test('wrangler.toml ne contient aucun mot de passe', async () => {
  const toml = await read('wrangler.toml');
  assert.equal(/^\s*ADMIN_PASSWORD\s*=/m.test(toml), false, "aucune valeur affectée");
  assert.match(toml, /binding = "PROREST"/);
});

test('les en-têtes de sécurité sont définis', async () => {
  const headers = await read('_headers');
  assert.match(headers, /Content-Security-Policy:/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
});

test('toutes les routes d’écriture utilisent la limitation de débit', async () => {
  for (const f of ['functions/api/admin.js', 'functions/api/catalog.js', 'functions/api/sync.js']) {
    assert.match(await read(f), /isBlocked\(/, f);
    assert.match(await read(f), /recordFailure\(/, f);
  }
});

test('le fichier .gitignore protège les secrets locaux', async () => {
  const gi = await read('.gitignore');
  assert.match(gi, /^\.dev\.vars$/m);
  assert.match(gi, /^node_modules\/$/m);
});
