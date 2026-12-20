// Source : https://annuaire-entreprises.data.gouv.fr/entreprise/932800352
// L’établissement de dépôt et le siège social sont distincts.
const siren = '932 800 352';
const depotSiret = siren+' 00035';
const officeSiret = siren+' 00019';
export const agency = `TATA GOLDEN 42 · 77 rue Antoine Durafour, 42100 Saint-Étienne · SIRET ${depotSiret}`;
// Greffe : https://www.pappers.fr/entreprise/tata-golden-932800352
export const company = `TATA GOLDEN · SAS au capital de 1 000 € · SIREN ${siren} · RCS Lyon`;
export const registeredOffice = `Siège : 57 B rue Racine, 69100 Villeurbanne · SIRET ${officeSiret}`;
export const labelLegal = `TATA GOLDEN · SIREN ${siren} · SIRET agence ${depotSiret}`;

// Conserver chaque version pour les réimpressions. Toute modification crée une nouvelle clé.
export const RECEIPT_VERSION = 'TG-DEPOT-04-AGENCE';
export const CUSTOMS_RECEIPT_VERSION = 'TG-DEPOT-03-DOUANE';
export const PREVIOUS_RECEIPT_VERSION = 'TG-DEPOT-02-CONSIGNES';
export const LEGACY_RECEIPT_VERSION = 'TG-DEPOT-01-PROJET';
const editions = {
  [LEGACY_RECEIPT_VERSION]: [
    ['Déclaration', 'L’expéditeur vérifie les coordonnées et déclare le contenu du colis avant le dépôt.'],
    ['Interdiction', 'Les produits dangereux ne sont pas acceptés. En cas de doute, suspendre le dépôt pour vérification.'],
    ['Colis SHEIN et autres commandes en ligne', 'Faire confirmer leur admissibilité par l’agence avant le dépôt.'],
    ['Retrait', 'Au point de dépôt, le destinataire présente une pièce d’identité et signe lors de la remise.'],
  ],
  [PREVIOUS_RECEIPT_VERSION]: [
    ['Déclaration', 'Avant le dépôt, vérifiez les coordonnées et déclarez le contenu. Déclarez sa valeur à l’agence si elle dépasse 50 € ou, pour une valeur exprimée en dirhams, 500 DH.'],
    ['Produits interdits', 'Les produits dangereux, illicites ou prohibés ne sont pas acceptés. L’expéditeur répond de sa déclaration auprès de la douane et des autorités compétentes.'],
    ['Retrait', 'Le destinataire présente une pièce d’identité et signe lors de la remise.'],
    ['Incident', 'Contactez rapidement l’agence avec votre bon de dépôt et le numéro de suivi.'],
  ],
  [CUSTOMS_RECEIPT_VERSION]: [
    ['Responsabilité de l’expéditeur', 'Je réponds du contenu déposé et de l’exactitude des informations fournies. Je remets les justificatifs et autorisations exigés au départ, en transit et à l’arrivée. Ce bon ne remplace pas la déclaration en douane. Tata Golden conserve ses propres obligations.'],
    ['Interdictions', 'Colis SHEIN interdits par Tata Golden. Produits dangereux, illicites ou prohibés refusés.', 'alert'],
    ['Médicaments', 'Acceptés uniquement après accord de l’agence et vérification des justificatifs et autorisations requis pour le trajet. Sans ces vérifications, l’envoi est refusé.', 'alert'],
    ['Valeur à déclarer à l’agence', 'Au-delà de 50 € ou de 500 DH selon la devise. Ce seuil ne dispense d’aucune formalité douanière.', 'alert'],
    ['', 'إلى كانت قيمة الطرد كتفوت 500 درهم، خاصك تصرّح بها عند الوكالة. هاد التصريح ما كيعوّضش تصريح الجمارك.', 'ary'],
    ['Indemnisation en cas de perte', 'L’indemnité est déterminée selon les règles applicables au transport. Déclarer la valeur à l’agence ne vaut ni assurance ni déclaration de valeur sur la lettre de voiture.', 'alert'],
    ['Réclamation', 'Signalez sans attendre tout problème à l’agence avec le bon et le numéro de suivi. Si le dommage est visible, indiquez-le dès la remise. Les droits et délais applicables restent inchangés.'],
    ['Retrait', 'Le destinataire présente une pièce d’identité et signe lors de la remise.'],
    ['Valeur déclarée (si requise)', '__________________   ☐ EUR   ☐ MAD'],
  ],
  [RECEIPT_VERSION]: [
    ['Interdictions', 'Colis SHEIN interdits. Produits dangereux, illicites ou prohibés refusés.', 'alert'],
    ['Médicaments', 'Acceptés sous conditions, après accord de l’agence et vérification des documents exigés.'],
    ['Valeur à déclarer', 'Tout colis d’une valeur supérieure à 50 € ou à 500 DH, selon la devise, doit être déclaré à l’agence.', 'alert'],
    ['', 'إلى كانت قيمة الطرد كتفوت 50 أورو ولا 500 درهم، حسب العملة، خاصك تصرّح بها عند الوكالة.', 'ary'],
    ['Indemnisation en cas de perte', 'L’indemnité est calculée selon les règles applicables au transport.', 'alert'],
    ['Réclamation', 'Contactez l’agence dès que possible avec ce bon. Si le dommage est visible, signalez-le lors de la remise. Les délais légaux applicables restent inchangés.'],
    ['Retrait', 'Le destinataire présente une pièce d’identité et signe lors de la remise.'],
    ['Valeur déclarée (si requise)', '__________________   ☐ EUR   ☐ MAD'],
  ],
};
export const knownReceiptVersion = v=> typeof v==='string' && Object.hasOwn(editions,v);
export function receiptDetails(events) {
  const deposit = events?.find(e=>e.status==='received');
  const version = deposit ? (deposit.termsVersion ?? LEGACY_RECEIPT_VERSION) : RECEIPT_VERSION;
  if(!knownReceiptVersion(version))throw new Error('Version des conditions de dépôt introuvable. Réimpression impossible.');
  const received = deposit ? new Intl.DateTimeFormat('fr-FR',{
    timeZone:'Europe/Paris', dateStyle:'short', timeStyle:'short',
  }).format(new Date(deposit.at))+' (Paris)' : 'Non enregistré';
  return {version,terms:editions[version],received,actor:deposit?.actorId||'À compléter'};

}
