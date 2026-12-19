# Réserves et transferts Tata Golden

## Rangement dans un bureau
Un responsable peut ajouter, retirer ou réactiver une réserve dans **Réglages → Bureaux**. Depuis la fiche d'un colis en réserve, **Transport → Réserve → Modifier l'emplacement** permet de choisir le nouvel endroit. Cela ne change ni le bureau, ni le dépôt final, ni le scan initial. Les anciennes indications libres restent lisibles.

## Transfert physique vers un bureau intermédiaire
Le transfert ne change pas le bureau auquel le client doit retirer son colis. Pour acheminer le colis vers ce bureau, suivre le parcours de transport habituel.
1. Le responsable part du colis déjà rangé, choisit **Transférer vers un autre bureau**, sélectionne un bureau prêt à le recevoir et indique pourquoi.
2. En France ou au Maroc, le bureau d'origine scanne et confirme l'expédition. Pour un transfert **France ↔ Maroc**, la demande nécessite la référence du transport et un conducteur actif avec un véhicule déjà associés au colis. Le bureau scanne pour préparer la remise, puis le conducteur ouvre **Transferts** et scanne à son tour lorsque le colis est chargé. Ce deuxième scan confirmé marque le départ. La référence enregistrée ne constitue pas un document de transport ni une validation administrative.
3. À l'arrivée, l'équipe du bureau intermédiaire choisit une réserve et la fiche transporteur pour la suite, puis scanne et confirme la réception. Le colis figure alors dans sa liste. Si nécessaire, associer depuis la fiche le conducteur autorisé à le reprendre. Le transporteur précédent n'obtient aucun accès automatique.
4. Si le QR est illisible ou le colis absent, garder le transfert en attente et vérifier sur place avant de confirmer quoi que ce soit. La caméra, le scan et la confirmation font partie de la procédure. L'ouverture du lien QR dans un navigateur ne valide aucune remise. L'annulation n'est possible qu'avant le départ, si le colis est toujours au bureau d'origine.

Les pays doivent être indiqués sur les deux bureaux. Le bureau intermédiaire doit avoir une équipe de départ active, une fiche transporteur active et une réserve disponible s'il utilise une liste de réserves. Ce parcours s'applique à un colis individuel encore en réserve : ni colis mis de côté, ni pièce détachée d'un bon groupé, ni colis déjà en cours de transport client. Le bon, les anciens scans et le suivi client restent inchangés.

## Recette
Lancer `npm test`, `npm run test:sql`, puis `npm run test:ui` avec le site local et Chromium. Le test `tests/office-transfer-db-ui.mjs` tourne en mode local, France–Maroc et Maroc–France. Il contrôle l'absence de départ au scan seul, l'impossibilité de réceptionner prématurément, le refus d'un conducteur non affecté, les rôles au départ et à l'arrivée, le maintien du suivi client et la reprise par le conducteur du nouveau bureau. Photos de caméra simulées avec le vrai QR et base PostgreSQL isolée, sans toucher de colis, de compte ou de bureau réel.
