# Tarifs et estimation de transport

- Réglages → Tarifs : seuls les administrateurs, après double authentification, peuvent consulter et modifier les tarifs. Une règle s’applique à un bureau de départ et à un sens de transport, éventuellement à une ville et à un agent du bureau. Le minimum est réglable par colis ou par bon.
- Au comptoir : après avoir saisi la ville et le poids de chaque colis, « Estimer le prix du transport » charge les tarifs actifs autorisés pour la session. Le montant est calculé dans la devise de la règle, sans conversion. Une règle d’agent prime sur une règle de bureau, et dans chaque catégorie une règle exacte de ville prime sur le tarif général.
- Aucun tarif réel n’est préinstallé. Si la règle manque ou ne peut pas être lue, le colis peut quand même être enregistré. L’estimation ne déclenche ni encaissement, ni écriture, ni facture, et ne modifie aucun bordereau.
- Avant toute facturation : valider les règles de caisse, la fiscalité et les mentions applicables des deux côtés, la numérotation des factures et les avoirs. Le serveur doit recalculer puis conserver le prix, les règles appliquées et les données de l’émetteur ; le montant affiché par le navigateur ne fait pas foi.
- Migration additive et non destructive : appliquer d’abord en recette avec les tests `supabase/tests/pricing.sql`. Vérifier ensuite `node tests/tariff-flow-ui.mjs` (Chromium local, backend simulé) avant toute mise en ligne. Aucun besoin de toucher à la production pour cette recette.

## Impression et passage à la facture

L’agent peut ouvrir une estimation imprimable distincte, titrée « Estimation non facturée ». Elle affiche seulement le trajet, la destination, les quantités, le poids, les paramètres de prix et le total estimé. Aucune coordonnée client ni numéro de facture. Impression/PDF par le navigateur, sans sauvegarde serveur ni envoi automatique.

Pour activer l’émission réelle, demander à Tata Golden un seul retour validé par son comptable : **quelle entité facture pour chaque bureau de départ, et quel traitement fiscal validé faut-il appliquer selon le trajet et le client ?** Joindre les coordonnées officielles de chaque émetteur et, idéalement, un exemple de facture anonymisé ou les mentions et règles de numérotation validées. Sans ces éléments, ne pas inventer d’émetteur, de traitement fiscal, de taxe ni de numérotation.
