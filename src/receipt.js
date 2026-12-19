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
export const RECEIPT_VERSION = 'TG-DEPOT-02-CONSIGNES';
export const LEGACY_RECEIPT_VERSION = 'TG-DEPOT-01-PROJET';
const editions = {
  [LEGACY_RECEIPT_VERSION]: [
    ['Déclaration', 'L’expéditeur vérifie les coordonnées et déclare le contenu du colis avant le dépôt.'],
    ['Interdiction', 'Les produits dangereux ne sont pas acceptés. En cas de doute, suspendre le dépôt pour vérification.'],
    ['Colis SHEIN et autres commandes en ligne', 'Faire confirmer leur admissibilité par l’agence avant le dépôt.'],
    ['Retrait', 'Au point de dépôt, le destinataire présente une pièce d’identité et signe lors de la remise.'],
  ],
  [RECEIPT_VERSION]: [
    ['Déclaration', 'Avant le dépôt, vérifiez les coordonnées et déclarez le contenu. Déclarez sa valeur à l’agence si elle dépasse 50 € ou, pour une valeur exprimée en dirhams, 500 DH.'],
    ['Produits interdits', 'Les produits dangereux, illicites ou prohibés ne sont pas acceptés. L’expéditeur répond de sa déclaration auprès de la douane et des autorités compétentes.'],
    ['Retrait', 'Le destinataire présente une pièce d’identité et signe lors de la remise.'],
    ['Incident', 'Contactez rapidement l’agence avec votre bon de dépôt et le numéro de suivi.'],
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
