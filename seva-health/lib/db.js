import { DatabaseSync } from 'node:sqlite'
import path from 'path'
import os from 'os'
import fs from 'fs'

const isServerless = process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME || Boolean(process.env.LAMBDA_TASK_ROOT)

function getDatabasePath() {
  if (isServerless) {
    const tmpPath = path.join(os.tmpdir(), 'seva-health.db')
    const cwdPath = path.join(process.cwd(), 'seva-health.db')
    if (fs.existsSync(cwdPath) && !fs.existsSync(tmpPath)) {
      try {
        fs.copyFileSync(cwdPath, tmpPath)
      } catch (e) {
        console.warn('Failed to copy seed db to tmp:', e)
      }
    }
    return tmpPath
  }
  return path.join(process.cwd(), 'seva-health.db')
}

let db

export function getDb() {
  if (!db) {
    try {
      const dbPath = getDatabasePath()
      db = new DatabaseSync(dbPath)
    } catch (err) {
      console.warn('Failed to open file database, falling back to in-memory SQLite:', err)
      db = new DatabaseSync(':memory:')
    }
    if (!db.pragma) {
      db.pragma = (p) => db.exec(`PRAGMA ${p}`)
    }
    try {
      db.pragma('journal_mode = WAL')
    } catch (e) {}
    try {
      db.pragma('foreign_keys = ON')
    } catch (e) {}
    initSchema(db)
    seedData(db)
    seedDoctors(db)
    seedExtraSamplePatients(db)
  }
  return db
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      village TEXT,
      block TEXT,
      role TEXT DEFAULT 'asha',
      doctor_id INTEGER REFERENCES doctors(id),
      email TEXT,
      otp TEXT,
      otp_expires_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      specialty_code TEXT NOT NULL,
      hospital TEXT,
      phone TEXT,
      available INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      age INTEGER,
      phone TEXT,
      village TEXT,
      category TEXT DEFAULT 'pregnant',
      weeks_pregnant INTEGER,
      children_count INTEGER DEFAULT 0,
      risk_level TEXT DEFAULT 'low',
      worker_id INTEGER REFERENCES workers(id),
      last_visit DATETIME,
      next_followup DATETIME,
      notes TEXT,
      allocated_doctor_id INTEGER REFERENCES doctors(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER REFERENCES patients(id),
      worker_id INTEGER REFERENCES workers(id),
      visit_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      voice_transcript TEXT,
      bp_systolic INTEGER,
      bp_diastolic INTEGER,
      weight REAL,
      notes TEXT,
      flags TEXT,
      allocated_doctor_id INTEGER REFERENCES doctors(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS followups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER REFERENCES patients(id),
      worker_id INTEGER REFERENCES workers(id),
      due_date DATETIME NOT NULL,
      type TEXT DEFAULT 'antenatal',
      status TEXT DEFAULT 'pending',
      notes TEXT,
      doctor_report TEXT,
      diagnosis TEXT,
      prescription_dosage TEXT,
      examined_bp TEXT,
      examined_heart_rate TEXT,
      examined_temp TEXT,
      examined_spo2 TEXT,
      examined_vitals TEXT,
      examined_by_doctor_id INTEGER REFERENCES doctors(id),
      report_status TEXT DEFAULT 'pending_admin',
      admin_comment TEXT,
      admin_admitted_at DATETIME,
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `)

  try {
    db.exec(`ALTER TABLE workers ADD COLUMN doctor_id INTEGER REFERENCES doctors(id);`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE workers ADD COLUMN email TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE workers ADD COLUMN otp TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE workers ADD COLUMN otp_expires_at DATETIME;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE patients ADD COLUMN allocated_doctor_id INTEGER REFERENCES doctors(id);`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE visits ADD COLUMN allocated_doctor_id INTEGER REFERENCES doctors(id);`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN doctor_report TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_vitals TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_by_doctor_id INTEGER REFERENCES doctors(id);`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN diagnosis TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN prescription_dosage TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_bp TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_heart_rate TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_temp TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN examined_spo2 TEXT;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN report_status TEXT DEFAULT 'pending_admin';`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN admin_admitted_at DATETIME;`)
  } catch (e) {}
  try {
    db.exec(`ALTER TABLE followups ADD COLUMN admin_comment TEXT;`)
  } catch (e) {}

  try {
    db.exec(`
      UPDATE workers SET email = 'sunita.pawar@seva.gov.in', phone = '8329373147' WHERE (name = 'Sunita Pawar' OR name = 'सुनिता पवार');
      UPDATE workers SET email = 'rekha.shinde@seva.gov.in' WHERE (name = 'Rekha Shinde' OR name = 'रेखा शिंदे') AND (email IS NULL OR email = '');
      UPDATE workers SET email = 'kavita.jadhav@seva.gov.in' WHERE (name = 'Kavita Jadhav' OR name = 'कविता जाधव') AND (email IS NULL OR email = '');
      UPDATE workers SET email = 'priya.kulkarni@seva.gov.in' WHERE (name = 'Priya Kulkarni' OR name = 'प्रिया कुलकर्णी') AND (email IS NULL OR email = '');
      UPDATE workers SET email = 'desai.supervisor@seva.gov.in' WHERE (name = 'Supervisor Desai' OR name = 'पर्यवेक्षक देसाई') AND (email IS NULL OR email = '');
    `)
  } catch (e) {}
}

