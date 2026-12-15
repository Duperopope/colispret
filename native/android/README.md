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

Les imports utilisent les éléments standards `<input type="file">`, traduits en `ACTION_OPEN_DOCUMENT`, MIME et sélection multiple inclus. Les URI non `content:` sont rejetées. `capture` ne lance pas une caméra et aucune permission caméra n’est demandée : une image existante peut être choisie. Pas de partage natif dans cette version.

Les éventuels services workers web doivent rester optionnels : la coque les bloque et fournit elle-même tous les fichiers hors ligne. L’application ne doit pas dépendre d’un service externe, d’un iframe, d’un worker ou d’un script inline pour sa fonction principale.

## Sécurité et données locales

- Aucune permission `INTERNET`, caméra, localisation ou stockage global. Toutes les requêtes de la WebView sont interceptées ; seules des ressources embarquées sous `https://appassets.androidplatform.net/colispret/` sont servies. Pas de repli réseau.
- Aucun `addJavascriptInterface`. Le canal `WebMessagePort` est transféré par Android à la **fenêtre principale seulement**, avec l’origine HTTPS locale exacte ; il est fermé à chaque navigation. La réception native revérifie l’URL principale et le port actif. Le script refuse les sous-cadres. CSP interdit iframes, objets, workers, formulaires, ressources distantes et connexions distantes. Le manifeste ne propose aucun lien entrant ni contenu extérieur à afficher.
- Liens externes : uniquement HTTPS, fenêtre principale, geste utilisateur, puis confirmation native avant ouverture dans le navigateur distinct. Aucun lien `http:`, `file:`, `content:`, `intent:` ou `javascript:` ne peut ouvrir une page externe dans la WebView. Le navigateur est une autre application qui peut accéder au réseau : ne jamais fabriquer un lien contenant une donnée client.
- IndexedDB et stockage DOM sont conservés à une origine stable entre sessions et mises à jour portant le même identifiant et la même signature. Pas de suppression automatique. Désinstaller, effacer les données Android ou manquer d’espace peut entraîner une perte ; l’export reste nécessaire.
- Sauvegarde système désactivée (`allowBackup=false`, `fullBackupContent=false`). Aucun nom, contenu client ou URI sélectionnée n’est journalisé par la coque. Les fichiers d’export restent seulement en mémoire pendant le dialogue et sont libérés après l’écriture ou l’annulation.
- Le SAF demande des documents locaux via `EXTRA_LOCAL_ONLY`. Les fournisseurs système restent responsables de respecter cette indication ; choisir un emplacement local pour conserver les données hors cloud. Impression et navigateur sont déclenchés explicitement dans des applications/services système choisis par l’utilisateur.

## Vérification réalisée et limites

Compilation réelle SDK 35 / JDK 25, génération DEX, signature de test v2/v3 et alignement APK vérifiés. Tests JVM exécutés sur la politique des URL (origine trompeuse, identifiants dans l’URL, traversée encodée, schémas externes, URL avec paramètres), noms de fichiers ; tests Node sur origine/fenêtre principale/activation utilisateur/limite et messages du pont. Contrôles manifeste et CSP exécutés. Le mini site propose des essais d’impression, SAF et IndexedDB sans données personnelles.

Aucun appareil ni émulateur n’a été utilisé. L’impression physique, les marges réelles, les dialogues SAF, l’injection effective du canal dans Android System WebView, les encarts système Android 15 et la persistance après arrêt du processus doivent être contrôlés sur appareil avant de qualifier cette version pour distribution. Un APK de test compilé n’est pas une validation de ces comportements.

## Références officielles

- [WebView.postWebMessage — fenêtre principale et origine cible](https://developer.android.com/reference/android/webkit/WebView#postWebMessage(android.webkit.WebMessage,%20android.net.Uri))
- [WebMessagePort — transfert et fermeture](https://developer.android.com/reference/android/webkit/WebMessagePort)
- [Impression de documents HTML et limites WebView](https://developer.android.com/training/printing/html-docs)
- [Storage Access Framework](https://developer.android.com/training/data-storage/shared/documents-files)
- [Stockage local du contenu WebView](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)
- [Construction d’APK avec aapt2](https://developer.android.com/tools/aapt2)
- [D8](https://developer.android.com/tools/d8) et [apksigner](https://developer.android.com/tools/apksigner)

## Intégration dans le dépôt et essais isolés

Ce répertoire est destiné à `native/android` ; exécuter les commandes ci-dessus depuis ce répertoire ou fournir les chemins explicites depuis la racine du dépôt. Ne versionner que les sources, ressources et tests. `.gitignore` exclut APK, clés, caches Python et `.build/`. Les sorties de compilation, certificats jetables et journaux doivent rester dans ce répertoire ignoré ou dans un dossier de laboratoire extérieur au dépôt.

Contrôle de faisabilité local, sans démarrer d’émulateur : SDK/image Android 35 x86_64 et émulateur 37.2 présents, accès lecture/écriture à `/dev/kvm`. Un espace réseau Linux vierge a été créé puis immédiatement terminé avec `unshare --user --map-root-user --net` ; seule son interface loopback existait. Un serveur adb préexistant a été détecté par le nom de processus, sans connexion ni commande adressée à ce serveur.

Un essai Android isolé nécessiterait un nouvel AVD dans un dossier dédié, `ANDROID_USER_HOME`, `ANDROID_EMULATOR_HOME` et `ANDROID_AVD_HOME` distincts, un réseau privé avec son propre adb, un espace de montage privé masquant les périphériques USB, aucune variable d’affichage de la session, `-no-window`, `-no-audio`, rendu logiciel et aucun snapshot réutilisé. Un simple port adb alternatif n’isole pas les appareils USB ni le réseau. Cette configuration complète n’a pas été lancée ni validée ici ; elle ne doit pas être présentée comme un test Android effectué.

Références : [paramètres de l’émulateur](https://developer.android.com/studio/run/emulator-commandline), [variables des outils Android](https://developer.android.com/tools/variables).
