# Espace équipe Tata Golden : recette et activation

**Tata Golden fournit le service de transport.** L’expéditeur et le destinataire sont des clients, pas des agents. Ils sont des contacts du dossier. Cet espace ne leur ouvre ni compte équipe, ni accès public à un dossier. Le QR ouvre ColisPrêt, puis une fiche seulement si le compte connecté y a accès. Il ne valide aucun passage.

## Paramétrer les comptes et les points de dépôt

Dans **Comptes → Équipe**, gérer l’affectation des comptes existants ou préparer l’accès d’un nouveau collègue. Choisir son adresse, son rôle et son bureau. Une personne déjà inscrite et dont l’adresse est confirmée garde son compte ; elle se reconnecte avec cette même adresse. Un nouveau collègue termine son inscription et confirme son adresse. Préparer l’accès n’envoie pas de courriel. L’envoi des confirmations aux nouvelles adresses nécessite un service de courriel opérationnel. L’administrateur ne saisit ni ne transmet le mot de passe du collègue. Un compte sans affectation active n’accède à aucun colis.

- **Agence Tata Golden** : crée les dossiers, choisit le transporteur et le dépôt, enregistre réception, étiquetage et stockage.
- **Transporteur** : voit les colis qui lui sont affectés lorsque le parcours le permet. Depuis **Transport** dans la fiche colis, l’agence peut préparer le lien avec un compte conducteur existant de son bureau puis confirmer l’affectation sur ce colis. La fiche transporteur, le compte de connexion et les droits administrateur restent distincts.
- **Dépôt de réception** : voit les dossiers de son point de dépôt, enregistre l’arrivée et la remise.

Les deux premières tables sont `cp_private.sites` (type `agency` ou `depot`) et `cp_private.actors`. La clé opérateur est l’UUID du compte Auth, pas son adresse e-mail. Pour suspendre un accès, désactiver son acteur ; un jeton Auth encore valide ne suffit alors plus.

## Recette sur données fictives

1. Créer trois comptes de recette ou utiliser des comptes de test autorisés. Affecter un rôle à chacun et rattacher transporteur et agence au même site.
2. En navigation privée sur trois appareils ou trois profils distincts, ouvrir `/colispret/#equipe` et connecter chaque rôle.
3. Depuis l’agence, créer un dossier fictif ; valider le bon en projet, imprimer l’étiquette, puis enregistrer le stockage.
4. Depuis le transporteur, actualiser la liste et scanner l’étiquette. Déclarer le transit.
5. Depuis le dépôt affecté, actualiser. Enregistrer arrivée et remise après contrôle visuel de l’identité. Ne pas prendre de copie de la pièce d’identité. La photo du colis et la signature sont conservées dans un fichier chiffré séparé, pas dans la base partagée.
6. Revenir à l’agence, actualiser et vérifier l’historique. Vérifier aussi qu’un visiteur ou un compte sans autorisation ne voit aucun colis.

L’espace connecté n’envoie pas l’historique local des appareils au serveur. Il ne faut pas mélanger le mode local et le mode équipe pour le même dossier. Les agents sont identifiés par la session et leurs droits vérifiés côté serveur pour chaque étape, pas par un numéro saisi dans le navigateur. Les adresses de connexion et les preuves ne doivent être partagées ni dans le dépôt GitHub ni dans des captures publiques.

## Avant de charger de vrais colis

Valider les CG, la politique de conservation et les responsabilités de chaque site, ainsi que l’accès aux données depuis le Maroc. Confirmer les sites, les agents autorisés et leur procédure de récupération de compte. Ne publier aucun document personnel. Vérifier la connexion et les transferts sur les vrais appareils avec un dossier factice, notamment le scanner caméra.

Le projet Supabase utilise l’offre gratuite : quotas et absence de garantie de continuité du niveau gratuit, avec mise en pause après inactivité selon le fournisseur. Pas de passage en offre payante sans décision du propriétaire. La page d’accueil GitHub reste publique, les dossiers d’équipe ne le sont pas.

## Écrans d’équipe

- **Réglages des villes** : un changement n’écrase jamais les autres villes. Les étiquettes utilisent la même couleur partagée (avec un nom lisible dans sa bande verticale). Sans réglage, la couleur est automatique. Une ancienne étiquette imprimée ne se modifie pas : réimprimer si nécessaire.
- **Carnets clients** : deux listes séparées, expéditeurs et destinataires, accessibles aux employés agence du même site. Les adresses utilisées restent copiées dans le dossier du colis : modifier une fiche ne réécrit pas un historique.
- **Administration** : un responsable Tata Golden ajoute les bureaux, crée des invitations temporaires destinées à une adresse vérifiée et peut couper un accès. Un développeur admin dispose d’un écran technique, sans accès automatique aux colis ou aux invitations. Un éventuel rôle d’agence est attribué séparément. Ni le responsable ni le développeur ne connaît le mot de passe des opérateurs. L’employé ou le conducteur utilise [l’entrée commune de l’équipe](https://duperopope.github.io/colispret/#equipe). Vérifiez son adresse avant de créer l’invitation : le titulaire de cette adresse confirmée sera affecté au bureau et au rôle choisis à sa prochaine connexion. S’il est déjà connecté sans affectation, il peut choisir **Vérifier mon accès**. Aucune invitation par e-mail n’est émise lors de la création de l’accès ; le courriel de confirmation de la première inscription est distinct. En cas d’erreur d’adresse, annulez immédiatement l’invitation encore en attente, ou suspendez le compte s’il a déjà été activé.
- **Droits administrateur** : séparés du rôle opérationnel et réservés au parcours du propriétaire avec double vérification. Pour un compte éligible existant, l’approbation vise ce compte, sans recréation de l’identité. Ne transmettez aucun code de secours ou secret dans un canal public.
- **Déploiement** : appliquer `202612170002_team_email_activation.sql` avant la nouvelle interface. Garder la confirmation d’adresse obligatoire et vérifier la remise des courriels d’inscription avant l’ouverture à de nouveaux comptes. L’activation automatique concerne aussi les invitations opérateur existantes encore valides. Elle n’ajoute aucun droit au déploiement. Pour désactiver ce parcours, restaurer d’abord le client précédent puis révoquer l’exécution de `public.cp_activate_my_team()` au rôle `authenticated`. Les affectations déjà acceptées restent auditables et gérables dans Comptes.
- **Réserve** : corriger l’emplacement depuis la fiche du colis encore en réserve. C’est un déplacement à l’intérieur du même bureau ; le point de départ, le dernier passage scanné et le suivi client ne changent pas. Les mouvements restent traçables.
- **Passages scannés** : agence avant pose en réserve, conducteur à la prise en charge, bureau de réception à l’arrivée. Le serveur compare le QR avec l’identifiant attendu, contrôle rôle et étape, puis journalise l’identité authentifiée et son heure. Un QR ne contient aucune donnée client ; il n’accorde aucune permission. Un QR statique n’est pas à lui seul une attestation infalsifiable de présence physique.
- **Photo de pièce d’identité** : le parcours fictif ne reçoit aucun fichier réel. La remise pilote conserve le contrôle visuel et la preuve chiffrée locale. La collecte réelle et la conservation d’une photo d’identité ne doivent pas être activées sans validation des finalités, des destinataires, de la durée et du cadre des accès depuis le Maroc.
