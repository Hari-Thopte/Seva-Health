'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  LANG_OPTIONS,
  UI_TEXT,
  PATIENT_I18N,
  ADMIN_I18N,
  formatDigits,
  formatPersonName,
  formatVillageName,
  formatInitial,
  formatDateByLang,
  formatDoctorName,
  formatDoctorSpecialty,
  formatHospitalName,
  formatFlags,
  translateClinicalText,
} from '@/lib/spatialI18n'
import { getOrCreateWorker } from '@/lib/authHelper'
import SevaLoader from '@/components/SevaLoader'

export default function PatientDashboardPage() {
  const router = useRouter()
  const [lang, setLang] = useState('mr')
  const t = UI_TEXT[lang] || UI_TEXT.mr
  const pt = PATIENT_I18N[lang] || PATIENT_I18N.mr
  const at = ADMIN_I18N[lang] || ADMIN_I18N.mr
  const speechLang = LANG_OPTIONS.find((l) => l.code === lang)?.speechLang || 'mr-IN'

  const [sessionUser, setSessionUser] = useState(null)
  const [bootLoading, setBootLoading] = useState(true)
  const [patient, setPatient] = useState(null)
  const [reports, setReports] = useState([])
  const [visits, setVisits] = useState([])

  // Mic Assistant state for reporting health issues to doctor
  const [issueText, setIssueText] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const recognitionRef = useRef(null)

  const [toastMsg, setToastMsg] = useState('')
  const [toastVisible, setToastVisible] = useState(false)
  const toastTimer = useRef(null)

  const showToast = useCallback((msg) => {
    setToastMsg(msg)
    setToastVisible(true)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastVisible(false), 3600)
  }, [])

  const handleLangChange = (newLang) => {
    setLang(newLang)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('seva_lang', newLang) } catch {}
    }
  }

  const loadPatientData = useCallback(async (user) => {
    try {
      const pRes = await fetch(`/api/patients?worker_id=${user?.id || 1}`)
      const pList = pRes.ok ? await pRes.json() : []
      const targetId = user?.patient_id || pList?.[0]?.id
      const matched = Array.isArray(pList)
        ? pList.find((p) => String(p.id) === String(targetId)) || pList[0] || null
        : null

      if (matched) {
        setPatient(matched)
        const [rRes, vRes] = await Promise.all([
          fetch(`/api/followups?status=completed&patient_id=${matched.id}&admitted_only=1`),
          fetch(`/api/visits?patient_id=${matched.id}`),
        ])
        if (rRes.ok) {
          const rRows = await rRes.json()
          if (Array.isArray(rRows)) setReports(rRows.filter((r) => r.doctor_report))
        }
        if (vRes.ok) {
          const vRows = await vRes.json()
          if (Array.isArray(vRows)) setVisits(vRows)
        }
      }
    } catch {
      // keep existing state
    }
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        if (sessionStorage.getItem('seva_from_transition') === '1') {
          sessionStorage.removeItem('seva_from_transition')
          setBootLoading(false)
        }
        const saved = localStorage.getItem('seva_lang')
        if (saved && PATIENT_I18N[saved]) setLang(saved)
      } catch {}
    }
    const u = getOrCreateWorker('patient')
    setSessionUser(u)
    loadPatientData(u)
  }, [loadPatientData])

  const toggleMic = () => {
    if (typeof window === 'undefined') return
    if (isListening) {
      try { recognitionRef.current?.stop() } catch {}
      setIsListening(false)
      return
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      showToast(t.micUnsupported)
      return
    }
    const rec = new SR()
    rec.lang = speechLang
    rec.interimResults = false
    rec.maxAlternatives = 1
    recognitionRef.current = rec
    setIsListening(true)
    showToast(t.micListeningToast)

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript.trim()) {
        setIssueText((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
      setIsListening(false)
    }
    rec.onerror = () => {
      setIsListening(false)
      showToast(t.micErrorToast)
    }
    rec.onend = () => setIsListening(false)
    try {
      rec.start()
    } catch {
      setIsListening(false)
    }
  }

  const handleReportIssue = async (e) => {
    e?.preventDefault?.()
    const text = issueText.trim()
    if (!text) {
      showToast(pt.emptyIssueToast)
      return
    }
    if (!patient?.id || submitting) return
    setSubmitting(true)
    try {
      const res = await fetch('/api/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: patient.id,
          voice_transcript: text,
          notes: text,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        setIssueText('')
        await loadPatientData(sessionUser)
        if (data?.allocatedDoctor?.name) {
          showToast(
            `${pt.reportedSuccessPrefix} ${formatDoctorName(data.allocatedDoctor.name, lang)} (${formatDoctorSpecialty(data.allocatedDoctor.specialty, lang)})`
          )
        } else {
          showToast(t.visitSavedToast)
        }
      } else {
        const err = await res.json().catch(() => ({}))
        showToast(err.error || t.visitSaveErrToast)
      }
    } catch {
      showToast(t.networkErrToast)
    } finally {
      setSubmitting(false)
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {}
    try {
      localStorage.removeItem('seva_worker')
    } catch {}
    router.replace('/')
  }

  const latestReport = reports[0] || null

  // Combine doctor examination reports and visit records into chronological history
  const historyItems = [
    ...reports.map((r) => ({
      kind: 'report',
      id: `rep-${r.id}`,
      date: r.completed_at || r.due_date,
      doctorName: r.doctor_name,
      doctorSpecialty: r.doctor_specialty,
      vitals: r.examined_vitals,
      text: r.doctor_report,
    })),
    ...visits.map((v) => ({
      kind: 'visit',
      id: `vis-${v.id}`,
      date: v.visit_date,
      doctorName: v.allocated_doctor_name,
      doctorSpecialty: v.allocated_doctor_specialty,
      bp: v.bp_systolic ? `${formatDigits(v.bp_systolic, lang)}/${formatDigits(v.bp_diastolic || '-', lang)}` : null,
      weight: v.weight ? `${formatDigits(v.weight, lang)} ${lang === 'en' ? 'kg' : lang === 'hi' ? 'किग्रा' : 'किलो'}` : null,
      flags: v.flags,
      text: v.voice_transcript || v.notes || t.regularCheckup,
    })),
  ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))

  return (
    <div className="pt-root">
      {bootLoading && <SevaLoader onComplete={() => setBootLoading(false)} />}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap');
        .pt-root {
          min-height: 100vh;
          position: relative;
          font-family: 'Manrope', 'Noto Sans Devanagari', system-ui, sans-serif;
          color: #fff;
          padding: 24px;
          background: #121c19;
        }
        .pt-bg {
          position: fixed;
          inset: 0;
          z-index: 0;
        }
        .pt-bg img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .pt-bg::after {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 30% 20%, rgba(16, 40, 34, 0.55), rgba(10, 22, 18, 0.82));
        }
        .pt-shell {
          position: relative;
          z-index: 2;
          max-width: 1180px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .pt-glass {
          background: rgba(24, 48, 44, 0.66);
          backdrop-filter: blur(26px) saturate(1.3);
          -webkit-backdrop-filter: blur(26px) saturate(1.3);
          border: 1px solid rgba(255, 255, 255, 0.24);
          border-radius: 26px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
        }
        .pt-grid {
          display: grid;
          grid-template-columns: 1.1fr 0.9fr;
          gap: 18px;
        }
        .pt-mic-btn {
          width: 50px;
          height: 50px;
          border-radius: 50%;
          border: 1px solid rgba(255,255,255,.3);
          background: rgba(255,255,255,.14);
          color: #fff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
        }
        .pt-mic-btn.listening {
          background: #ef4444;
          border-color: #fca5a5;
          animation: ptPulse 1.2s ease-in-out infinite;
        }
        @keyframes ptPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,.55); }
          50% { box-shadow: 0 0 0 12px rgba(239,68,68,0); }
        }
        .pt-toast {
          position: fixed;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%) translateY(20px);
          padding: 12px 20px;
          border-radius: 999px;
          background: rgba(20, 44, 38, 0.92);
          border: 1px solid rgba(142, 240, 214, 0.45);
          color: #fff;
          font-weight: 600;
          font-size: 15px;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.3s, transform 0.3s;
          z-index: 60;
        }
        .pt-toast.show {
          opacity: 1;
          transform: translateX(-50%) translateY(0);
        }
        @media (max-width: 860px) {
          .pt-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="pt-bg">
        <img src="/images/india-tricolor-bg.jpg" alt="Seva Health" />
      </div>

      <div className="pt-shell">
        {/* Top Bar */}
        <header className="pt-glass" style={{ padding: '14px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'linear-gradient(135deg, #e3fbb0, #8ef0d6, #3cc4b4)', color: '#133834', fontWeight: 800, fontSize: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {formatInitial(patient?.name || sessionUser?.name || 'S', lang)}
            </div>
            <div>
              <div style={{ fontSize: '22px', fontWeight: 700 }}>
                {formatPersonName(patient?.name || sessionUser?.name, lang)} · <span style={{ color: '#8ef0d6', fontSize: '16px' }}>{pt.portalTitle}</span>
              </div>
              <div style={{ fontSize: '14px', color: 'rgba(255,255,255,.72)' }}>
                {formatVillageName(patient?.village || sessionUser?.village, lang)} · {t.ageLabel} {formatDigits(patient?.age || '-', lang)} · {pt.portalSubtitle}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', gap: '4px', padding: '4px', borderRadius: '999px', background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.2)' }}>
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleLangChange(opt.code)}
                  style={{
                    border: 'none',
                    borderRadius: '999px',
                    padding: '5px 12px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: lang === opt.code ? '#fff' : 'transparent',
                    color: lang === opt.code ? '#133834' : '#fff',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              style={{ padding: '8px 16px', borderRadius: '999px', border: '1px solid rgba(255,255,255,.28)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}
            >
              {pt.logoutBtn}
            </button>
          </div>
        </header>

        {/* Top Row: Latest Doctor Report + Allocated Doctor & Mic Assistant */}
        <div className="pt-grid">
          {/* Latest Report Given by Doctor */}
          <section className="pt-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '20px', fontWeight: 700, color: '#e3fbb0' }}>🩺 {pt.latestReportTitle}</div>
              {patient?.allocated_doctor_name && (
                <span style={{ padding: '5px 12px', borderRadius: '999px', background: 'rgba(126,232,208,.18)', border: '1px solid rgba(126,232,208,.35)', color: '#8ef0d6', fontSize: '13px', fontWeight: 700 }}>
                  👨‍⚕️ {formatDoctorName(patient.allocated_doctor_name, lang)} · {formatDoctorSpecialty(patient.allocated_doctor_specialty, lang)}
                </span>
              )}
            </div>

            {!latestReport ? (
              <div style={{ padding: '22px', borderRadius: '18px', background: 'rgba(255,255,255,.06)', fontSize: '15px', color: 'rgba(255,255,255,.75)', lineHeight: 1.6 }}>
                {pt.noLatestReport}
              </div>
            ) : (
              <div style={{ padding: '18px', borderRadius: '18px', background: 'rgba(126,232,208,.12)', border: '1px solid rgba(126,232,208,.32)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '16px', color: '#8ef0d6' }}>
                    👨‍⚕️ {formatDoctorName(latestReport.doctor_name, lang)} ({formatDoctorSpecialty(latestReport.doctor_specialty, lang)})
                  </span>
                  <span style={{ fontSize: '14px', opacity: 0.85 }}>
                    {formatDateByLang(latestReport.completed_at || latestReport.due_date, lang, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
                {latestReport.diagnosis && (
                  <div style={{ fontSize: '15px', color: '#fff', fontWeight: 600 }}>
                    <span style={{ color: '#e3fbb0' }}>{at.diagnosisLabel}:</span> {translateClinicalText(latestReport.diagnosis, lang)}
                  </div>
                )}
                {latestReport.prescription_dosage && (
                  <div style={{ fontSize: '15px', color: '#fff', fontWeight: 600 }}>
                    <span style={{ color: '#e3fbb0' }}>{at.prescriptionLabel}:</span> {translateClinicalText(latestReport.prescription_dosage, lang)}
                  </div>
                )}
                {latestReport.examined_vitals && (
                  <div style={{ fontSize: '14px', color: '#e3fbb0', fontWeight: 600 }}>
                    {pt.vitalsLabel} {translateClinicalText(latestReport.examined_vitals, lang)}
                  </div>
                )}
                <div style={{ fontSize: '16px', lineHeight: 1.6, color: '#fff' }}>
                  {translateClinicalText(latestReport.doctor_report, lang)}
                </div>
              </div>
            )}

            {patient?.allocated_doctor_name && (
              <div style={{ padding: '12px 16px', borderRadius: '14px', background: 'rgba(255,255,255,.06)', fontSize: '14px', color: 'rgba(255,255,255,.85)' }}>
                <strong>{pt.allocatedDoctorTitle}:</strong> {formatDoctorName(patient.allocated_doctor_name, lang)} ({formatDoctorSpecialty(patient.allocated_doctor_specialty, lang)}) · {formatHospitalName(patient.allocated_doctor_hospital, lang)}
              </div>
            )}
          </section>

          {/* Mic Assistant to Report Health Issues to Doctor */}
          <section className="pt-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '20px', fontWeight: 700 }}>🎙️ {pt.micAssistantTitle}</div>
            <div style={{ fontSize: '14px', color: 'rgba(255,255,255,.75)', lineHeight: 1.5 }}>{pt.micAssistantSub}</div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {pt.quickSymptoms.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setIssueText((prev) => (prev ? `${prev}, ${sym}` : sym))}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '999px',
                    border: '1px solid rgba(255,255,255,.22)',
                    background: 'rgba(255,255,255,.08)',
                    color: '#e3fbb0',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  + {sym}
                </button>
              ))}
            </div>

            <form onSubmit={handleReportIssue} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`pt-mic-btn ${isListening ? 'listening' : ''}`}
                  title={t.voiceMicTitle}
                  aria-label="Speak health issue"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="22" />
                  </svg>
                </button>
                <textarea
                  rows={3}
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                  placeholder={isListening ? t.aiPlaceholderListening : pt.micPlaceholder}
                  style={{
                    flex: 1,
                    padding: '12px 14px',
                    borderRadius: '16px',
                    border: '1px solid rgba(255,255,255,.24)',
                    background: 'rgba(255,255,255,.08)',
                    color: '#fff',
                    fontSize: '15px',
                    resize: 'none',
                    outline: 'none',
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '13px 20px',
                  borderRadius: '999px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #e3fbb0, #8ef0d6, #3cc4b4)',
                  color: '#133834',
                  fontWeight: 700,
                  fontSize: '16px',
                  cursor: 'pointer',
                }}
              >
                {submitting ? pt.sendingBtn : pt.sendToDoctorBtn}
              </button>
            </form>
          </section>
        </div>

        {/* History of Reports & Visits */}
        <section className="pt-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ fontSize: '20px', fontWeight: 700 }}>📋 {pt.reportHistoryTitle} ({formatDigits(historyItems.length, lang)})</div>
          {historyItems.length === 0 ? (
            <div style={{ fontSize: '15px', opacity: 0.7, padding: '12px 0' }}>{pt.noHistory}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {historyItems.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '16px',
                    background: item.kind === 'report' ? 'rgba(126,232,208,.1)' : 'rgba(255,255,255,.06)',
                    border: item.kind === 'report' ? '1px solid rgba(126,232,208,.28)' : '1px solid rgba(255,255,255,.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ padding: '3px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: item.kind === 'report' ? '#8ef0d6' : 'rgba(255,255,255,.16)', color: item.kind === 'report' ? '#133834' : '#fff' }}>
                        {item.kind === 'report' ? pt.doctorReportBadge : pt.visitRecordBadge}
                      </span>
                      {item.doctorName && (
                        <span style={{ fontSize: '14px', fontWeight: 600, color: '#8ef0d6' }}>
                          👨‍⚕️ {formatDoctorName(item.doctorName, lang)} ({formatDoctorSpecialty(item.doctorSpecialty, lang)})
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '13px', opacity: 0.75 }}>
                      {formatDateByLang(item.date, lang, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>

                  {item.vitals && (
                    <div style={{ fontSize: '13.5px', color: '#e3fbb0' }}>{pt.vitalsLabel} {translateClinicalText(item.vitals, lang)}</div>
                  )}
                  {(item.bp || item.weight || item.flags) && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '13.5px', opacity: 0.85 }}>
                      {item.bp && <span>BP: {item.bp}</span>}
                      {item.weight && <span>· {item.weight}</span>}
                      {item.flags && <span style={{ color: '#fdba74', fontWeight: 600 }}>· {formatFlags(item.flags, lang)}</span>}
                    </div>
                  )}
                  <div style={{ fontSize: '15px', lineHeight: 1.5 }}>{translateClinicalText(item.text, lang)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className={`pt-toast ${toastVisible ? 'show' : ''}`}>{toastMsg}</div>
    </div>
  )
}
