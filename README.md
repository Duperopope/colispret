# ColisPrêt

**Envois, destinataires, étiquettes QR et bons de livraison, sur votre appareil.** Une application gratuite et sans compte, conçue et développée par [Samir Medjaher](https://duperopope.github.io/SamirMedjaher/).

[Ouvrir ColisPrêt](https://duperopope.github.io/colispret/) · [Guide d’installation](https://duperopope.github.io/colispret/#installer) · [Autres projets](https://duperopope.github.io/SamirMedjaher/projets.html) · [Contact](https://duperopope.github.io/SamirMedjaher/contact.html)

![Présentation de ColisPrêt](public/preview.png)

<a id="demo"></a>
## Imprimer votre première étiquette

[Essayer avec un colis fictif](https://duperopope.github.io/colispret/#demo) · [Installer ColisPrêt](https://duperopope.github.io/colispret/#installer)

1. Sélectionnez **Sacha Démo**. Son adresse à Nantes remplace celle de Camille dans l’aperçu.
2. Choisissez **Planche A4** puis **En bas à droite**. L’étiquette se place dans le dernier emplacement de la feuille. Les trois autres restent vierges.
3. Ouvrez **Aperçu et impression**. Vous pouvez changer le format ou enregistrer un PDF si votre appareil le propose.

Vous souhaitez faire votre premier envoi ? **Créer mon colis** ouvre une fiche vierge. **Quitter l’essai** revient à l’outil. Le bouton **Essai guidé** permet de recommencer. Sur un petit écran, cherchez **Essai** en haut de la page.

Le lien partagé mène uniquement à l’exemple. L’ouverture directe de l’essai n’accède pas à votre carnet local. Les coordonnées fictives et leur QR ne créent aucune fiche. Les documents ne sont pas affranchis.

## Préparer et retrouver ses envois

- Carnet de destinataires et coordonnées de l’expéditeur.
- Fiches d’envoi : référence, commande, destinataire, articles, poids, transporteur, numéro de suivi et notes.
- Statuts gérés manuellement : brouillon, prêt, expédié, livré et retourné. Il n’y a pas de synchronisation avec les transporteurs.
- Étiquettes A4, quatre par page avec décalage pour les emplacements déjà utilisés ; format thermique 100 × 150 mm ; bons de livraison et liste de remise groupée A4.
- Aperçu avant impression et impression par le navigateur ou le système. Un PDF peut être enregistré si le dialogue d’impression le propose.
- QR d’identification locale : il contient uniquement `CP1:` et l’identifiant du colis, sans adresse ni lien web. Il retrouve une fiche sur cet appareil, ou sur un appareil où la même sauvegarde a été restaurée. Il ne contient pas la fiche complète.
- Lecture d’un QR depuis la caméra web autorisée par l’utilisateur, depuis une photo JPEG/PNG/WebP, ou recherche par référence saisie.
- Import de destinataires CSV, export des destinataires et envois CSV, sauvegarde complète chiffrée et restauration.

**ColisPrêt ne vend pas d’affranchissement.** Les documents produits ne sont pas des étiquettes de transport agréées, une preuve de dépôt ou une confirmation de livraison. Vérifiez les adresses, le contenu et les exigences du transporteur avant l’envoi. Aucun achat, réservation de transport ni suivi automatique n’est effectué.

## Installation et fonctionnement local

L’application web fonctionne dans un navigateur moderne, sans serveur applicatif ni base de données distante. Le site statique doit être chargé une première fois ; les fichiers de l’interface sont ensuite disponibles hors connexion lorsque leur mise en cache a réussi. Le navigateur peut supprimer ce cache. Une mise à jour attend la fermeture des anciennes fenêtres avant de remplacer leur version.

Ouvrez le [guide d’installation](https://duperopope.github.io/colispret/#installer) pour ajouter l’application à l’écran d’accueil ou aux applications de l’ordinateur. Chrome et Edge proposent une installation selon l’appareil ; sur iPhone/iPad, le menu de partage de Safari permet l’ajout à l’écran d’accueil ; Safari sur Mac compatible propose Ajouter au Dock. Une installation native n’est pas obligatoire : le site reste utilisable dans le navigateur. Les possibilités des autres navigateurs et leurs menus peuvent varier.

Les QR, données et photos sont traités localement. Activer la caméra web nécessite une action et une autorisation ; elle n’est pas activée à l’ouverture. Aucun service de décodage distant n’est utilisé. Les liens externes, l’hébergement du site, les emplacements de fichiers et les services d’impression choisis par l’utilisateur ont leurs propres conditions de fonctionnement.

L’usage de ColisPrêt est gratuit, sans compte ni abonnement. Le matériel, le papier, les consommables et l’affranchissement éventuel restent à votre charge.

## Accessoires et impression

Une imprimante reconnue par le système ou le navigateur suffit. Pour les étiquettes thermiques, choisissez un papier 100 × 150 mm compatible avec votre imprimante. Pour l’A4, vérifiez l’alignement sur une feuille de test avant d’utiliser une planche adhésive. Dans le dialogue, choisissez la taille réelle / 100 %, et désactivez les marges, en-têtes et pieds de page ajoutés quand le pilote le permet.

ColisPrêt ne pilote pas directement l’USB, le Bluetooth, une balance, ni les langages ZPL ou ESC/POS. Une connexion physique à l’imprimante ne garantit pas sa prise en charge : le pilote ou service d’impression doit l’exposer au système. Le poids se saisit manuellement. Un lecteur qui se comporte comme un clavier peut servir à saisir une référence, sous réserve de sa configuration ; aucune compatibilité matérielle universelle n’est annoncée.

Les résultats physiques, marges et couleurs dépendent du papier, du pilote et de l’imprimante. Les tests logiciels ne remplacent pas un essai d’impression.

## Conservation, confidentialité et sauvegardes

Les fiches sont stockées dans IndexedDB sur l’appareil. Elles ne sont **pas chiffrées au repos par ColisPrêt**. Le verrouillage et le chiffrement du système d’exploitation, s’ils existent, restent distincts. Toute personne ayant accès à la session et aux données du navigateur peut potentiellement les consulter.

Sur GitHub Pages, l’origine est `https://duperopope.github.io` : les applications sous différents chemins de cette même origine ne constituent pas une séparation de sécurité du stockage. Un autre code exécuté sous cette origine peut techniquement accéder aux bases IndexedDB. Pour un déploiement exigeant une isolation entre applications, utilisez une origine dédiée ; le préfixe `/colispret/` seul ne l’apporte pas.

Il n’existe ni copie serveur, ni synchronisation entre appareils, ni récupération de mot de passe. Effacer les données du site, utiliser une session privée, changer de navigateur, désinstaller certaines applications ou manquer d’espace peut entraîner une perte. Un refus de stockage doit être corrigé avant de compter sur l’enregistrement. Deux onglets modifiant la même base sont détectés : rechargez les données en cas de conflit.

Exportez régulièrement une **sauvegarde complète chiffrée**, conservez-la dans un emplacement maîtrisé et vérifiez sa restauration avant de supprimer l’original. Le mot de passe comporte au moins 12 caractères ; sa perte rend la sauvegarde irrécupérable. Le format utilise AES-256-GCM et PBKDF2-SHA-256 avec un sel aléatoire et 600 000 itérations. Ce chiffrement concerne le fichier de sauvegarde, pas la base locale, les exports CSV, les PDF, les impressions ou les photos.

Les CSV servent aux échanges et ne remplacent pas une sauvegarde complète restaurable. Ils contiennent les informations exportées en clair. Les fichiers, copies papier et services d’impression peuvent exposer les coordonnées des destinataires : choisissez leurs emplacements et leur conservation en conséquence. Une restauration remplace les données locales après confirmation ; sauvegardez d’abord l’état à conserver.

Limites contrôlées dans le modèle : 10 000 destinataires, 50 000 envois et 100 lignes d’articles par envoi. Une impression traite au maximum 500 colis. La sauvegarde web est limitée à 25 Mio avant chiffrement ; la coque Android limite chaque fichier exporté à 10 Mio décodés. Les quotas du navigateur et les capacités de l’appareil peuvent imposer des limites inférieures. Ces plafonds ne sont pas une promesse de performance sur tous les appareils.

## Sources Android

Les sources d’une coque Android locale sont disponibles dans [`native/android`](native/android/README.md). [Retrouver l’APK signé sur GitHub](https://github.com/Duperopope/colispret/releases). Téléchargez le fichier APK de la version souhaitée et vérifiez son empreinte dans SHA256SUMS. Pour mettre à jour, installez la nouvelle version sans désinstaller l’ancienne. La version Android et le navigateur ont des bases séparées, transférables par sauvegarde chiffrée.

Empreinte SHA-256 du certificat de signature Android de ColisPrêt, différente de celle de chaque fichier APK

`01558c5ac69fc167802f20153a17d482049001a07ae1beb733b6837b20cf5363`

 Le guide Android précise les limites de validation et les contrôles à réaliser sur appareil avant une distribution.

La coque embarque les fichiers du build web pour fonctionner sans réseau. Elle nécessite Android 8 / API 26 ou ultérieur et un Android System WebView récent. Le projet cible le SDK 35. Elle ne demande pas les permissions Internet, caméra, localisation ou stockage global. L’import passe par le sélecteur système ; la lecture QR utilise une photo existante ou la référence, sans caméra native. L’impression utilise le service Android, sans pilotage direct Bluetooth/USB. La sauvegarde système Android est désactivée : conservez vos exports.

Pour compiler, installez Python 3, un JDK fournissant `javac`, `jar` et `keytool`, ainsi que les composants Android SDK `platforms;android-35` et `build-tools;35.0.0`. Le script n’installe pas ces outils et ne télécharge aucune dépendance. Depuis la racine du dépôt, après le build web :

```sh
python3 native/android/tests/run.py
python3 native/android/build.py --dist dist --sdk "$ANDROID_HOME" --output native/android/.build
```

Le résultat `colispret-unsigned.apk` nécessite une signature avant installation. La gestion d’une clé de publication ne fait pas partie de cette commande. Pour le seul mini-site de contrôle, le guide Android décrit `--debug-sign` et son identifiant séparé : sa clé jetable ne doit pas servir à une publication.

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

Les données personnelles ne font pas partie de `dist/`. Le service worker met en cache une liste précise de ressources publiques ; il ignore les requêtes avec paramètres, les écritures et les origines externes, et ne supprime que les caches de ColisPrêt. Les polices et bibliothèques nécessaires sont servies localement.

## Vérifier

```sh
npm test
node tests/pwa-browser.mjs
```

La première commande exécute les tests Node du dépôt. Le contrôle PWA Chromium construit sa propre fixture temporaire : il vérifie le cache hors connexion, la CSP, les exclusions de requêtes et l’attente de mise à jour sans lancer le build partagé.

Après démarrage du preview local :

```sh
npm run test:ui
node tests/data-ui.mjs
node tests/tutorial.mjs
```

Les tests PDF nécessitent Poppler (pdfinfo, pdftotext et pdftoppm). Les tests navigateur requièrent Chromium pour Playwright (`npx playwright install chromium` si absent). Les tests automatisés utilisent des données fictives ; ils ne prouvent ni le bon fonctionnement d’un modèle d’imprimante ni une validation native Android sur appareil. Consultez les tests et les rapports de la révision distribuée pour connaître les contrôles effectivement exécutés.

## Soutenir, contacter et découvrir

Un retour d’usage, un signalement reproductible ou une proposition de sponsoring volontaire peut être envoyé via le [contact professionnel de Samir Medjaher](https://duperopope.github.io/SamirMedjaher/contact.html). Le sponsoring n’est pas requis pour utiliser ColisPrêt et ne constitue pas un abonnement. Aucun paiement n’est intégré à l’application.

Retrouvez le [portfolio de Samir Medjaher](https://duperopope.github.io/SamirMedjaher/), ses [projets](https://duperopope.github.io/SamirMedjaher/projets.html) et le [dépôt ColisPrêt](https://github.com/Duperopope/colispret).

Les licences et mentions des bibliothèques et de la police locale figurent dans [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Elles concernent ces composants tiers et ne définissent pas une licence pour le code propre à ColisPrêt.
