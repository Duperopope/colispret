# Film d’accueil Tata Golden « Trajet »

Le storyboard français et darija, les illustrations vectorielles originales et
les scripts de narration et de montage sont dans ce dossier. Le film réutilise
les premières images animées du kangourou à partir de `public/kangourou-entree.mp4`.
Le bouton de lecture et son poster ne sont pas modifiés.

Prérequis de rendu : Node.js et dépendances du projet, navigateur Playwright,
Python 3 et Pillow, FFmpeg (libx264, libvpx-vp9, libopus), polices Inter, Fraunces et Noto
Sans Arabic, CLI Pocket TTS 3.3.0 et modèle Piper Darija documentés dans
`THIRD_PARTY_NOTICES.md`. Aucun poids de modèle n’est inclus.

```sh
WORK_DIR="$(mktemp -d)"
python3 tools/commercial-film/extract-vehicle.py "$WORK_DIR"
node tools/commercial-film/render-plates.mjs "$WORK_DIR"
python3 tools/commercial-film/narrate.py fr --work "$WORK_DIR"
python3 tools/commercial-film/narrate.py ary --work "$WORK_DIR" --darija-model /chemin/vers/ary_MA-darija_m1-medium-v2.onnx
python3 tools/commercial-film/assemble.py --work "$WORK_DIR" --output "$WORK_DIR/livraison"
```

La narration synthétique peut varier légèrement selon les versions d’outils.
Les deux éditions ont le même découpage en sept tableaux. La silhouette du camion et le marquage sur sa caisse sont prélevés du film français d’origine à 19,45 s, détourés puis animés au montage. Le code mélange une courte nappe
instrumentale originale, synthétisée localement, avec les deux narrations. Les
sous-titres sont incrustés afin de rester lisibles avec chaque lecteur. Le
retrait ne décrit que la présentation d’une pièce d’identité ; aucune capture
ni conservation de document n’est annoncée.

## Retouche de la mascotte sans nouvelle narration

La variante `presentation-trajet-mascotte` ne réenregistre rien. Elle réutilise
les pistes AAC et Opus des fichiers `presentation-trajet` publiés, sans
réencodage sonore, ainsi que l’ouverture vidéo MP4 d’origine. Les positions des
coupures et des sous-titres ont été relevées sur le film publié (24 i/s).
Le marquage du camion est intact. L’illustration du kangourou utilise une
transparence de fond dans l’en-tête, sur le téléphone et au carton final, où
elle fait un seul petit saut. Générer après installation des outils graphiques :

```sh
WORK_DIR="$(mktemp -d)"
python3 tools/commercial-film/extract-vehicle.py "$WORK_DIR"
node tools/commercial-film/render-plates.mjs "$WORK_DIR" --mascot
python3 tools/commercial-film/remaster-mascot.py --work "$WORK_DIR" --output "$WORK_DIR/livraison"
```

Le script compare les pistes audio copiées, les images de l’introduction MP4
et le minutage avant de valider les fichiers. Ne pas supprimer les fichiers
`presentation-trajet` : ils restent les sources de ce montage.
## 36 destinations : insertions dans le film de 64 secondes

Les quatre tableaux de six secondes sont ajoutés entre le trajet (camion du
film original) et l’explication du suivi. La liste provient des destinations
communiquées par Tata Golden ; l’affiche photographiée n’est pas distribuée.
Chaque carte affiche neuf noms dans la langue du film, et quelques exemples
sont lus. Le film dure 1 min 28 s. Le montage MP4 conserve exactement les 1536
images originales ; le WebM de secours garde l’image et le son.

```sh
WORK_DIR="$(mktemp -d)"
node tools/commercial-film/render-destinations.mjs "$WORK_DIR" .
# Placer les pistes WAV déjà synthétisées et contrôlées dans $WORK_DIR/voice.
# Nommage : fr-dest-0…3, ary-0…6 et ary-dest-0…3 (fichiers .wav).
python3 tools/commercial-film/insert-destinations.py --work "$WORK_DIR" --source . \
  --voice-dir "$WORK_DIR/voice" --output "$WORK_DIR/livraison"
```

Source des textes : `destinations-narration-fr.json` et
`destinations-narration-ary.json`. Les notes de licence figurent dans
`THIRD_PARTY_NOTICES.md`. Une version de travail peut ne contenir que la
version française ; ne pas activer la piste darija ancienne en nouvelle version
lorsqu’elle n’a pas été remplacée.

## Film d’agence : villes à l’oral et horaires fixes

Le montage de départ est constitué des deux MP4 relus, nommés
`tata-golden-francais.mp4` et `tata-golden-darija.mp4` (1 min 22,75 s).
Il comporte les quatre cartes des 36 villes, sans scène de suivi public.
Le tableau des horaires porte uniquement sur **Saint-Étienne**. Les heures
ne sont ni un horaire de départ ni un horaire commun à toutes les destinations.

```sh
WORK_DIR="$(mktemp -d)"
node tools/commercial-film/render-agency-hours.mjs "$WORK_DIR"
python tools/commercial-film/narrate-destinations-fr.py "$WORK_DIR/voice" --agency-release
# Produire la voix darija avec le même HADRA F1 local, le WAV de référence,
# le vocabulaire et le vocodeur documentés plus haut ; passer --agency-release
# et --output "$WORK_DIR/voice".
python tools/commercial-film/finish-agency-films.py --source "$DOSSIER_DES_DEUX_MP4" \
  --work "$WORK_DIR" --output "$WORK_DIR/export" --refresh-french-cities
```

Le script compare toutes les images hors tableau d’horaires au montage relu.
La reprise de la voix française utilise des aides phonétiques pour les trois premières cartes ;
les noms affichés demeurent ceux de `destinations.json`. En renouvelant les
horaires, revalider la voix, les deux formats et le changement de fichiers
dans le lecteur. Vérifier également la mise à jour après fermeture et
réouverture d’une ancienne copie installée. Les vidéos ne sont pas
préchargées par le service worker.
