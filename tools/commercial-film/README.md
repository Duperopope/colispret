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
