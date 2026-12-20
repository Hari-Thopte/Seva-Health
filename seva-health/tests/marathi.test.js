import test from 'node:test'
import assert from 'node:assert/strict'
import {
  toMarathiName,
  toMarathiVillage,
  toMarathiInitial,
  toMarathiFollowupType,
  toMarathiDigits,
} from '../lib/marathi.js'

test('toMarathiName maps known workers/patients and preserves Marathi strings', () => {
  assert.equal(toMarathiName('Sunita Pawar'), 'सुनिता पवार')
  assert.equal(toMarathiName('सुनिता पवार'), 'सुनिता पवार')
  assert.equal(toMarathiName(''), '')
})

test('toMarathiVillage maps Junnar block villages', () => {
  assert.equal(toMarathiVillage('Ambegaon'), 'आंबेगाव')
  assert.equal(toMarathiVillage('Otur'), 'ओतूर')
})

test('toMarathiDigits converts ASCII numbers to Devanagari digits', () => {
  assert.equal(toMarathiDigits('140/90'), '१४०/९०')
  assert.equal(toMarathiDigits(42), '४२')
  assert.equal(toMarathiDigits(null), '')
})

test('toMarathiInitial and toMarathiFollowupType return expected Marathi labels', () => {
  assert.equal(toMarathiInitial('Sunita Pawar'), 'सु')
  assert.equal(toMarathiFollowupType('antenatal'), 'प्रसूतीपूर्व तपासणी')
  assert.equal(toMarathiFollowupType('child_health'), 'बाल आरोग्य तपासणी')
})
