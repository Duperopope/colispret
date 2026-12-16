# Tata Golden — liste de mise en service

## Ce qui est vérifié

- L’accueil Tata Golden propose deux parcours : **Suivre un colis** avec le numéro imprimé sur le bordereau, et **Connexion** pour l’équipe. Le suivi public ne renvoie que des étapes et des dates. Le mode local n’est plus proposé ; cette refonte ne supprime pas les anciennes données du navigateur.
- Le propriétaire (Samir, adresse autorisée en base, jamais dans le code public) est le seul emplacement administrateur réservé pour le démarrage. Il doit confirmer son adresse puis activer une application d’authentification. Un administrateur Tata Golden peut ensuite être invité par le propriétaire si nécessaire.
- Les administrateurs protégés peuvent gérer bureaux, coordonnées d’exploitants, rôles, invitations et suspensions. Le serveur requiert l’authentification renforcée pour l’administration. Le rôle d’administration ne simule pas les scans des employés.
- Les opérateurs ont un accès nominatif par rôle et périmètre. La pagination ne masque pas un vieux colis au scanner : une recherche par identifiant vérifie les droits côté serveur. Les mutations administratives sont auditées. Retour à l’accueil ou inactivité : la session équipe se ferme.
- Tests avec données fictives : profils d’agence, conducteur, dépôt, visiteur, compte suspendu, invitations, MFA, conflit de suivi, traces QR, impression et preuve fictive. L’envoi réel des confirmations et l’utilisation sur les appareils des bureaux restent à vérifier.

## Conditions à remplir avant les vrais colis

1. **Identité et récupération.** Configurer le relais de confirmation et récupération de Tata Golden (pas d’identifiant SMTP envoyé en chat ni commité). Vérifier une inscription et une récupération réelles avec des boîtes extérieures au projet, la redirection et le verrouillage d’un compte. Garder une procédure de récupération de l’accès administrateur si son téléphone est perdu. La messagerie intégrée Supabase ne suffit pas pour l’équipe externe.
2. **Recette opérationnelle.** Configurer au moins une agence, un transporteur et un dépôt ; faire circuler un dossier fictif sur les véritables téléphones et l’imprimante. Vérifier les trois scans, l’imprimante thermique, le bordereau de dépôt, le suivi public au numéro imprimé, les droits des bureaux et la reprise après panne. Ne jamais valider de statut au nom d’un autre opérateur.
3. **Documents et données.** Faire approuver les CG réelles et la règle pour les colis SHEIN. Définir les droits d’accès, les durées, la procédure de suppression et le cadre d’accès depuis le Maroc. Le parcours photo d’identité est fictif et ne doit pas servir pour une pièce réelle. Faire valider la nécessité et le coffre privé avant toute collecte de pièce. Ne pas envoyer de fichier d’identité ou de signature dans le dépôt Git, par messagerie non approuvée ou dans un backup non chiffré.
4. **Restauration et disponibilité.** Vérifier les conditions du plan d’hébergement, choisir disponibilité attendue et budget, mettre en place une sauvegarde chiffrée hors projet et tester une restauration. Les fichiers de preuve locaux ne sont pas inclus dans la base et nécessitent leur propre sauvegarde. Séparer recette et production avant la saisie de données réelles ; la mise en ligne du front ne valide pas à elle seule une mise en production.

Aucun paiement ni contrat d’hébergement supplémentaire n’a été engagé.
