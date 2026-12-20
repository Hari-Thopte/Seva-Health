import { getDb } from '@/lib/db'
import { getSession } from '@/lib/session'
import { NextResponse } from 'next/server'

export async function GET(request) {
  const db = getDb()
  const { searchParams } = new URL(request.url)
  let doctorId = searchParams.get('doctor_id')

  // Resolve caller identity from proxy headers or session cookie
  let workerRole = request.headers.get('x-worker-role') || ''
  let sessionDoctorId = request.headers.get('x-doctor-id') || ''
  if (!workerRole) {
    const session = await getSession(request)
    if (session) {
      workerRole = String(session.role || '')
      sessionDoctorId = session.doctor_id != null ? String(session.doctor_id) : ''
    }
  }

  // Doctors can ONLY view their own doctor profile and their own allocated patients/visits
  if (workerRole === 'doctor') {
    if (!sessionDoctorId) {
      return NextResponse.json({ error: 'डॉक्टर खाते लिंक केलेले नाही.' }, { status: 403 })
    }
    if (doctorId && String(doctorId) !== String(sessionDoctorId)) {
      return NextResponse.json(
        { error: 'तुम्ही फक्त तुमच्या स्वतःच्या रुग्णांची माहिती पाहू शकता.' },
        { status: 403 }
      )
    }
    doctorId = String(sessionDoctorId)
  }

  const doctors = workerRole === 'doctor'
    ? db.prepare(`
        SELECT d.*,
          (SELECT COUNT(*) FROM patients p WHERE p.allocated_doctor_id = d.id) as patient_count
        FROM doctors d
        WHERE d.id = ?
        ORDER BY d.id ASC
      `).all(sessionDoctorId)
    : db.prepare(`
        SELECT d.*,
          (SELECT COUNT(*) FROM patients p WHERE p.allocated_doctor_id = d.id) as patient_count
        FROM doctors d
        ORDER BY d.id ASC
      `).all()

  if (doctorId) {
    const patients = db.prepare(`
      SELECT p.*, w.name as worker_name,
        d.name as allocated_doctor_name,
        d.specialty as allocated_doctor_specialty,
        d.hospital as allocated_doctor_hospital
      FROM patients p
      LEFT JOIN workers w ON p.worker_id = w.id
      LEFT JOIN doctors d ON p.allocated_doctor_id = d.id
      WHERE p.allocated_doctor_id = ?
      ORDER BY CASE p.risk_level WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, p.last_visit DESC
    `).all(doctorId)

    const visits = db.prepare(`
      SELECT v.*, p.name as patient_name, p.village, p.risk_level
      FROM visits v
      LEFT JOIN patients p ON v.patient_id = p.id
      WHERE v.allocated_doctor_id = ? OR p.allocated_doctor_id = ?
      ORDER BY v.visit_date DESC, v.id DESC
      LIMIT 40
    `).all(doctorId, doctorId)

    return NextResponse.json({ doctors, patients, visits })
  }

  return NextResponse.json({ doctors })
}
