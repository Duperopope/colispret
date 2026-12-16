import test from 'node:test'
import assert from 'node:assert/strict'
import {operatorHint, roleForStage, validateOperatorId} from '../src/operators.js'

const roles = [
  ['agency', 'TG', ['received', 'labelled', 'stored']],
  ['carrier', 'TR', ['collected', 'transit']],
  ['depot', 'DP', ['depot', 'delivered']]
]

test('chaque étape impose le préfixe du métier attendu', () => {
  for (const [role, prefix, stages] of roles) {
    assert.equal(operatorHint(role), prefix + '-0001')
    for (const stage of stages) {
      assert.equal(roleForStage(stage), role)
      for (const [otherRole, otherPrefix] of roles) {
        const id = otherPrefix + '-0192'
        if (role === otherRole) assert.equal(validateOperatorId(id, role), id)
        else assert.throws(() => validateOperatorId(id, role), /Matricule/)
      }
    }
  }
})

test('normalise sans séparer plusieurs saisies du même matricule', () => {
  for (const value of ['TG-0042', 'tg0042', 'Tg 0042', ' tg-00000042 ']) {
    assert.equal(validateOperatorId(value, 'agency'), 'TG-0042')
  }
  assert.equal(validateOperatorId('tr99999999', 'carrier'), 'TR-99999999')
})

test('refuse les identifiants ambigus, les contrôles et les rôles inconnus', () => {
  for (const id of [null, 42, ['DP-0001'], '', '0042', 'DP-0000', 'DP00000000',
    'DP-123', 'DP-123456789', 'DP+1234', 'DP-1234\n', 'DP-12 34', 'DP-１２３４']) {
    assert.throws(() => validateOperatorId(id, 'depot'), /Matricule/)
  }
  for (const invalid of ['draft', 'constructor', '__proto__', null, ['agency'], ['stored']]) {
    assert.throws(() => roleForStage(invalid), /Étape/)
    assert.throws(() => operatorHint(invalid), /Rôle/)
    assert.throws(() => validateOperatorId('TG-0042', invalid), /Rôle/)
  }
})
