import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeMarathiDigits,
  extractBloodPressure,
  extractWeight,
  parseMarathiClinicalText,
} from '../lib/clinicalParser.js'

test('normalizeMarathiDigits converts Devanagari numerals to ASCII', () => {
  assert.equal(normalizeMarathiDigits('१४०/९०'), '140/90')
  assert.equal(normalizeMarathiDigits('वजन ४२.५ किलो'), 'वजन 42.5 किलो')
})

test('detects HIGH_BP from Devanagari BP reading >= 140/90', () => {
  const result = parseMarathiClinicalText('सविता ताईंची भेट घेतली. रक्तदाब १४०/९० आहे.')
  assert.equal(result.bp_systolic, 140)
  assert.equal(result.bp_diastolic, 90)
  assert.ok(result.flags.includes('HIGH_BP'))
  assert.ok(result.hasObservations)
})

test('does not flag normal BP reading (120/80, 55 kg)', () => {
  const result = parseMarathiClinicalText('नियमित प्रसूतीपूर्व तपासणी केली. रक्तदाब १२०/८०, वजन ५५ किलो, आई आणि बाळाचे आरोग्य सामान्य आहे.')
  assert.equal(result.bp_systolic, 120)
  assert.equal(result.bp_diastolic, 80)
  assert.equal(result.weight, 55)
  assert.deepEqual(result.flags, [])
})

test('detects UNDERWEIGHT when maternal weight < 45 kg', () => {
  const result = parseMarathiClinicalText('अनिता ताईंची तपासणी केली. वजन ४२ किलो आहे.')
  assert.equal(result.weight, 42)
  assert.ok(result.flags.includes('UNDERWEIGHT'))
})

test('does NOT falsely flag UNDERWEIGHT on unrelated "कमी" phrases', () => {
  const result = parseMarathiClinicalText('कमी वेळेत तपासणी पूर्ण झाली, त्रास कमी आहे.')
  assert.equal(result.flags.includes('UNDERWEIGHT'), false)
})

test('detects FEVER from high temperature in Marathi', () => {
  const result = parseMarathiClinicalText('रुग्णाला तीव्र ताप १०१ फॅरनहाइट आणि थंडी भरली आहे.')
  assert.equal(result.temperature, 101)
  assert.ok(result.flags.includes('FEVER'))
})

test('detects MALNUTRITION and TEEN_PREGNANCY protocols', () => {
  const mal = parseMarathiClinicalText('बालकाचा दंड घेर कमी (MUAC लाल पट्टी) आणि कुपोषण आढळले.')
  assert.ok(mal.flags.includes('MALNUTRITION'))

  const teen = parseMarathiClinicalText('अल्पवयीन गर्भधारणा वय १७ वर्षे नोंदवली.')
  assert.ok(teen.flags.includes('TEEN_PREGNANCY'))
})

test('respects explicit negation and normal BP override', () => {
  const bpNormal = extractBloodPressure('118/78', 'रक्तदाब सामान्य आहे ११८/७८')
  assert.equal(bpNormal.detectedFlag, null)

  const noWeightIssue = extractWeight('', 'वजन कमी नाही')
  assert.equal(noWeightIssue.detectedFlag, null)
})

test('handles empty or whitespace input safely', () => {
  const empty = parseMarathiClinicalText('   ')
  assert.deepEqual(empty.flags, [])
  assert.equal(empty.hasObservations, false)
})
