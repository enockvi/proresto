# Proresto : guide de déploiement

Application de gestion de restaurant (caisse, ingrédients, tickets, bilan) avec synchronisation par restaurant. Espace admin sur `/#admin`.

**Ce dépôt est public. Aucun mot de passe, aucune clé ni aucun identifiant de compte ne doit y être commité.** Les secrets sont définis dans Cloudflare et dans GitHub (voir plus bas).

## Contenu
- `index.html` : l'application (caisse, ingrédients, tickets, bilan, espace admin)
- `functions/api/sync.js` : synchronisation par restaurant, limite de 2 appareils, restauration
- `functions/api/admin.js` : API admin (liste, création, prolongation, libération des appareils)
- `functions/api/catalog.js` : catalogue des repas, ingrédients et photos (lecture publique, écriture admin)
- `lib/security.js` : limitation de débit et comparaison sécurisée des mots de passe
- `tests/` : tests automatiques (`npm test`)
- `_headers` : en-têtes de sécurité (Content-Security-Policy, etc.)
- `wrangler.toml` : configuration Cloudflare Pages
- `.github/workflows/ci.yml` : tests à chaque push, déploiement sur `main`

## 1. Créer le stockage KV
Cloudflare Dashboard > Workers & Pages > KV > **Create a namespace** (nom : `proresto`).
Copiez son identifiant dans `wrangler.toml` (variable `id`).

## 2. Créer le projet Pages
Workers & Pages > **Create** > **Pages** > **Connect to Git** (ou **Upload assets**), nom du projet : `proresto`.
L'URL sera `https://proresto.pages.dev`.

En ligne de commande :
```
npm install
npx wrangler pages deploy . --project-name proresto
```

## 3. Configurer les liaisons et le mot de passe admin
Projet `proresto` > **Settings** > **Functions** :
- **KV namespace bindings** : variable `PROREST` -> le namespace `proresto`
- **Environment variables** (type **Secret**) : `ADMIN_PASSWORD` = le mot de passe admin

Le mot de passe admin n'est jamais écrit dans le dépôt. Pour le définir depuis la ligne de commande :
```
npx wrangler pages secret put ADMIN_PASSWORD --project-name proresto
```

Puis **Deployments** > **Retry deployment** (ou redéployez) pour appliquer.

## 4. Déploiement automatique (GitHub Actions)
Dans le dépôt GitHub : **Settings** > **Secrets and variables** > **Actions**, ajoutez :
- `CLOUDFLARE_API_TOKEN` : jeton Cloudflare avec le droit *Cloudflare Pages: Edit*
- `CLOUDFLARE_ACCOUNT_ID` : identifiant de compte Cloudflare
- `ADMIN_PASSWORD` (facultatif) : mis à jour sur Cloudflare à chaque déploiement

Chaque push sur `main` lance les tests puis, s'ils réussissent, le déploiement.

## 5. Tests
```
npm install
npm test
```
Les tests utilisent un stockage en mémoire et un mot de passe factice : ils ne touchent ni Cloudflare ni le vrai mot de passe.

## 6. Tester l'application
1. Ouvrez `https://proresto.pages.dev/#admin`, connectez-vous, créez un abonnement.
2. Copiez le lien ou le code `PR-XXXX-XXXX` affiché.
3. Ouvrez le lien sur le téléphone 1 : l'application s'active.
4. Sur le téléphone 2, entrez le même code : les données reviennent.
5. Sur un téléphone 3, le code est refusé (limite de 2 appareils).
6. Dans l'admin, **Libérer appareils** permet de relier de nouveaux téléphones.

## Sécurité
- **Limitation de débit** : après 10 échecs (mauvais mot de passe admin, code de synchronisation inconnu) par adresse IP et par quart d'heure, l'adresse reçoit une réponse 429 jusqu'à la fenêtre suivante. Réglable dans `lib/security.js` (`MAX_FAILURES`, `WINDOW_SEC`).
- **Comparaison en temps constant** des mots de passe.
- **En-têtes** : CSP, `X-Frame-Options: DENY`, `nosniff` (fichier `_headers`).
- Vous pouvez en plus ajouter une règle WAF (Security > WAF > Rate limiting) sur `/api/*`.

## Fonctionnement
- Le code de synchronisation est unique par restaurant. Il identifie le restaurant sur le serveur.
- Un appareil est identifié par un identifiant stocké dans son navigateur. Vider les données du navigateur compte comme un nouvel appareil.
- Ventes, achats, réglages des prix et des plats sont envoyés au serveur après chaque modification, et rechargés au démarrage.
- Un appareil retiré (libération par l'admin) revient à l'écran d'activation, et ses données locales sont effacées. Elles restent sur le serveur.

## Limites connues avant une mise à l'échelle
- La modification du catalogue est un remplacement complet : si deux admins modifient en même temps, la dernière sauvegarde écrase l'autre.
- Le stockage KV n'est pas transactionnel : si deux téléphones s'activent exactement en même temps, la limite de 2 peut être dépassée de peu. La limitation de débit est aussi approximative (quelques essais de plus possibles sous forte charge). Pour une garantie stricte, utiliser Durable Objects.
- Les numéros de tickets sont générés par appareil : deux téléphones vendant hors-ligne peuvent produire des numéros identiques.
- Le CSP autorise `'unsafe-inline'` pour les scripts et styles, car l'application est un fichier HTML unique. Le retirer demande de sortir le JavaScript dans un fichier séparé.
