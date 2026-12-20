/**
 * /api/followups
 *
 * Security: worker identity from JWT; ASHAs see only their followups.
 */
import { getDb } from '@/lib/db'
import { NextResponse } from 'next/server'

export async function GET(request) {
  const db = getDb()
  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || 'pending'
  const patientId = searchParams.get('patient_id')
  const reportStatus = searchParams.get('report_status')
  const admittedOnly = searchParams.get('admitted_only') === '1'

  const sessionWorkerId = request.headers.get('x-worker-id')
  const sessionRole = request.headers.get('x-worker-role')

  let query = `
    SELECT f.*, p.name as patient_name, p.village, p.risk_level, p.category,
      p.allocated_doctor_id,
      d.name as doctor_name,
      d.specialty as doctor_specialty,
      d.hospital as doctor_hospital
    FROM followups f
    LEFT JOIN patients p ON f.patient_id = p.id
    LEFT JOIN doctors d ON COALESCE(f.examined_by_doctor_id, p.allocated_doctor_id) = d.id
    WHERE 1=1
  `
  const params = []

  if (status !== 'all') {
    query += ' AND f.status = ?'
    params.push(status)
  }

  if (status === 'completed') {
    query += " AND f.doctor_report IS NOT NULL AND TRIM(f.doctor_report) != ''"
  }

  if (patientId) {
    query += ' AND f.patient_id = ?'
    params.push(patientId)
  }

  if (reportStatus) {
    query += ' AND f.report_status = ?'
    params.push(reportStatus)
  }

  if (admittedOnly || sessionRole === 'patient') {
    query += " AND f.report_status = 'admitted'"
  }

  if (sessionRole === 'supervisor') {
    const filterWorkerId = searchParams.get('worker_id')
    if (filterWorkerId) { query += ' AND f.worker_id = ?'; params.push(filterWorkerId) }
  } else {
    query += ' AND f.worker_id = ?'
    params.push(sessionWorkerId)
  }

  query += status === 'completed' ? ' ORDER BY f.completed_at DESC' : ' ORDER BY f.due_date ASC'

  const followups = db.prepare(query).all(...params)
  return NextResponse.json(followups)
}

export async function POST(request) {
  const db = getDb()
  const body = await request.json()
  const sessionWorkerId = request.headers.get('x-worker-id')
  const sessionRole = request.headers.get('x-worker-role')

  // Verify the patient belongs to this worker (supervisors may log follow-ups for any patient)
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(body.patient_id)
  if (!patient) {
    return NextResponse.json({ error: 'रुग्ण आढळला नाही.' }, { status: 404 })
  }
  if (sessionRole !== 'supervisor' && String(patient.worker_id) !== sessionWorkerId) {
    return NextResponse.json(
      { error: 'आपण फक्त आपल्या रुग्णांसाठी फॉलो-अप नोंदवू शकता.' },
      { status: 403 }
    )
  }

  const stmt = db.prepare(`
    INSERT INTO followups (patient_id, worker_id, due_date, type, notes)
    VALUES (?, ?, ?, ?, ?)
  `)
  const result = stmt.run(
    body.patient_id, sessionWorkerId, body.due_date,
    body.type || 'antenatal', body.notes || ''
  )
  return NextResponse.json({ id: result.lastInsertRowid, success: true })
}

export async function PATCH(request) {
  const db = getDb()
  const body = await request.json()
  const sessionWorkerId = request.headers.get('x-worker-id')
  const sessionRole = request.headers.get('x-worker-role')

  // Ensure the followup belongs to the authenticated worker (unless supervisor)
  const followup = db.prepare('SELECT * FROM followups WHERE id = ?').get(body.id)
  if (!followup) {
    return NextResponse.json({ error: 'Follow-up आढळला नाही.' }, { status: 404 })
  }
  if (sessionRole !== 'supervisor' && String(followup.worker_id) !== sessionWorkerId) {
    return NextResponse.json({ error: 'अनधिकृत प्रवेश.' }, { status: 403 })
  }

  // Admin admitting a doctor's examination report so the patient can view it
  if (body.action === 'admit') {
    db.prepare(`
      UPDATE followups
      SET report_status = 'admitted',
          admin_admitted_at = datetime('now')
      WHERE id = ?
    `).run(body.id)
    return NextResponse.json({ success: true, report_status: 'admitted' })
  }

  // Admin rejecting a report with optional comment so the doctor can edit & resubmit
  if (body.action === 'reject') {
    const comment = (body.admin_comment || '').trim()
    db.prepare(`
      UPDATE followups
      SET report_status = 'rejected',
          admin_comment = ?
      WHERE id = ?
    `).run(comment, body.id)
    return NextResponse.json({ success: true, report_status: 'rejected' })
  }

  const doctorReport = (body.doctor_report || '').trim()
  const diagnosis = (body.diagnosis || '').trim()
  const prescriptionDosage = (body.prescription_dosage || '').trim()
  const examinedBp = (body.examined_bp || '').trim()
  const examinedHeartRate = (body.examined_heart_rate || '').trim()
  const examinedTemp = (body.examined_temp || '').trim()
  const examinedSpo2 = (body.examined_spo2 || '').trim()

  if (!diagnosis || !prescriptionDosage || !examinedBp || !examinedHeartRate || !examinedTemp || !examinedSpo2 || doctorReport.length < 5) {
    return NextResponse.json(
      { error: 'Please fill all compulsory clinical fields: Diagnosis, Prescription (ml/mg), BP, Heart Rate, Temp, SpO2, and Clinical Notes.' },
      { status: 400 }
    )
  }

  const patient = db.prepare('SELECT allocated_doctor_id FROM patients WHERE id = ?').get(followup.patient_id)
  const examinedByDoctorId = body.examined_by_doctor_id || patient?.allocated_doctor_id || null
  const combinedVitals = [
    examinedBp ? `BP: ${examinedBp}` : '',
    examinedHeartRate ? `HR: ${examinedHeartRate} bpm` : '',
    examinedTemp ? `Temp: ${examinedTemp}` : '',
    examinedSpo2 ? `SpO2: ${examinedSpo2}%` : '',
    (body.examined_vitals || '').trim(),
  ].filter(Boolean).join(' · ')

  db.prepare(`
    UPDATE followups
    SET status = 'completed',
        completed_at = datetime('now'),
        doctor_report = ?,
        diagnosis = ?,
        prescription_dosage = ?,
        examined_bp = ?,
        examined_heart_rate = ?,
        examined_temp = ?,
        examined_spo2 = ?,
        examined_vitals = ?,
        examined_by_doctor_id = ?,
        report_status = 'pending_admin',
        admin_comment = NULL
    WHERE id = ?
  `).run(
    doctorReport || diagnosis,
    diagnosis,
    prescriptionDosage,
    examinedBp,
    examinedHeartRate,
    examinedTemp,
    examinedSpo2,
    combinedVitals,
    examinedByDoctorId,
    body.id
  )
  return NextResponse.json({ success: true, report_status: 'pending_admin' })
}
