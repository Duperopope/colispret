# ColisPrêt · TATA GOLDEN

Plateforme de suivi des colis de TATA GOLDEN, transporteur France ↔ Maroc. Développée par [Samir Medjaher](https://duperopope.github.io/SamirMedjaher/).

- [Suivre un colis](https://duperopope.github.io/colispret/#suivi) : saisissez le numéro imprimé sur votre bon de dépôt. Aucun compte n’est nécessaire. Le suivi affiche uniquement les étapes et leurs dates, sans noms, adresses ni pièces justificatives.
- [Connexion équipe](https://duperopope.github.io/colispret/#equipe) : les administrateurs autorisent les comptes et leurs droits. Les opérateurs habilités créent les colis et impriment les étiquettes et bordereaux. Le carnet d’une agence sert aussi bien pour les expéditeurs que pour les destinataires.
- [Mise en service](TATA-GOLDEN-MISE-EN-SERVICE.md) : contrôles requis avant la prise en charge de vrais colis (comptes externes, imprimantes, sauvegardes, documents et preuves).

Sur l’accueil, **Installer l’application** ouvre l’installation proposée par le navigateur ou affiche les étapes adaptées à l’appareil. Cette application web se connecte au même service ; ce n’est pas un APK ou un installateur de boutique. Pour les comptes déjà équipés d’un authentificateur, le code est demandé à chaque nouvelle connexion avant l’accès aux données de l’équipe.

Dans **Transport**, une fiche et ses véhicules existent indépendamment du compte de connexion. À la création du colis, choisissez la fiche et le bureau d’arrivée. Le véhicule peut être renseigné plus tard, mais une nouvelle fiche d’envoi exige le véhicule et un compte conducteur actif avant le scan d’enlèvement. Associez le compte à la fiche, puis affectez-le explicitement aux colis déjà préparés.

Les personnes ont des champs **Prénom** et **Nom**. Les anciens noms en un seul champ restent tels quels jusqu’à une correction humaine, et les sociétés peuvent conserver leur raison sociale.

Le site public ne propose plus d’essai ni de mode local. Les anciennes données de navigateur ne sont ni effacées ni synchronisées. Les anciennes versions et la [documentation historique](https://github.com/Duperopope/colispret/blob/352ff606f43ee794d1dbeef030fc71cabf8de632/README.md) sont conservées dans le dépôt ; l’APK historique n’est pas une version de la plateforme centralisée.

## Développer et construire le site

Prérequis : Node.js ≥ 22.12 et npm. Les versions sont verrouillées dans `package-lock.json`. Depuis la racine :

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Ouvrez le chemin `/colispret/` sur le port annoncé. Pour produire et prévisualiser le site :

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 35982
```

Le build écrit `dist/` puis génère `dist/sw.js`. Le site est prévu sous `/colispret/`, y compris les manifestes, ressources et périmètre du service worker. Déployez le contenu de `dist/` à cet emplacement sur un hébergement HTTPS. Ne l’ouvrez pas directement en `file://`. Un changement de base implique aussi de vérifier les chemins explicites, le manifeste et le générateur PWA ; changer le seul réglage Vite ne suffit pas.

Les données personnelles ne font pas partie de `dist/`. Au rechargement, la page d’accueil est récupérée en ligne en priorité ; hors connexion, seule l’interface publique mise en cache peut s’afficher. Une mise à jour ne recharge pas un onglet en cours de saisie. Le service worker ne met en cache que les fichiers publics de l’interface, jamais les liens saisis contenant des paramètres, les écritures ou les requêtes vers d’autres origines. Il ne supprime ni les données applicatives ni les caches d’autres sites. Les polices et bibliothèques nécessaires sont servies localement.

## Vérifier

```sh
npm test
node tests/pwa-browser.mjs
```

La première commande exécute les tests Node du dépôt. Le contrôle PWA Chromium construit sa propre fixture temporaire : il vérifie le cache hors connexion, la CSP, les exclusions de requêtes et l’attente de mise à jour sans lancer le build partagé.

Après démarrage du preview local :

```sh
npm run test:ui
```

Les tests PDF nécessitent Poppler (pdfinfo, pdftotext et pdftoppm). Les tests navigateur requièrent Chromium pour Playwright (`npx playwright install chromium` si absent). Les tests automatisés utilisent des données fictives ; ils ne prouvent ni le bon fonctionnement d’un modèle d’imprimante ni une validation native Android sur appareil. Consultez les tests et les rapports de la révision distribuée pour connaître les contrôles effectivement exécutés.

## Soutenir, contacter et découvrir

Un retour d’usage, un signalement reproductible ou une proposition de sponsoring volontaire peut être envoyé via le [contact professionnel de Samir Medjaher](https://duperopope.github.io/SamirMedjaher/contact.html). Le sponsoring n’est pas requis pour utiliser ColisPrêt et ne constitue pas un abonnement. Aucun paiement n’est intégré à l’application.

Retrouvez le [portfolio de Samir Medjaher](https://duperopope.github.io/SamirMedjaher/), ses [projets](https://duperopope.github.io/SamirMedjaher/projets.html) et le [dépôt ColisPrêt](https://github.com/Duperopope/colispret).

Les licences et mentions des bibliothèques et de la police locale figurent dans [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Elles concernent ces composants tiers et ne définissent pas une licence pour le code propre à ColisPrêt.
