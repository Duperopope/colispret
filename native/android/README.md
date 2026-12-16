# ColisPrêt pour Android — sources de la coque locale

Cette option gratuite embarque un `dist` déjà construit. Aucun serveur, abonnement, bibliothèque tierce, Gradle ou compte de boutique n’est nécessaire pour compiler. L’application fonctionne avec Android 8 (API 26) ou ultérieur et un Android System WebView récent. La cible de compilation est Android 15 (API 35).

## Construire

Pré requis : Python 3, JDK avec `javac`, `jar` et `keytool`, Android SDK `platforms;android-35` et `build-tools;35.0.0` déjà installés. Aucun paquet n’est téléchargé par le script.

```sh
python tests/run.py
python build.py --dist ../../dist --sdk "$ANDROID_HOME" --output .build
```

Depuis `native/android` dans le futur dépôt, `../../dist` désigne le build web. Le répertoire doit contenir `index.html`, `icon-192.png` et toutes les ressources utilisées, avec une base `/colispret/`. Les fontes et scripts doivent être embarqués. `public/icon-192.png` est aussi accepté. Le résultat `colispret-unsigned.apk` **n’est pas installable avant signature**. Le script ne crée aucune clé de publication.

Pour le mini site de contrôle, avec une clé jetable locale de 30 jours et un identifiant distinct :

```sh
python build.py --dist test-site --debug-sign --output .build
```

Résultat : `.build/colispret-test.apk`, package `fr.colispret.app.debug`, libellé « ColisPrêt · test ». La clé `.build/throwaway-test-only.p12`, à mot de passe public de test, ne doit jamais servir à une publication. Le package non signé normal est `fr.colispret.app`. Le script vérifie la signature de test et l’alignement et produit `web-assets-sha256.json`. Aucune commande ne démarre d’émulateur ni ne contacte un appareil. La reproductibilité porte sur la procédure et les empreintes des ressources ; une nouvelle signature jetable n’a pas une empreinte binaire identique.

## Contrat web

Le pont est fourni à la fenêtre principale après son chargement. Écouter `colispret-native-ready` et vérifier `window.ColisPretNative` au moment de l’action. Ne pas mémoriser uniquement son absence lors du premier rendu React.

```js
// À appeler directement dans une action explicite de l’utilisateur.
window.ColisPretNative.print('Étiquette 123');
window.ColisPretNative.save('colispret.json', 'application/json', base64);
// Propriétés : version === '1', maxSaveBytes === 10485760.

window.addEventListener('colispret-native-result', ({detail}) => {
  // { action: 'save'|'print'|'native', status: 'saved'|'opened'|'cancelled'|
  //   'error'|'busy'|'unavailable'|'too-large'|'invalid' }
});
```

Base64 sans préfixe `data:` ; préparer le contenu avant le clic si l’encodage est long. La limite est de **10 Mio décodés**. Une action utilisateur active est requise par le pont JavaScript. Le choix du fichier à écrire est toujours un dialogue système Android. Les erreurs de validation du pont peuvent être levées en JavaScript : l’interface doit les afficher.

`print(title)` imprime le DOM actuel : préparer l’étiquette dans la page et définir les styles `@media print` **avant** l’appel. `opened` indique seulement que le dialogue Android s’est ouvert. Ne pas supprimer le contenu à imprimer à réception de cet événement. Un seul travail d’impression est autorisé à la fois. Les formats proposés sont A4, 100 × 150 mm et 80 × 150 mm. Les dimensions demandées restent soumises au service d’impression et au pilote sélectionnés ; la coque ne pilote pas directement Bluetooth/USB ni les langages ZPL/ESC-POS. L’utilisateur peut choisir « Enregistrer au format PDF » si disponible. Les propriétés CSS `@page`, pagination et marges dépendent des limites de WebView ; le format natif doit être choisi dans le dialogue.

Le retour système Android émet `window.dispatchEvent(new Event('colispret-native-back', {cancelable: true}))`. L’interface appelle `event.preventDefault()` lorsqu’elle ferme une modale ou quitte l’aperçu. Sans interception, le comportement Android normal s’applique. Le pont prend en charge les mécanismes de retour Android 8 à 12 et Android 13 ou ultérieur ; le comportement réel a été contrôlé sous Android 15.

Les imports utilisent les éléments standards `<input type="file">`, traduits en `ACTION_OPEN_DOCUMENT`, MIME et sélection multiple inclus. Les URI non `content:` sont rejetées. `capture` ne lance pas une caméra et aucune permission caméra n’est demandée : une image existante peut être choisie. Pas de partage natif dans cette version.