function seedDoctors(db) {
  const defaultDoctors = [
    ['Dr. Anjali Deshmukh', 'Obstetrics & Gynecology', 'maternal', 'Junnar Rural Hospital', '9822011001'],
    ['Dr. Rajesh Kulkarni', 'General Medicine & Cardiology', 'cardio', 'Ambegaon PHC', '9822011002'],
    ['Dr. Sneha Patil', 'Pediatrics & Nutrition', 'pediatric', 'Otur Sub-Centre', '9822011003'],
    ['Dr. Vikram Joshi', 'Infectious Disease & Fever', 'fever', 'Narayangaon PHC', '9822011004'],
    ['Dr. Meera Shinde', 'Emergency & Critical Care', 'emergency', 'Junnar Rural Hospital', '9822011005'],
    ['Dr. Amitabh Gokhale', 'Obstetrics & Gynecology', 'maternal', 'Manchar Sub-District Hospital', '9822011006'],
    ['Dr. Priya Bhosale', 'General Medicine & Cardiology', 'cardio', 'Junnar Rural Hospital', '9822011007'],
    ['Dr. Rohan Deshpande', 'Pediatrics & Nutrition', 'pediatric', 'Narayangaon PHC', '9822011008'],
    ['Dr. Kavita More', 'Infectious Disease & Fever', 'fever', 'Ambegaon PHC', '9822011009'],
    ['Dr. Suresh Chavan', 'Emergency & Critical Care', 'emergency', 'Otur Sub-Centre', '9822011010'],
  ]
  const insertDoc = db.prepare(`
    INSERT INTO doctors (name, specialty, specialty_code, hospital, phone, available)
    VALUES (?, ?, ?, ?, ?, 1)
  `)
  for (const [dName, dSpec, dCode, dHosp, dPhone] of defaultDoctors) {
    const exists = db.prepare('SELECT id FROM doctors WHERE phone = ? LIMIT 1').get(dPhone)
    if (!exists) {
      insertDoc.run(dName, dSpec, dCode, dHosp, dPhone)
    }
  }

  // Backfill any existing patients without an allocated doctor across all 10 doctors
  try {
    const cardioDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011002' LIMIT 1").get()
    const maternalDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011001' LIMIT 1").get()
    const pedDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011003' LIMIT 1").get()
    const feverDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011004' LIMIT 1").get()
    const emergencyDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011005' LIMIT 1").get()
    const gokhaleDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011006' LIMIT 1").get()
    const bhosaleDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011007' LIMIT 1").get()
    const deshpandeDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011008' LIMIT 1").get()
    const moreDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011009' LIMIT 1").get()
    const chavanDoc = db.prepare("SELECT id FROM doctors WHERE phone = '9822011010' LIMIT 1").get()

    if (cardioDoc && maternalDoc && pedDoc) {
      db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE allocated_doctor_id IS NULL AND (notes LIKE '%रक्तदाब%' OR notes LIKE '%BP%')").run(cardioDoc.id)
      if (bhosaleDoc) db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE name = 'सुजाता पाटील'").run(bhosaleDoc.id)
      if (deshpandeDoc) db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE name = 'कल्पना वाघमारे'").run(deshpandeDoc.id)
      db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE allocated_doctor_id IS NULL AND category = 'child'").run(pedDoc.id)
      if (emergencyDoc) {
        db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE allocated_doctor_id IS NULL AND notes LIKE '%अल्पवयीन%'").run(emergencyDoc.id)
      }
      if (chavanDoc) {
        db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE name = 'अनिता गायकवाड'").run(chavanDoc.id)
      }
      if (feverDoc) {
        db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE allocated_doctor_id IS NULL AND notes LIKE '%रक्तक्षय%'").run(feverDoc.id)
      }
      if (moreDoc) {
        db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE name = 'उमा क्षीरसागर'").run(moreDoc.id)
      }
      if (gokhaleDoc) {
        db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE name IN ('नंदा मोरे', 'सोनल जगताप')").run(gokhaleDoc.id)
      }
      db.prepare("UPDATE patients SET allocated_doctor_id = ? WHERE allocated_doctor_id IS NULL").run(maternalDoc.id)
    }

    // Backfill visits.allocated_doctor_id from their patient's allocated_doctor_id
    db.prepare(`
      UPDATE visits
      SET allocated_doctor_id = (
        SELECT p.allocated_doctor_id FROM patients p WHERE p.id = visits.patient_id
      )
      WHERE allocated_doctor_id IS NULL
    `).run()

    // Ensure each seeded doctor has a corresponding worker login account
    const allDoctors = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all()
    for (const doc of allDoctors) {
      const existingDocWorker = db.prepare('SELECT id, doctor_id, role FROM workers WHERE doctor_id = ? OR phone = ? LIMIT 1').get(doc.id, doc.phone)
      if (!existingDocWorker) {
        db.prepare(`
          INSERT INTO workers (name, phone, village, block, role, doctor_id)
          VALUES (?, ?, ?, ?, 'doctor', ?)
        `).run(doc.name, doc.phone, doc.hospital || 'जुन्नर', 'जुन्नर', doc.id)
      } else if (!existingDocWorker.doctor_id || existingDocWorker.role !== 'doctor') {
        db.prepare(`UPDATE workers SET role = 'doctor', doctor_id = ? WHERE id = ?`).run(doc.id, existingDocWorker.id)
      }
    }

    // Seed sample doctor examination reports (pending_admin + admitted) if none exist yet
    const hasReport = db.prepare("SELECT COUNT(*) as c FROM followups WHERE doctor_report IS NOT NULL AND TRIM(doctor_report) != ''").get().c
    const hasSavita = db.prepare("SELECT id, worker_id FROM patients WHERE id = 1").get()
    const hasRadha = db.prepare("SELECT id, worker_id FROM patients WHERE id = 4").get()
    if (hasReport === 0 && hasSavita && cardioDoc) {
      db.prepare(`
        INSERT INTO followups (
          patient_id, worker_id, due_date, type, status, notes,
          doctor_report, diagnosis, prescription_dosage,
          examined_bp, examined_heart_rate, examined_temp, examined_spo2,
          examined_vitals, examined_by_doctor_id, report_status, completed_at
        ) VALUES (?, ?, date('now'), 'antenatal', 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_admin', datetime('now'))
      `).run(
        hasSavita.id,
        hasSavita.worker_id || 1,
        'उच्च रक्तदाब - तपासणी अहवाल',
        'Patient advised bed rest in left lateral position, low-salt diet, and repeat BP monitoring in 48 hours.',
        'Gestational Hypertension (Stage 1)',
        'Tab. Labetalol 100mg BD, Tab. IFA 100mg OD, Syp. Calcium 10ml OD',
        '148/94',
        '88 bpm',
        '98.6°F',
        '98%',
        'BP: 148/94 · HR: 88 bpm · Temp: 98.6°F · SpO2: 98%',
        cardioDoc.id
      )
      if (hasRadha && maternalDoc) {
        db.prepare(`
          INSERT INTO followups (
            patient_id, worker_id, due_date, type, status, notes,
            doctor_report, diagnosis, prescription_dosage,
            examined_bp, examined_heart_rate, examined_temp, examined_spo2,
            examined_vitals, examined_by_doctor_id, report_status, admin_comment, admin_admitted_at, completed_at
          ) VALUES (?, ?, date('now', '-2 days'), 'antenatal', 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admitted', ?, datetime('now', '-1 day'), datetime('now', '-2 days'))
        `).run(
          hasRadha.id,
          hasRadha.worker_id || 1,
          'नियमित प्रसूतीपूर्व तपासणी अहवाल',
          'Normal antenatal progress at 36 weeks. Fetal heart sounds regular. Continue iron & calcium supplements.',
          'Normal Term Antenatal Care (36 Weeks)',
          'Tab. IFA 100mg OD, Tab. Calcium 500mg BD',
          '120/80',
          '78 bpm',
          '98.4°F',
          '99%',
          'BP: 120/80 · HR: 78 bpm · Temp: 98.4°F · SpO2: 99%',
          maternalDoc.id,
          'Approved by Block Supervisor — shared with patient & ASHA worker.'
        )
      }
    }
  } catch (e) {}
}

