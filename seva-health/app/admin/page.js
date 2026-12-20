'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import SevaLoader from '@/components/SevaLoader'
import {
  LANG_OPTIONS,
  UI_TEXT,
  ADMIN_I18N,
  PATIENT_I18N,
  formatDigits,
  formatPersonName,
  formatVillageName,
  formatDateByLang,
  formatDoctorName,
  formatDoctorSpecialty,
  formatHospitalName,
  translateClinicalText,
} from '@/lib/spatialI18n'

export default function AdminDashboardPage() {
  const router = useRouter()
  const [lang, setLang] = useState('mr')
  const t = UI_TEXT[lang] || UI_TEXT.mr
  const at = ADMIN_I18N[lang] || ADMIN_I18N.mr
  const pt = PATIENT_I18N[lang] || PATIENT_I18N.mr

  const [patients, setPatients] = useState([])
  const [bootLoading, setBootLoading] = useState(true)
  const [visits, setVisits] = useState([])
  const [completedFollowups, setCompletedFollowups] = useState([])
  const [search, setSearch] = useState('')
  const [riskFilter, setRiskFilter] = useState('all')
  const [admittingId, setAdmittingId] = useState(null)
  const [rejectingId, setRejectingId] = useState(null)
  const [adminComments, setAdminComments] = useState({})

  const [toastMsg, setToastMsg] = useState('')
  const [toastVisible, setToastVisible] = useState(false)
  const toastTimer = useRef(null)

  const showToast = useCallback((msg) => {
    setToastMsg(msg)
    setToastVisible(true)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastVisible(false), 3500)
  }, [])

  const handleLangChange = (newLang) => {
    setLang(newLang)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('seva_lang', newLang) } catch {}
    }
  }

  const loadAdminData = useCallback(async () => {
    try {
      const [pRes, vRes, fRes] = await Promise.all([
        fetch('/api/patients'),
        fetch('/api/visits'),
        fetch('/api/followups?status=completed'),
      ])
      if (pRes.ok) {
        const pd = await pRes.json()
        if (Array.isArray(pd)) setPatients(pd)
      }
      if (vRes.ok) {
        const vd = await vRes.json()
        if (Array.isArray(vd)) setVisits(vd)
      }
      if (fRes.ok) {
        const fd = await fRes.json()
        if (Array.isArray(fd)) setCompletedFollowups(fd)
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
        if (saved && ADMIN_I18N[saved]) setLang(saved)
      } catch {}
    }
    loadAdminData()
  }, [loadAdminData])

  const handleAdmitReport = async (followupId) => {
    setAdmittingId(followupId)
    try {
      const res = await fetch('/api/followups', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: followupId, action: 'admit' }),
      })
      if (res.ok) {
        await loadAdminData()
        showToast(at.admittedToast)
      } else {
        showToast(t.updateErrorToast)
      }
    } catch {
      showToast(t.updateErrorToast)
    } finally {
      setAdmittingId(null)
    }
  }

  const handleRejectReport = async (followupId) => {
    setRejectingId(followupId)
    try {
      const res = await fetch('/api/followups', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: followupId,
          action: 'reject',
          admin_comment: adminComments[followupId] || '',
        }),
      })
      if (res.ok) {
        setAdminComments((prev) => ({ ...prev, [followupId]: '' }))
        await loadAdminData()
        showToast(at.rejectedToast)
      } else {
        showToast(t.updateErrorToast)
      }
    } catch {
      showToast(t.updateErrorToast)
    } finally {
      setRejectingId(null)
    }
  }

  const handleLogout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch {}
    try { localStorage.removeItem('seva_worker') } catch {}
    router.replace('/')
  }

  const pendingReports = completedFollowups.filter((r) => r.report_status !== 'admitted' && r.report_status !== 'rejected')
  const admittedReports = completedFollowups.filter((r) => r.report_status === 'admitted')

  const qLower = search.trim().toLowerCase()
  const filteredPatients = patients.filter((p) => {
    if (riskFilter !== 'all' && (p.risk_level || 'low') !== riskFilter) return false
    if (!qLower) return true
    const pVisits = visits.filter((v) => String(v.patient_id) === String(p.id))
    const hay = [
      p.name,
      formatPersonName(p.name, lang),
      p.village,
      formatVillageName(p.village, lang),
      p.allocated_doctor_name,
      p.notes,
      ...pVisits.map((v) => `${v.voice_transcript || ''} ${v.notes || ''}`),
    ].join(' ').toLowerCase()
    return hay.includes(qLower)
  })

  return (
    <div className="adm-root">
      {bootLoading && <SevaLoader onComplete={() => setBootLoading(false)} />}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap');
        .adm-root {
          min-height: 100vh;
          position: relative;
          font-family: 'Manrope', 'Noto Sans Devanagari', system-ui, sans-serif;
          color: #fff;
          padding: 24px;
          background: #121c19;
        }
        .adm-bg { position: fixed; inset: 0; z-index: 0; }
        .adm-bg img { width: 100%; height: 100%; object-fit: cover; }
        .adm-bg::after {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 30% 20%, rgba(16, 40, 34, 0.58), rgba(10, 22, 18, 0.85));
        }
        .adm-shell {
          position: relative;
          z-index: 2;
          max-width: 1240px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .adm-glass {
          background: rgba(24, 48, 44, 0.68);
          backdrop-filter: blur(26px) saturate(1.3);
          -webkit-backdrop-filter: blur(26px) saturate(1.3);
          border: 1px solid rgba(255, 255, 255, 0.24);
          border-radius: 26px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
        }
        .adm-toast {
          position: fixed;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%) translateY(20px);
          padding: 12px 20px;
          border-radius: 999px;
          background: rgba(20, 44, 38, 0.94);
          border: 1px solid rgba(142, 240, 214, 0.45);
          color: #fff;
          font-weight: 600;
          font-size: 15px;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.3s, transform 0.3s;
          z-index: 60;
        }
        .adm-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
      `}</style>

      <div className="adm-bg">
        <img src="/images/india-tricolor-bg.jpg" alt="Seva Health Admin" />
      </div>

      <div className="adm-shell">
        {/* Top Bar */}
        <header className="adm-glass" style={{ padding: '14px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#e3fbb0' }}>{at.adminTitle}</div>
            <div style={{ fontSize: '14px', color: 'rgba(255,255,255,.75)' }}>{at.adminSubtitle}</div>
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
              onClick={() => router.push('/spatial')}
              style={{ padding: '8px 16px', borderRadius: '999px', border: 'none', background: 'linear-gradient(135deg, #e3fbb0, #8ef0d6, #3cc4b4)', color: '#133834', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}
            >
              {at.openSpatialBtn}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              style={{ padding: '8px 16px', borderRadius: '999px', border: '1px solid rgba(255,255,255,.28)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}
            >
              {pt.logoutBtn}
            </button>
          </div>
        </header>

        {/* 1. Pending Doctor Reports for Admin Verification & Admission */}
        <section className="adm-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '20px', fontWeight: 700, color: '#fcd34d' }}>
              🛡️ {at.pendingAdmissionTitle} ({formatDigits(pendingReports.length, lang)})
            </div>
          </div>

          {pendingReports.length === 0 ? (
            <div style={{ padding: '18px', borderRadius: '16px', background: 'rgba(255,255,255,.06)', fontSize: '15px', opacity: 0.78 }}>
              {at.noPendingAdmission}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {pendingReports.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: '18px',
                    borderRadius: '18px',
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(252, 211, 77, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ fontSize: '18px', fontWeight: 700 }}>
                      {formatPersonName(r.patient_name, lang)} ·{' '}
                      <span style={{ fontSize: '14px', fontWeight: 500, opacity: 0.8 }}>{formatVillageName(r.village, lang)}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ padding: '4px 10px', borderRadius: '999px', background: 'rgba(245,158,11,.25)', color: '#fde68a', fontSize: '12px', fontWeight: 700 }}>
                        {at.pendingBadge}
                      </span>
                      <span style={{ fontSize: '13px', opacity: 0.8 }}>
                        👨‍⚕️ {formatDoctorName(r.doctor_name, lang)} ({formatDoctorSpecialty(r.doctor_specialty, lang)})
                      </span>
                    </div>
                  </div>

                  {/* Clinical Details Grid for Admin Examination */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '14px' }}>
                    <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,.07)' }}>
                      <div style={{ color: '#e3fbb0', fontWeight: 700, fontSize: '12px', marginBottom: '3px' }}>{at.diagnosisLabel}</div>
                      <div>{translateClinicalText(r.diagnosis || '-', lang)}</div>
                    </div>
                    <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,.07)' }}>
                      <div style={{ color: '#8ef0d6', fontWeight: 700, fontSize: '12px', marginBottom: '3px' }}>{at.prescriptionLabel}</div>
                      <div>{translateClinicalText(r.prescription_dosage || '-', lang)}</div>
                    </div>
                    <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,.07)' }}>
                      <div style={{ color: '#fca5a5', fontWeight: 700, fontSize: '12px', marginBottom: '3px' }}>
                        {at.bpLabel} / {at.heartRateLabel} / {at.tempLabel} / {at.spo2Label}
                      </div>
                      <div>
                        {[
                          r.examined_bp ? `BP: ${formatDigits(r.examined_bp, lang)}` : '',
                          r.examined_heart_rate ? `HR: ${formatDigits(r.examined_heart_rate, lang)}` : '',
                          r.examined_temp ? `Temp: ${formatDigits(r.examined_temp, lang)}` : '',
                          r.examined_spo2 ? `SpO2: ${formatDigits(r.examined_spo2, lang)}%` : '',
                        ].filter(Boolean).join(' · ') || translateClinicalText(r.examined_vitals || '-', lang)}
                      </div>
                    </div>
                  </div>

                  <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,.06)', fontSize: '14.5px', lineHeight: 1.5 }}>
                    <strong style={{ color: '#e3fbb0' }}>{at.notesLabel}:</strong> {translateClinicalText(r.doctor_report, lang)}
                  </div>

                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                    <input
                      value={adminComments[r.id] || ''}
                      onChange={(e) => setAdminComments((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder={at.adminCommentPlaceholder}
                      style={{
                        flex: '1 1 260px',
                        padding: '10px 14px',
                        borderRadius: '999px',
                        border: '1px solid rgba(255,255,255,.24)',
                        background: 'rgba(255,255,255,.08)',
                        color: '#fff',
                        fontSize: '14px',
                        outline: 'none',
                      }}
                    />
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={rejectingId === r.id}
                        onClick={() => handleRejectReport(r.id)}
                        style={{
                          padding: '10px 18px',
                          borderRadius: '999px',
                          border: '1px solid rgba(239,68,68,.55)',
                          background: 'rgba(239,68,68,.2)',
                          color: '#fca5a5',
                          fontWeight: 700,
                          fontSize: '14px',
                          cursor: 'pointer',
                        }}
                      >
                        {rejectingId === r.id ? at.rejectingBtn : at.rejectBtn}
                      </button>
                      <button
                        type="button"
                        disabled={admittingId === r.id}
                        onClick={() => handleAdmitReport(r.id)}
                        style={{
                          padding: '10px 20px',
                          borderRadius: '999px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #e3fbb0, #8ef0d6, #3cc4b4)',
                          color: '#133834',
                          fontWeight: 700,
                          fontSize: '14.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {admittingId === r.id ? at.admittingBtn : at.admitBtn}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. All Patients, Assisting Doctor, Current Problem & Health Progress */}
        <section className="adm-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '20px', fontWeight: 700 }}>
              🏥 {at.allPatientsProgressTitle} ({formatDigits(filteredPatients.length, lang)})
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchDoctorPatientsPlaceholder}
                style={{ padding: '7px 14px', borderRadius: '999px', border: '1px solid rgba(255,255,255,.24)', background: 'rgba(255,255,255,.1)', color: '#fff', fontSize: '14px', outline: 'none', minWidth: '240px' }}
              />
              {[
                { id: 'all', label: t.allFilterLabel },
                { id: 'high', label: t.highShort },
                { id: 'medium', label: t.mediumShort },
                { id: 'low', label: t.normalShort },
              ].map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => setRiskFilter(rf.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '999px',
                    border: '1px solid rgba(255,255,255,.22)',
                    background: riskFilter === rf.id ? '#fff' : 'rgba(255,255,255,.08)',
                    color: riskFilter === rf.id ? '#133834' : '#fff',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '12px' }}>
            {filteredPatients.map((p) => {
              const pVisits = visits
                .filter((v) => String(v.patient_id) === String(p.id))
                .sort((a, b) => String(b.visit_date || '').localeCompare(String(a.visit_date || '')))
              const latest = pVisits[0]
              return (
                <div
                  key={p.id}
                  style={{
                    padding: '16px',
                    borderRadius: '18px',
                    background: 'rgba(255,255,255,.06)',
                    border: '1px solid rgba(255,255,255,.14)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <div style={{ fontSize: '17px', fontWeight: 700 }}>
                      {formatPersonName(p.name, lang)}{' '}
                      <span style={{ fontSize: '13.5px', fontWeight: 400, opacity: 0.72 }}>
                        · {formatVillageName(p.village, lang)} · {t.ageLabel} {formatDigits(p.age || '-', lang)}
                      </span>
                    </div>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '999px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: p.risk_level === 'high' ? 'rgba(239,68,68,.24)' : p.risk_level === 'medium' ? 'rgba(245,158,11,.24)' : 'rgba(126,232,208,.22)',
                        color: p.risk_level === 'high' ? '#fca5a5' : p.risk_level === 'medium' ? '#fcd34d' : '#8ef0d6',
                      }}
                    >
                      {p.risk_level === 'high' ? t.highRiskLabel : p.risk_level === 'medium' ? t.mediumShort : t.normalShort}
                    </span>
                  </div>

                  <div style={{ fontSize: '14px', color: '#8ef0d6', fontWeight: 600 }}>
                    👨‍⚕️ {at.assistingDoctorLabel}: {p.allocated_doctor_name ? `${formatDoctorName(p.allocated_doctor_name, lang)} (${formatDoctorSpecialty(p.allocated_doctor_specialty, lang)})` : '-'}
                    {p.allocated_doctor_hospital ? ` · ${formatHospitalName(p.allocated_doctor_hospital, lang)}` : ''}
                  </div>

                  <div style={{ fontSize: '14px', color: 'rgba(255,255,255,.88)' }}>
                    <strong style={{ color: '#e3fbb0' }}>{at.currentProblemLabel}:</strong>{' '}
                    {translateClinicalText(latest?.voice_transcript || latest?.notes || p.notes || t.regularCheckup, lang)}
                  </div>

                  <div style={{ fontSize: '13.5px', color: 'rgba(255,255,255,.75)' }}>
                    <strong style={{ color: '#e3fbb0' }}>{at.healthProgressLabel}:</strong>{' '}
                    {formatDigits(pVisits.length, lang)} {at.visitsCountWord}
                    {latest?.bp_systolic ? ` · BP ${formatDigits(latest.bp_systolic, lang)}/${formatDigits(latest.bp_diastolic || '-', lang)}` : ''}
                    {latest?.weight ? ` · ${formatDigits(latest.weight, lang)} ${lang === 'en' ? 'kg' : lang === 'hi' ? 'किग्रा' : 'किलो'}` : ''}
                    {latest?.visit_date ? ` · ${formatDateByLang(latest.visit_date, lang, { day: 'numeric', month: 'short' })}` : ''}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* 3. Admitted Reports History */}
        <section className="adm-glass" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#8ef0d6' }}>
            ✓ {at.admittedReportsTitle} ({formatDigits(admittedReports.length, lang)})
          </div>
          {admittedReports.length === 0 ? (
            <div style={{ fontSize: '14.5px', opacity: 0.72 }}>{at.noAdmittedReports}</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '10px' }}>
              {admittedReports.map((r) => (
                <div key={r.id} style={{ padding: '14px', borderRadius: '16px', background: 'rgba(126,232,208,.1)', border: '1px solid rgba(126,232,208,.28)', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>{formatPersonName(r.patient_name, lang)}</span>
                    <span style={{ color: '#8ef0d6', fontSize: '12px' }}>{at.admittedBadge}</span>
                  </div>
                  <div style={{ opacity: 0.85 }}>👨‍⚕️ {formatDoctorName(r.doctor_name, lang)}</div>
                  {r.diagnosis && <div><strong>{at.diagnosisLabel}:</strong> {translateClinicalText(r.diagnosis, lang)}</div>}
                  {r.prescription_dosage && <div><strong>{at.prescriptionLabel}:</strong> {translateClinicalText(r.prescription_dosage, lang)}</div>}
                  <div>{translateClinicalText(r.doctor_report, lang)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className={`adm-toast ${toastVisible ? 'show' : ''}`}>{toastMsg}</div>
    </div>
  )
}