Les éventuels services workers web doivent rester optionnels : la coque les bloque et fournit elle-même tous les fichiers hors ligne. L’application ne doit pas dépendre d’un service externe, d’un iframe, d’un worker ou d’un script inline pour sa fonction principale.

## Sécurité et données locales

- Aucune permission `INTERNET`, caméra, localisation ou stockage global. Toutes les requêtes de la WebView sont interceptées ; seules des ressources embarquées sous `https://appassets.androidplatform.net/colispret/` sont servies. Pas de repli réseau.
- Aucun `addJavascriptInterface`. Le canal `WebMessagePort` est transféré par Android à la **fenêtre principale seulement**, avec l’origine HTTPS locale exacte ; il est fermé à chaque navigation. La réception native revérifie l’URL principale et le port actif. Le script refuse les sous-cadres. CSP interdit iframes, objets, workers, formulaires, ressources distantes et connexions distantes. Le manifeste ne propose aucun lien entrant ni contenu extérieur à afficher.
- Liens externes : uniquement HTTPS, fenêtre principale, geste utilisateur, puis confirmation native avant ouverture dans le navigateur distinct. Aucun lien `http:`, `file:`, `content:`, `intent:` ou `javascript:` ne peut ouvrir une page externe dans la WebView. Le navigateur est une autre application qui peut accéder au réseau : ne jamais fabriquer un lien contenant une donnée client.
- IndexedDB et stockage DOM sont conservés à une origine stable entre sessions et mises à jour portant le même identifiant et la même signature. Pas de suppression automatique. Désinstaller, effacer les données Android ou manquer d’espace peut entraîner une perte ; l’export reste nécessaire.
- Sauvegarde système désactivée (`allowBackup=false`, `fullBackupContent=false`). Aucun nom, contenu client ou URI sélectionnée n’est journalisé par la coque. Les fichiers d’export restent seulement en mémoire pendant le dialogue et sont libérés après l’écriture ou l’annulation.
- Le SAF demande des documents locaux via `EXTRA_LOCAL_ONLY`. Les fournisseurs système restent responsables de respecter cette indication ; choisir un emplacement local pour conserver les données hors cloud. Impression et navigateur sont déclenchés explicitement dans des applications/services système choisis par l’utilisateur.

## Vérifier la mise à jour 1.1.0

L’édition 1.1.0 utilise le même identifiant d’application, avec un code de version 2. Avant une mise à jour, sauvegardez votre carnet. Installez l’APK signé par-dessus la version précédente. Vérifiez la présence de vos fiches, puis ouvrez **Essai**. Sélectionnez Sacha et la planche A4. Utilisez Retour pour quitter. Aucune adresse de cet exemple ne doit apparaître parmi vos destinataires.

## Vérification réalisée et limites

Compilation réelle SDK 35 / JDK 25, génération DEX, signature de test v2/v3 et alignement APK vérifiés. Tests JVM exécutés sur la politique des URL (origine trompeuse, identifiants dans l’URL, traversée encodée, schémas externes, URL avec paramètres), noms de fichiers ; tests Node sur origine/fenêtre principale/activation utilisateur/limite et messages du pont. Contrôles manifeste et CSP exécutés. Le mini site propose des essais d’impression, SAF et IndexedDB sans données personnelles.

Le 15 décembre 2026, la version signée 1.0.0 a aussi été installée et utilisée dans un émulateur Android 15 neuf, sans affichage sur le bureau, avec stockage, réseau et adb isolés, sans accès aux appareils USB ni au GPU de l’utilisateur. Vérifications réalisées :

- Affichage mobile à 320 × 640, boutons et champs utilisables ; correction puis contrôle des zones de sécurité autour des barres système.
- Création d’un colis et d’un destinataire fictifs ; données conservées après arrêt forcé/reprise puis après deux mises à jour successives signées avec la même clé.
- Bouton Retour Android dans une fiche modale et dans l’aperçu : retour à la liste sans quitter l’application, après correction.
- Pont d’impression : dialogue natif A4, enregistrement système d’un PDF d’une page A4 ; fichier récupéré et vérifié, référence et destinataire fictifs présents.
- Pont d’export : dialogue SAF, sauvegarde chiffrée enregistrée, récupérée puis déchiffrée et vérifiée ; le colis et le destinataire attendus sont présents.
- Import : ouverture du sélecteur SAF, sélection de cette sauvegarde et présentation du dialogue de déchiffrement dans l’application.

