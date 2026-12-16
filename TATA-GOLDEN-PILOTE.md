# Pilote ColisPrêt · Tata Golden

Cette version de validation est un prolongement de ColisPrêt 1.1.0.
Elle fonctionne avec des données de démonstration ; ne saisissez pas encore de données clients réelles.

## Démarrage

1. Node.js 22.12 ou ultérieur ; `npm ci`.
2. `npm run dev` puis ouvrez le chemin `/colispret/` sur le serveur local.
3. `npm run build` produit le site statique dans `dist`. Gardez la base `/colispret/`.
4. Tests : `npx playwright install chromium`, puis `npm test` et `npm run test:ui`.

## Parcours de validation

1. Tata Golden crée un brouillon avec l'expéditeur et le destinataire, prépare le bon, note le contrôle du contenu et enregistre la réception.
2. L'agence imprime et appose l'étiquette, puis indique la zone de stockage. La couleur se configure en éditant un brouillon pour la ville. Le libellé et la couleur restent distincts : le tri ne dépend pas uniquement de la couleur.
3. Pour passer sur un autre appareil, exporter le colis en fichier chiffré, remettre le fichier et communiquer le mot de passe séparément. Le transporteur importe ce colis sans remplacer ses autres dossiers, puis scanne le QR de l'étiquette pour enregistrer l'enlèvement. Une recherche manuelle ne valide pas l'enlèvement.
4. Le transporteur déclare le transit. Le dépôt de réception importe l'historique si nécessaire et indique le point de dépôt.
5. Le dépôt contrôle visuellement la pièce d'identité sans la photographier ; la preuve associe une photo du colis et une signature. Les pièces ne sont pas incluses dans le transfert du dossier. Conserver l'archive chiffrée et son mot de passe séparément.

## À valider avant toute mise en service

- Les conditions du bon sont un projet. Faire approuver le texte par Tata Golden, notamment le traitement des colis SHEIN, les restrictions de transport et les conditions du trajet France–Maroc. Ne pas traiter la case de réception comme une validation juridique.
- Les matricules déclarés (TG / TR / DP) structurent le journal local mais ne vérifient pas l'identité. Le fichier chiffré protège le contenu en transit ; il n'identifie pas l'auteur de chaque action.
- Pas de synchronisation automatique. Un transfert ne remplace qu'un historique local compatible, sans effacer d'autres colis ni fusionner deux historiques divergents. Une seule équipe doit faire avancer le colis à la fois. Pour un usage multi-sites régulier, prévoir des comptes nominatifs, des rôles contrôlés côté serveur, un journal faisant autorité et une procédure de sauvegarde.
- Définir qui peut accéder aux preuves, où elles sont conservées et quand elles sont supprimées. Le stockage général de cette version locale n'est pas chiffré par l'application ; ne l'utilisez pas dans une session partagée.
- Le logo joint sert à la version de validation. Confirmer son usage avant publication, ainsi que l'identité et les coordonnées opérationnelles du dépôt concerné.
