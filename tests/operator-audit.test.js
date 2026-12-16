import test from 'node:test'
import assert from 'node:assert/strict'
import {blankAddress, initialState, newId, validateState} from '../src/model.js'
import {encryptBackup, decryptBackup} from '../src/store.js'
import {advanceParcel} from '../src/workflow.js'

function history() {
  const id = newId()
  const draft = {
    id, ref:'TEST-001', order:'', createdAt:'2020-01-01T10:00:00.000Z', date:'2020-01-01',
    sender:{...blankAddress(), name:'Test envoi', address:'2 rue Exemple', postalCode:'42000', city:'Saint-Étienne'},
    recipient:{...blankAddress(), name:'Test', address:'1 rue Exemple', city:'Rabat', country:'Maroc'},
    clientId:'', carrier:'', tracking:'', weight:null, items:[], notes:'', status:'draft'
  }
  const stages = [
    {status:'received', actorId:'tg 1234', receiptGiven:true},
    {status:'labelled', actorId:'TG-1235'},
    {status:'stored', actorId:'TG-1235', location:'Zone B'},
    {status:'collected', actorId:'TR-1234', scannedId:id},
    {status:'transit', actorId:'TR-1234'},
    {status:'depot', actorId:'DP-1234', location:'Rabat'}
  ]
  return {...initialState(), parcels:[stages.reduce(advanceParcel, draft)]}
}

test('la sauvegarde chiffrée conserve les matricules de chaque relais', async () => {
  const state = history()
  const password = 'Exemple de test uniquement'
  const backup = await encryptBackup(state, password)
  assert.ok(!backup.includes('TG-1234'))
  const restored = await decryptBackup(backup, password)
  assert.deepEqual(restored.parcels[0].events, state.parcels[0].events)
  assert.deepEqual(restored.parcels[0].events.map(e => e.actorId),
    ['TG-1234','TG-1235','TG-1235','TR-1234','TR-1234','DP-1234'])
})

test('la validation de restauration rejette un enlèvement sans matricule transporteur cohérent', () => {
  const state = history()
  validateState(state)
  for (const patch of [{actorId:''}, {actorId:'DP-1234'}, {role:'depot'}, {role:'agency',actorId:'TG-1234'}]) {
    const changed = structuredClone(state)
    Object.assign(changed.parcels[0].events[3], patch)
    assert.throws(() => validateState(changed))
  }
})