La version 1.0.0 de référence porte l’empreinte SHA-256 `4658ab92182bcc68b8eb1e2cd8bd2ab32ae369f389c2225c845b4c1adabcc7f5`. Les essais n’utilisent aucune donnée réelle. Aucun appareil ou service utilisateur existant n’a été piloté.

Restent non vérifiés : imprimante physique, pilotes et formats thermiques réels, modèles Android et versions 8 à 14, lecteurs d’écran Android et fonctionnement à très grande taille de données. Le PDF généré par Android WebView n’est pas balisé pour les lecteurs d’écran. L’essai émulé ne remplace pas ces contrôles sur matériel réel.

## Références officielles

- [WebView.postWebMessage — fenêtre principale et origine cible](https://developer.android.com/reference/android/webkit/WebView#postWebMessage(android.webkit.WebMessage,%20android.net.Uri))
- [WebMessagePort — transfert et fermeture](https://developer.android.com/reference/android/webkit/WebMessagePort)
- [Impression de documents HTML et limites WebView](https://developer.android.com/training/printing/html-docs)
- [Storage Access Framework](https://developer.android.com/training/data-storage/shared/documents-files)
- [Stockage local du contenu WebView](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)
- [Construction d’APK avec aapt2](https://developer.android.com/tools/aapt2)
- [D8](https://developer.android.com/tools/d8) et [apksigner](https://developer.android.com/tools/apksigner)

## Intégration dans le dépôt

Ce répertoire est destiné à `native/android` ; exécuter les commandes ci-dessus depuis ce répertoire ou fournir les chemins explicites depuis la racine du dépôt. Ne versionner que les sources, ressources et tests. `.gitignore` exclut APK, clés, caches Python et `.build/`. Les sorties de compilation, certificats jetables et journaux doivent rester dans ce répertoire ignoré ou dans un dossier de laboratoire extérieur au dépôt.

## Candidat Android « ColisPrêt Équipe »

Le profil `--connected` compile un vrai APK Android séparé. Il conserve
l’application locale existante et son carnet : les identifiants
`fr.colispret.app.team` (non signé) et `fr.colispret.app.team.debug` (test
uniquement) sont distincts de `fr.colispret.app`. Les données du carnet local
ne sont pas migrées dans l’espace équipe. Conservez l’ancienne application et sa sauvegarde si vous avez des fiches locales à consulter. Le candidat connecté n’expose pas de mode local.

Depuis la racine du dépôt :

```sh
npm ci
npm run build
python3 native/android/tests/run.py
python3 native/android/build.py --connected --dist dist --sdk "$ANDROID_HOME" --output native/android/.build/team
# Uniquement pour installation en laboratoire, sans comptes ni données réelles :
python3 native/android/build.py --connected --debug-sign --dist dist --sdk "$ANDROID_HOME" --output native/android/.build/team-test
```

Le candidat de distribution `colispret-team-unsigned.apk` ne s’installe pas
avant signature. Le candidat de laboratoire `colispret-team-test.apk` utilise
une clé jetable, ne doit pas être publié et **n’est pas une mise à jour** de
l’APK public. Une première publication de l’application Équipe doit choisir
une clé de signature de publication et en assurer la conservation pour les
futures mises à jour.

Les mêmes fichiers web et pont Android sont embarqués, mais l’édition
Équipe demande la permission Android Internet. Les pages, scripts et styles
restent embarqués. La WebView n’autorise que les requêtes d’authentification
et RPC au domaine HTTPS Supabase configuré ; pas d’iframe, service worker,
sites externes dans la WebView, trafic en clair, ou permission de caméra.
Le réseau est nécessaire pour l’authentification, les comptes et les colis
partagés. Pour confirmer une inscription, ouvrez le message dans votre
messagerie, confirmez dans le navigateur, puis revenez dans l’APK pour vous
connecter.

- QR et preuve : sélection d’une photo existante avec le sélecteur Android,
  pas de caméra intégrée. Prenez la photo avec l’application Appareil photo
  d’Android, puis choisissez-la dans ColisPrêt. Les images de preuve sont
  traitées localement, pas importées dans le serveur de suivi.
- Export : sélecteur Android et limite native de 10 Mio par fichier.
- Impression : interface d’impression Android et PDF si disponible, pas de
  commande Bluetooth ou USB directe. Ne pas considérer les formats
  thermiques comme vérifiés avant un essai à taille réelle.
- Cette procédure ne construit ni un IPA iPhone, ni un MSI/EXE Windows,
  ni un paquet natif macOS/Linux.