function seedData(db) {
  const workerCount = db.prepare('SELECT COUNT(*) as c FROM workers').get().c
  if (workerCount > 0) return

  // Insert workers
  const insertWorker = db.prepare(`
    INSERT INTO workers (name, phone, village, block, role, email) VALUES (?, ?, ?, ?, ?, ?)
  `)
  insertWorker.run('सुनिता पवार', '8329373147', 'आंबेगाव', 'जुन्नर', 'asha', 'sunita.pawar@seva.gov.in')
  insertWorker.run('रेखा शिंदे', '9765432109', 'नारायणगाव', 'जुन्नर', 'asha', 'rekha.shinde@seva.gov.in')
  insertWorker.run('कविता जाधव', '9654321098', 'ओतूर', 'जुन्नर', 'asha', 'kavita.jadhav@seva.gov.in')
  insertWorker.run('प्रिया कुलकर्णी', '9543210987', 'मंचर', 'आंबेगाव', 'asha', 'priya.kulkarni@seva.gov.in')
  insertWorker.run('पर्यवेक्षक देसाई', '9432109876', 'जुन्नर', 'जुन्नर', 'supervisor', 'desai.supervisor@seva.gov.in')

  // Insert patients
  const insertPatient = db.prepare(`
    INSERT INTO patients (name, age, phone, village, category, weeks_pregnant, risk_level, worker_id, last_visit, next_followup, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const today = new Date()
  const d = (offset) => {
    const d = new Date(today)
    d.setDate(d.getDate() + offset)
    return d.toISOString().split('T')[0]
  }

  // High-risk patients
  insertPatient.run('सविता माने', 24, '9111111111', 'आंबेगाव', 'pregnant', 32, 'high', 1, d(-3), d(-1), 'उच्च रक्तदाब, डॉक्टरांचा सल्ला घेणे आवश्यक')
  insertPatient.run('अनिता गायकवाड', 19, '9222222222', 'ओतूर', 'pregnant', 28, 'high', 1, d(-7), d(0), 'कमी वजन, पोषण आहार आवश्यक')
  insertPatient.run('लक्ष्मी भोसले', 17, '9333333333', 'आंबेगाव', 'pregnant', 20, 'high', 1, d(-2), d(1), 'अल्पवयीन गरोदर माता, विशेष काळजी')

  // Medium-risk
  insertPatient.run('राधा काळे', 26, '9444444444', 'जुन्नर', 'pregnant', 36, 'medium', 1, d(-5), d(2), 'नियमित प्रसूतीपूर्व तपासणी आवश्यक')
  insertPatient.run('सुजाता पाटील', 28, '9555555555', 'मंचर', 'pregnant', 24, 'medium', 1, d(-10), d(3), 'आरोग्य उत्तम, नियमित पोषण आहार सुरू')
  insertPatient.run('मीना थोरात', 22, '9666666666', 'नारायणगाव', 'pregnant', 16, 'medium', 2, d(-6), d(4), 'रक्तक्षय तपासणी व गोळ्यांचे वाटप')

  // Low-risk / Healthy
  insertPatient.run('पुष्पा यादव', 30, '9777777777', 'ओतूर', 'pregnant', 12, 'low', 1, d(-14), d(7), 'पहिली प्रसूतीपूर्व तपासणी पूर्ण')
  insertPatient.run('विमल देशपांडे', 25, '9888888888', 'आंबेगाव', 'pregnant', 8, 'low', 1, d(-20), d(10), 'नियमित सोनोग्राफी सल्ला')
  insertPatient.run('अश्विनी निंबाळकर', 27, '9999999999', 'जुन्नर', 'pregnant', 30, 'low', 2, d(-4), d(5), 'टीटी इंजेक्शन व कॅल्शियम वाटप')
  insertPatient.run('छाया साळवे', 29, '9000000001', 'मंचर', 'child', null, 'low', 2, d(-8), d(6), 'बालक वय ८ महिने, लसीकरण पूर्ण')

  // More patients worker 1
  insertPatient.run('नंदा मोरे', 23, '9000000002', 'आंबेगाव', 'pregnant', 22, 'low', 1, d(-15), d(12), 'दुसरी प्रसूतीपूर्व तपासणी')
  insertPatient.run('शोभा पवार', 31, '9000000003', 'आंबेगाव', 'child', null, 'medium', 1, d(-9), d(3), 'बालक कुपोषित - अमृत आहार सुरू')
  insertPatient.run('उमा क्षीरसागर', 20, '9000000004', 'ओतूर', 'pregnant', 18, 'low', 3, d(-12), d(14), 'हिमोग्लोबिन तपासणी आवश्यक')
  insertPatient.run('कल्पना वाघमारे', 33, '9000000005', 'नारायणगाव', 'child', null, 'low', 3, d(-20), d(20), 'बालक वय १ वर्ष, नियमित वजन तपासणी')
  insertPatient.run('सोनल जगताप', 21, '9000000006', 'मंचर', 'pregnant', 34, 'medium', 4, d(-3), d(2), '३४ आठवडे गरोदर, प्रसूतीपूर्व तयारी')

  // Insert visits
  const insertVisit = db.prepare(`
    INSERT INTO visits (patient_id, worker_id, visit_date, voice_transcript, bp_systolic, bp_diastolic, weight, notes, flags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  insertVisit.run(1, 1, d(-3), 'सविता ताईंची भेट केली. रक्तदाब जास्त आहे - 150/95. त्यांना आराम करण्यास सांगितले आणि प्राथमिक आरोग्य केंद्रात (PHC) जाण्याचा सल्ला दिला.', 150, 95, 58.5, 'उच्च रक्तदाब नोंदवला', 'HIGH_BP,HIGH_RISK')
  insertVisit.run(1, 1, d(-10), 'मागील भेट. रक्तदाब 140/90 होता.', 140, 90, 57.0, 'रक्तदाब तपासणी', 'HIGH_BP')
  insertVisit.run(2, 1, d(-7), 'अनिता ताईंची भेट. वजन कमी आहे 42 kg. पोषण आहार दिला.', null, null, 42.0, 'कमी वजन - पोषण आहार वाटप', 'UNDERWEIGHT')
  insertVisit.run(3, 1, d(-2), 'लक्ष्मी ताई - अल्पवयीन गरोदर, कुटुंबाशी सविस्तर चर्चा केली.', null, null, 51.0, 'अल्पवयीन गरोदर माता समुपदेशन', 'TEEN_PREGNANCY')
  insertVisit.run(4, 1, d(-5), 'राधा ताई - नियमित प्रसूतीपूर्व तपासणी. प्रकृती ठीक.', 120, 80, 65.0, 'नियमित तपासणी', '')
  insertVisit.run(5, 1, d(-10), 'सुजाता ताई - प्रकृती उत्तम. पुढची भेट ३ दिवसांनी.', 118, 76, 62.0, 'नियमित भेट', '')
  insertVisit.run(7, 1, d(-14), 'पुष्पा ताई - पहिली भेट. सर्व माहितीची नोंद केली.', 115, 75, 55.0, 'नोंदणी भेट', '')
  insertVisit.run(10, 2, d(-8), 'छाया ताईंचे बालक - ८ महिने वय. सर्व लसीकरण पूर्ण. वजन 7.5 kg.', null, null, 7.5, 'बालकाचे संपूर्ण लसीकरण पूर्ण', '')
  insertVisit.run(12, 1, d(-9), 'शोभा ताईंचे बालक - कुपोषित. MUAC 11.5 cm. NRC केंद्रात दाखल केले.', null, null, 8.2, 'तीव्र कुपोषण (SAM) - NRC कडे वर्ग केले', 'MALNUTRITION')

  // Insert follow-ups
  const insertFollowup = db.prepare(`
    INSERT INTO followups (patient_id, worker_id, due_date, type, status, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `)

  insertFollowup.run(1, 1, d(-1), 'antenatal', 'pending', 'उच्च रक्तदाब - तातडीने भेट द्या')
  insertFollowup.run(2, 1, d(0), 'antenatal', 'pending', 'वजन व पोषण तपासणी')
  insertFollowup.run(3, 1, d(1), 'antenatal', 'pending', 'कुटुंब कल्याण समुपदेशन')
  insertFollowup.run(4, 1, d(2), 'antenatal', 'pending', 'नियमित प्रसूतीपूर्व तपासणी')
  insertFollowup.run(5, 1, d(2), 'antenatal', 'pending', 'रक्तदाब तपासणी')
  insertFollowup.run(6, 2, d(4), 'antenatal', 'pending', 'आहार व पोषण समुपदेशन')
  insertFollowup.run(7, 1, d(7), 'antenatal', 'pending', 'नियमित प्रसूतीपूर्व तपासणी')
  insertFollowup.run(10, 2, d(6), 'child_health', 'pending', 'लसीकरण - गोवर रुबेला')
  insertFollowup.run(12, 1, d(3), 'child_health', 'pending', 'पोषण पुनर्वसन केंद्र (NRC) फॉलो-अप')
  insertFollowup.run(15, 4, d(2), 'antenatal', 'pending', 'प्रसूतीपूर्व तपासणी')

  // Mark some as completed
  db.prepare("UPDATE followups SET status='completed', completed_at=? WHERE id=7").run(d(-2))
}

function seedExtraSamplePatients(db) {
  try {
    const today = new Date()
    const d = (offset) => {
      const dt = new Date(today)
      dt.setDate(dt.getDate() + offset)
      return dt.toISOString().split('T')[0]
    }

    const docByPhone = (phone) => db.prepare('SELECT id FROM doctors WHERE phone = ? LIMIT 1').get(phone)?.id || 1

    const extraPatients = [
      { name: 'रेणुका सावंत', age: 25, phone: '9000000011', village: 'आंबेगाव', category: 'pregnant', weeks: 29, risk: 'high', workerId: 1, lastVisit: d(-2), nextFollowup: d(1), notes: 'उच्च रक्तदाब (146/92) व डोकेदुखी', docPhone: '9822011002', bpSys: 146, bpDia: 92, weight: 56.0, flags: 'HIGH_BP,HIGH_RISK', transcript: 'रेणुका ताईंना डोकेदुखी व उच्च रक्तदाब १४६/९२ आहे.' },
      { name: 'प्रगती महाजन', age: 27, phone: '9000000012', village: 'नारायणगाव', category: 'pregnant', weeks: 22, risk: 'medium', workerId: 2, lastVisit: d(-4), nextFollowup: d(3), notes: 'ताप व खोकला (101°F) - औषधोपचार सुरू', docPhone: '9822011004', bpSys: 118, bpDia: 78, weight: 53.5, flags: 'FEVER', transcript: 'प्रगती ताईंना कालपासून १०१°F ताप आणि खोकला आहे.' },
      { name: 'मनीषा देवकर', age: 23, phone: '9000000013', village: 'ओतूर', category: 'pregnant', weeks: 35, risk: 'high', workerId: 3, lastVisit: d(-1), nextFollowup: d(0), notes: 'तीव्र रक्तक्षय (Hb 8.2) व अशक्तपणा', docPhone: '9822011005', bpSys: 110, bpDia: 70, weight: 46.5, flags: 'ANEMIA,HIGH_RISK', transcript: 'मनीषा ताईंचे हिमोग्लोबिन ८.२ आहे, त्वरित तपासणी आवश्यक.' },
      { name: 'काजल लोखंडे', age: 28, phone: '9000000014', village: 'मंचर', category: 'child', weeks: null, risk: 'medium', workerId: 4, lastVisit: d(-6), nextFollowup: d(4), notes: 'बालक वय २ वर्षे, वजन कमी - पोषण सल्ला', docPhone: '9822011008', bpSys: null, bpDia: null, weight: 9.1, flags: 'UNDERWEIGHT', transcript: 'काजल ताईंचे बालक - वजन ९.१ किलो, पोषण आहार दिला.' },
      { name: 'तेजस्विनी कांबळे', age: 24, phone: '9000000015', village: 'जुन्नर', category: 'pregnant', weeks: 19, risk: 'low', workerId: 1, lastVisit: d(-8), nextFollowup: d(6), notes: 'नियमित प्रसूतीपूर्व तपासणी व गोळ्या वाटप', docPhone: '9822011006', bpSys: 116, bpDia: 76, weight: 54.0, flags: '', transcript: 'तेजस्विनी ताईंची प्रकृती चांगली आहे, आयर्न गोळ्या दिल्या.' },
      { name: 'वैशाली बोरकर', age: 29, phone: '9000000016', village: 'आंबेगाव', category: 'pregnant', weeks: 31, risk: 'medium', workerId: 1, lastVisit: d(-3), nextFollowup: d(2), notes: 'पायावर सूज व रक्तदाब तपासणी', docPhone: '9822011007', bpSys: 132, bpDia: 86, weight: 61.0, flags: '', transcript: 'वैशाली ताईंच्या पायावर थोडी सूज आहे, रक्तदाब १३२/८६.' },
      { name: 'स्नेहल तावरे', age: 26, phone: '9000000017', village: 'नारायणगाव', category: 'pregnant', weeks: 14, risk: 'medium', workerId: 2, lastVisit: d(-5), nextFollowup: d(5), notes: 'तापाची लक्षणे व मलेरिया चाचणी', docPhone: '9822011009', bpSys: 114, bpDia: 74, weight: 50.5, flags: 'FEVER', transcript: 'स्नेहल ताईंना थंडी वाजून ताप आला, चाचणी केली.' },
      { name: 'दीपाली सातपुते', age: 20, phone: '9000000018', village: 'ओतूर', category: 'pregnant', weeks: 26, risk: 'high', workerId: 3, lastVisit: d(-1), nextFollowup: d(1), notes: 'चक्कर येणे व कमी रक्तदाब (88/58)', docPhone: '9822011010', bpSys: 88, bpDia: 58, weight: 44.0, flags: 'LOW_BP,UNDERWEIGHT,HIGH_RISK', transcript: 'दीपाली ताईंना चक्कर येत आहे, रक्तदाब ८८/५८ कमी आहे.' },
      { name: 'पल्लवी डोंगरे', age: 30, phone: '9000000019', village: 'मंचर', category: 'child', weeks: null, risk: 'low', workerId: 4, lastVisit: d(-11), nextFollowup: d(8), notes: 'बालक वय १० महिने, डोस व वजन तपासणी', docPhone: '9822011003', bpSys: null, bpDia: null, weight: 8.4, flags: '', transcript: 'पल्लवी ताईंचे बालक - १० महिने वय, वजन ८.४ किलो सामान्य.' },
      { name: 'अर्चना झरेकर', age: 22, phone: '9000000020', village: 'जुन्नर', category: 'pregnant', weeks: 33, risk: 'low', workerId: 1, lastVisit: d(-7), nextFollowup: d(5), notes: 'प्रसूतीपूर्व तपासणी व आहार मार्गदर्शन', docPhone: '9822011001', bpSys: 118, bpDia: 78, weight: 59.0, flags: '', transcript: 'अर्चना ताईंची तपासणी पूर्ण, सर्व अहवाल सामान्य.' },
    ]

    const insertP = db.prepare(`
      INSERT INTO patients (name, age, phone, village, category, weeks_pregnant, risk_level, worker_id, last_visit, next_followup, notes, allocated_doctor_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertV = db.prepare(`
      INSERT INTO visits (patient_id, worker_id, visit_date, voice_transcript, bp_systolic, bp_diastolic, weight, notes, flags, allocated_doctor_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertF = db.prepare(`
      INSERT INTO followups (patient_id, worker_id, due_date, type, status, notes)
      VALUES (?, ?, ?, ?, 'pending', ?)
    `)

    for (const ep of extraPatients) {
      const existing = db.prepare('SELECT id FROM patients WHERE phone = ? LIMIT 1').get(ep.phone)
      if (existing) continue
      const docId = docByPhone(ep.docPhone)
      const pInfo = insertP.run(
        ep.name, ep.age, ep.phone, ep.village, ep.category, ep.weeks,
        ep.risk, ep.workerId, ep.lastVisit, ep.nextFollowup, ep.notes, docId
      )
      const pid = pInfo.lastInsertRowid
      insertV.run(pid, ep.workerId, ep.lastVisit, ep.transcript, ep.bpSys, ep.bpDia, ep.weight, ep.notes, ep.flags, docId)
      insertF.run(pid, ep.workerId, ep.nextFollowup, ep.category === 'child' ? 'child_health' : 'antenatal', ep.notes)
    }

    // Ensure dedicated Anganwadi Worker account + sample child/nutrition patients exist
    let angWorker = db.prepare("SELECT * FROM workers WHERE role = 'anganwadi' OR phone = '9811223344' LIMIT 1").get()
    if (!angWorker) {
      const wInfo = db.prepare(`
        INSERT INTO workers (name, phone, email, village, block, role)
        VALUES (?, ?, ?, ?, ?, 'anganwadi')
      `).run('मीरा काळे', '9811223344', 'meera.anganwadi@seva.gov.in', 'आंबेगाव', 'जुन्नर')
      angWorker = db.prepare('SELECT * FROM workers WHERE id = ?').get(wInfo.lastInsertRowid)
    } else if (angWorker.role !== 'anganwadi') {
      db.prepare("UPDATE workers SET role = 'anganwadi', email = COALESCE(email, 'meera.anganwadi@seva.gov.in') WHERE id = ?").run(angWorker.id)
    }

    if (angWorker) {
      const angPatients = [
        { name: 'आरव शेळके (बालक)', age: 2, phone: '9000000021', village: 'आंबेगाव', risk: 'high', lastVisit: d(-2), nextFollowup: d(1), notes: 'तीव्र कुपोषण (SAM), MUAC 11.2 cm - अमृत आहार व NRC संदर्भ', docPhone: '9822011003', weight: 7.8, flags: 'MALNUTRITION,HIGH_RISK', transcript: 'आरव शेळके वय २ वर्षे - MUAC ११.२ सेमी, तीव्र कुपोषण आढळले.' },
        { name: 'सई गवळी (बालक)', age: 1, phone: '9000000022', village: 'आंबेगाव', risk: 'medium', lastVisit: d(-5), nextFollowup: d(3), notes: 'कमी वजन व लसीकरण (MR पहिला डोस) बाकी', docPhone: '9822011008', weight: 7.1, flags: 'UNDERWEIGHT', transcript: 'सई गवळी वय १ वर्ष - वजन ७.१ किलो कमी आहे, पूरक पोषण दिले.' },
        { name: 'यश दाभाडे (बालक)', age: 3, phone: '9000000023', village: 'नारायणगाव', risk: 'low', lastVisit: d(-8), nextFollowup: d(7), notes: 'नियमित वाढ तपासणी व व्हिटॅमिन A डोस पूर्ण', docPhone: '9822011003', weight: 13.2, flags: '', transcript: 'यश दाभाडे वय ३ वर्षे - वाढ सामान्य, वजन १३.२ किलो.' },
        { name: 'अन्वी भोर (बालक)', age: 4, phone: '9000000024', village: 'ओतूर', risk: 'medium', lastVisit: d(-3), nextFollowup: d(2), notes: 'तापाची लक्षणे व पोषण आहार मार्गदर्शन', docPhone: '9822011004', weight: 12.4, flags: 'FEVER', transcript: 'अन्वी भोर वय ४ वर्षे - सौम्य ताप १००.५°F आहे.' },
      ]
      for (const ap of angPatients) {
        const exists = db.prepare('SELECT id FROM patients WHERE phone = ? LIMIT 1').get(ap.phone)
        if (exists) continue
        const docId = docByPhone(ap.docPhone)
        const pInfo = insertP.run(
          ap.name, ap.age, ap.phone, ap.village, 'child', null,
          ap.risk, angWorker.id, ap.lastVisit, ap.nextFollowup, ap.notes, docId
        )
        const pid = pInfo.lastInsertRowid
        insertV.run(pid, angWorker.id, ap.lastVisit, ap.transcript, null, null, ap.weight, ap.notes, ap.flags, docId)
        insertF.run(pid, angWorker.id, ap.nextFollowup, 'child_health', ap.notes)
      }

      // Ensure ASHA workers only have pregnant women patients and Anganwadi owns all child patients
      db.prepare(`
        UPDATE patients SET worker_id = ?
        WHERE category = 'child' AND worker_id IN (SELECT id FROM workers WHERE role = 'asha')
      `).run(angWorker.id)
      db.prepare(`
        UPDATE visits SET worker_id = ?
        WHERE patient_id IN (SELECT id FROM patients WHERE category = 'child')
          AND worker_id IN (SELECT id FROM workers WHERE role = 'asha')
      `).run(angWorker.id)
      db.prepare(`
        UPDATE followups SET worker_id = ?
        WHERE patient_id IN (SELECT id FROM patients WHERE category = 'child')
          AND worker_id IN (SELECT id FROM workers WHERE role = 'asha')
      `).run(angWorker.id)
    }
  } catch (e) {}
}
