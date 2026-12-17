# Courriels d’accès de ColisPrêt

Deux opérations distinctes :
- Une invitation d’équipe associe une adresse saisie par un administrateur à un rôle et à un bureau. Sa création ne prouve pas qu’un courriel a été expédié.
- Supabase Auth vérifie l’adresse du titulaire lors d’une inscription. Activer le relais SMTP rétablit ces messages de vérification ; cela n’envoie pas à lui seul un courriel lors de la création d’une invitation d’équipe.

## Configuration unique avant mise en production

1. Choisir une adresse d’expédition Tata Golden, sur un domaine dont l’entreprise maîtrise les réglages DNS. Authentifier ce domaine chez le prestataire de courriel transactionnel, et désactiver son suivi des clics pour les liens d’authentification.
2. Dans [Authentication → Email → SMTP](https://supabase.com/dashboard/project/npduxphuhsalmkmlhebs/auth/smtp), saisir l’hôte, le port, l’utilisateur SMTP et son secret via le tableau de bord. N’utiliser ni mot de passe de boîte personnelle, ni secret dans le code ou le chat.
3. Dans [Authentication → URL Configuration](https://supabase.com/dashboard/project/npduxphuhsalmkmlhebs/auth/url-configuration), vérifier que le site et le retour autorisé correspondent à `https://duperopope.github.io/colispret/`. Conserver l’obligation de confirmer l’adresse et la double vérification des administrateurs.
4. Recette avec une boîte externe de test contrôlée par Tata Golden : demander une inscription via **Équipe**, constater la réception, vérifier que le lien revient au site public, se connecter, puis vérifier le rôle attribué. Refaire avec un compte existant, une invitation annulée et une adresse différente. Ne pas utiliser une adresse cliente pour cette recette.
5. Pour ajouter l’envoi à la création d’une invitation d’équipe, prévoir un envoi serveur réservé aux administrateurs et lié à une invitation en attente. Le message dirige vers l’espace Équipe ; il ne divulgue ni code privilégié, ni données sur les colis. Indiquer « transmis au service d’envoi » seulement après acceptation, et afficher une erreur récupérable en cas de refus. Tester séparément la réception et les répétitions d’envoi.

[Documentation Supabase sur le relais SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

## Retour arrière

L’envoi peut être suspendu au niveau du service de courriel sans désactiver la confirmation des adresses. Prévenir d’abord les opérateurs : les nouveaux comptes ne pourront pas confirmer leur adresse le temps de l’interruption. Ne supprimer aucun compte ni aucune invitation pour rétablir l’envoi.
