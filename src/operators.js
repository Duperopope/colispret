// Local, self-declared identifiers. These checks do not authenticate a person
// or make events tamper-proof. Never use a matricule as a password or token.
const stageRoles = {
  received: 'agency', labelled: 'agency', stored: 'agency',
  collected: 'carrier', transit: 'carrier',
  depot: 'depot', delivered: 'depot'
}
const prefixes = {agency: 'TG', carrier: 'TR', depot: 'DP'}

export function roleForStage(status) {
  if (typeof status !== 'string' || !Object.hasOwn(stageRoles, status)) {
    throw new Error('Étape sans rôle opérateur.')
  }
  return stageRoles[status]
}

function prefixFor(role) {
  if (typeof role !== 'string' || !Object.hasOwn(prefixes, role)) {
    throw new Error('Rôle opérateur inconnu.')
  }
  return prefixes[role]
}

export function operatorHint(role) {
  return prefixFor(role) + '-0001'
}

export function validateOperatorId(value, role) {
  const prefix = prefixFor(role)
  const match = typeof value === 'string' && value.length <= 24 &&
    /^ *([a-zA-Z]{2})[ -]?(\d{4,8}) *$/.exec(value)
  if (!match || match[1].toUpperCase() !== prefix || Number(match[2]) === 0) {
    throw new Error(`Matricule attendu : ${prefix} suivi de 4 à 8 chiffres, par exemple ${operatorHint(role)}. Le numéro zéro est réservé.`)
  }
  // One canonical value for the same number regardless of leading zeros.
  return prefix + '-' + String(Number(match[2])).padStart(4, '0')
}
