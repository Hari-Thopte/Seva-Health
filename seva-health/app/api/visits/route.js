import { getDb } from '@/lib/db'
import { NextResponse } from 'next/server'
import { parseMarathiClinicalText } from '@/lib/clinicalParser'
import { allocateDoctorForProblem } from '@/lib/doctorAllocator'
import { sendPatientNotificationSMS } from '@/lib/sms'

export async function GET(request) {
  const db = getDb()
  const { searchParams } = new URL(request.url)

  const sessionWorkerId = request.headers.get('x-worker-id')
  const sessionRole = request.headers.get('x-worker-role')
  const patientId = searchParams.get('patient_id')

  let query = `
    SELECT v.*, p.name as patient_name, p.village, p.risk_level, w.name as worker_name,
      d.name as allocated_doctor_name,
      d.specialty as allocated_doctor_specialty,
      d.hospital as allocated_doctor_hospital
    FROM visits v
    LEFT JOIN patients p ON v.patient_id = p.id
    LEFT JOIN workers w ON v.worker_id = w.id
    LEFT JOIN doctors d ON COALESCE(v.allocated_doctor_id, p.allocated_doctor_id) = d.id
    WHERE 1=1
  `
  const params = []

  if (sessionRole === 'supervisor') {
    const filterWorkerId = searchParams.get('worker_id')
    if (filterWorkerId) { query += ' AND v.worker_id = ?'; params.push(filterWorkerId) }
  } else {
    query += ' AND v.worker_id = ?'
    params.push(sessionWorkerId)
  }

  if (patientId) { query += ' AND v.patient_id = ?'; params.push(patientId) }
  query += ' ORDER BY v.visit_date DESC LIMIT 50'

  const visits = db.prepare(query).all(...params)
  return NextResponse.json(visits)
}

export async function POST(request) {
  const db = getDb()
  const body = await request.json()

  const sessionWorkerId = request.headers.get('x-worker-id')
  const sessionRole = request.headers.get('x-worker-role')

  // Verify the patient belongs to this worker (supervisors may log visits for any patient)
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(body.patient_id)
  if (!patient) {
    return NextResponse.json({ error: 'रुग्ण आढळला नाही.' }, { status: 404 })
  }
  if (sessionRole !== 'supervisor' && String(patient.worker_id) !== sessionWorkerId) {
    return NextResponse.json(
      { error: 'आपण फक्त आपल्या रुग्णांसाठी भेट नोंदवू शकता.' },
      { status: 403 }
    )
  }

  // ── Recompute clinical flags server-side — never trust client-supplied flags ──
  const transcript = body.voice_transcript || ''
  const parsed = parseMarathiClinicalText(transcript)

  // Merge parsed measurements; prefer body values if parser found nothing
  const bp_systolic  = parsed.bp_systolic  ?? (body.bp_systolic  || null)
  const bp_diastolic = parsed.bp_diastolic ?? (body.bp_diastolic || null)
  const weight       = parsed.weight       ?? (body.weight       || null)

  // Server-authoritative flags from the clinical parser
  const serverFlags = parsed.flags.join(',')

  // Allocate appropriate doctor based on patient's problem, flags, and category
  const doctors = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all()
  const allocatedDoctor = allocateDoctorForProblem(
    `${transcript} ${body.notes || ''}`,
    patient.category,
    parsed.flags,
    doctors
  )
  const allocatedDoctorId = allocatedDoctor ? allocatedDoctor.id : null

  const stmt = db.prepare(`
    INSERT INTO visits (patient_id, worker_id, visit_date, voice_transcript, bp_systolic, bp_diastolic, weight, notes, flags, allocated_doctor_id)
    VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?)
  `)
  const result = stmt.run(
    body.patient_id,
    sessionWorkerId,
    transcript,
    bp_systolic,
    bp_diastolic,
    weight,
    body.notes || '',
    serverFlags,
    allocatedDoctorId
  )

  // Update patient phone if provided/updated by worker
  const cleanPhone = String(body.patient_phone || patient.phone || '').replace(/\D/g, '').slice(-10)
  if (body.patient_phone && cleanPhone.length === 10 && cleanPhone !== patient.phone) {
    db.prepare('UPDATE patients SET phone = ? WHERE id = ?').run(cleanPhone, body.patient_id)
  }

  // Update patient risk level, next_followup, and allocated doctor from server-computed flags
  let risk = 'low'
  if (
    parsed.flags.includes('HIGH_BP') ||
    parsed.flags.includes('TEEN_PREGNANCY') ||
    parsed.flags.includes('MALNUTRITION') ||
    parsed.flags.includes('FEVER')
  ) {
    risk = 'high'
  } else if (parsed.flags.includes('UNDERWEIGHT') || parsed.flags.includes('ANEMIA')) {
    risk = 'medium'
  }

  const defaultOffsetDays = risk === 'high' ? 2 : risk === 'medium' ? 4 : 7
  const defaultFollowupDate = new Date(Date.now() + defaultOffsetDays * 86400000).toISOString().split('T')[0]
  const followUpDate = (typeof body.next_followup === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.next_followup.trim()))
    ? body.next_followup.trim()
    : (patient.next_followup || defaultFollowupDate)

  if (risk !== 'low') {
    db.prepare("UPDATE patients SET risk_level = ?, last_visit = datetime('now'), next_followup = ?, allocated_doctor_id = COALESCE(?, allocated_doctor_id) WHERE id = ?")
      .run(risk, followUpDate, allocatedDoctorId, body.patient_id)
  } else {
    db.prepare("UPDATE patients SET last_visit = datetime('now'), next_followup = ?, allocated_doctor_id = COALESCE(?, allocated_doctor_id) WHERE id = ?")
      .run(followUpDate, allocatedDoctorId, body.patient_id)
  }

  // Ensure a pending hospital follow-up entry exists for this date
  const existingFollowup = db.prepare(
    "SELECT id FROM followups WHERE patient_id = ? AND due_date = ? AND status = 'pending' LIMIT 1"
  ).get(body.patient_id, followUpDate)
  if (!existingFollowup) {
    const docLabel = allocatedDoctor ? `${allocatedDoctor.name} (${allocatedDoctor.hospital})` : 'PHC Doctor'
    db.prepare(`
      INSERT INTO followups (patient_id, worker_id, due_date, type, status, notes)
      VALUES (?, ?, ?, ?, 'pending', ?)
    `).run(
      body.patient_id,
      sessionWorkerId,
      followUpDate,
      patient.category === 'child' ? 'child_health' : 'antenatal',
      `रुग्णालय तपासणी (${docLabel})`
    )
  }

  // Send SMS to patient with allocated doctor and hospital follow-up date
  let smsNotification = null
  if (cleanPhone.length === 10 && allocatedDoctor) {
    const smsText = `[ASHA]: नमस्कार ${patient.name}, आपली आरोग्य तपासणी नोंदवली आहे. नेमलेले डॉक्टर: ${allocatedDoctor.name} (${allocatedDoctor.specialty}, ${allocatedDoctor.hospital}). पुढील रुग्णालय तपासणी दिनांक: ${followUpDate}. - सेवा आरोग्य`
    smsNotification = await sendPatientNotificationSMS({ phone: cleanPhone, message: smsText })
  }

  return NextResponse.json({
    id: result.lastInsertRowid,
    success: true,
    parsedFlags: parsed.flags,
    parsedExplanations: parsed.explanations,
    allocatedDoctor,
    followUpDate,
    smsNotification,
  })
}
