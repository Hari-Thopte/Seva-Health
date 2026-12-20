'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  LANG_OPTIONS,
  ZONES_BY_LANG,
  BRIEFS_BY_LANG,
  RAIL_ITEMS_BY_LANG,
  UI_TEXT,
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
  ADMIN_I18N,
} from '@/lib/spatialI18n'
import { getLocalPatients, getLocalVisits, isDeviceOnline } from '@/lib/offlineStorage'
import { getOrCreateWorker } from '@/lib/authHelper'

const BG_HOSPITAL = '/images/india-tricolor-bg.jpg'

function polarToXY(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const s = polarToXY(cx, cy, r, startDeg)
  const e = polarToXY(cx, cy, r, endDeg)
  const large = endDeg - startDeg <= 180 ? '0' : '1'
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`
}

function formatClock(sec, lang = 'mr') {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return formatDigits(`${m}:${String(r).padStart(2, '0')}`, lang)
}

function normalizeDevDigits(str = '') {
  const dev = '०१२३४५६७८९'
  return String(str).replace(/[०-९]/g, (d) => String(dev.indexOf(d)))
}

function getPatientZoneReading(patientId, zoneId, visits, zone) {
  const fallback = { value: zone.dialTarget, diastolic: null, date: null, isRecorded: false }
  if (!patientId || !Array.isArray(visits) || visits.length === 0) return fallback

  const patientVisits = visits
    .filter((v) => String(v.patient_id) === String(patientId))
    .sort((a, b) => {
      const da = String(a.visit_date || '')
      const db = String(b.visit_date || '')
      if (db !== da) return db.localeCompare(da)
      return (b.id || 0) - (a.id || 0)
    })

  if (zoneId === 'overview' || zoneId === 'home_visit') {
    const v = patientVisits.find((item) => item.bp_systolic != null)
    if (v) return { value: Number(v.bp_systolic), diastolic: v.bp_diastolic, date: v.visit_date, isRecorded: true }
    return fallback
  }

  if (zoneId === 'maternal') {
    const v = patientVisits.find((item) => item.weight != null)
    if (v) return { value: Math.round(Number(v.weight)), diastolic: null, date: v.visit_date, isRecorded: true }
    return fallback
  }

  if (zoneId === 'child') {
    for (const v of patientVisits) {
      const txt = normalizeDevDigits(`${v.voice_transcript || ''} ${v.notes || ''}`)
      const m = txt.match(/(?:temp|fever|ताप|तापमान|बुखार)\D{0,12}(\d{2,3}(?:\.\d)?)/i) || txt.match(/(\d{2,3}(?:\.\d)?)\s*°?\s*(?:f|°f)/i)
      if (m) {
        const val = Math.round(parseFloat(m[1]))
        if (val >= 95 && val <= 105) return { value: val, diastolic: null, date: v.visit_date, isRecorded: true }
      }
    }
    return fallback
  }

  if (zoneId === 'telehealth') {
    for (const v of patientVisits) {
      const txt = normalizeDevDigits(`${v.voice_transcript || ''} ${v.notes || ''}`)
      const m = txt.match(/(?:spo2|oxygen|ऑक्सिजन|ऑक्सीजन)\D{0,12}(\d{2,3})/i)
      if (m) {
        const val = parseInt(m[1], 10)
        if (val >= 80 && val <= 100) return { value: val, diastolic: null, date: v.visit_date, isRecorded: true }
      }
    }
    return fallback
  }

  return fallback
}

export default function SpatialSevaDashboard() {
  const router = useRouter()

  const [lang, setLang] = useState('mr')
  const t = UI_TEXT[lang] || UI_TEXT.mr
  const ZONES = ZONES_BY_LANG[lang] || ZONES_BY_LANG.mr
  const BRIEFS = BRIEFS_BY_LANG[lang] || BRIEFS_BY_LANG.mr
  const RAIL_ITEMS = RAIL_ITEMS_BY_LANG[lang] || RAIL_ITEMS_BY_LANG.mr
  const speechLang = LANG_OPTIONS.find((l) => l.code === lang)?.speechLang || 'mr-IN'

  const [introReady, setIntroReady] = useState(false)
  const [recMode, setRecMode] = useState(false)
  const [cursorPos, setCursorPos] = useState({ x: -100, y: -100, hover: false, down: false })

  const [activeZone, setActiveZone] = useState('home_visit')
  const [activeRail, setActiveRail] = useState('hub')
  const [zoneWiping, setZoneWiping] = useState(false)
  const [cardsDipping, setCardsDipping] = useState(false)
  const [cameraExpanded, setCameraExpanded] = useState(false)
  const [quickModalOpen, setQuickModalOpen] = useState(false)

  const tabRefs = useRef({})
  const tabBarRef = useRef(null)
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0 })

  // Vitals Dial (driven by selected patient's recorded visits)
  const [dialValue, setDialValue] = useState(120)
  const [dialActive, setDialActive] = useState(true)
  const [dialPatientId, setDialPatientId] = useState('')

  // Alert Focus & Ambient Brightness
  const [alertsOn, setAlertsOn] = useState(true)
  const [brightness, setBrightness] = useState(20)
  const [brightDragging, setBrightDragging] = useState(false)

  // Quick Rounds Pill
  const [sceneSpinning, setSceneSpinning] = useState(false)
  const [sceneRipple, setSceneRipple] = useState(null)

  // Offline Sync Card
  const [syncing, setSyncing] = useState(false)
  const [syncPct, setSyncPct] = useState(0)

  // Audio Health Brief Player
  const [briefIdx, setBriefIdx] = useState(0)
  const [briefPlaying, setBriefPlaying] = useState(false)
  const [briefTime, setBriefTime] = useState(48)
  const [artWiping, setArtWiping] = useState(false)

  const [toastMsg, setToastMsg] = useState('')
  const [toastVisible, setToastVisible] = useState(false)
  const toastTimer = useRef(null)

  // Seva Health live data (Worker + Supervisor)
  const [worker, setWorker] = useState(null)
  const [isOnline, setIsOnline] = useState(true)
  const [today, setToday] = useState('')
  const [dateStr, setDateStr] = useState('')
  const [patients, setPatients] = useState([])
  const [followups, setFollowups] = useState([])
  const [rejectedReports, setRejectedReports] = useState([])
  const [visits, setVisits] = useState([])
  const [reportsData, setReportsData] = useState(null)
  const [doctors, setDoctors] = useState([])
  const [selectedDoctorId, setSelectedDoctorId] = useState(null)
  const [doctorPatients, setDoctorPatients] = useState([])
  const [doctorVisits, setDoctorVisits] = useState([])
  const [doctorSearch, setDoctorSearch] = useState('')
  const [doctorRiskFilter, setDoctorRiskFilter] = useState('all')

  // In-place Spatial Modals (New Visit & Patient Detail — never leaves /spatial)
  const [visitModalOpen, setVisitModalOpen] = useState(false)
  const [visitPatientId, setVisitPatientId] = useState('')
  const [newPatientName, setNewPatientName] = useState('')
  const [newPatientVillage, setNewPatientVillage] = useState('')
  const [newPatientAge, setNewPatientAge] = useState('')
  const [newPatientWeeks, setNewPatientWeeks] = useState('')
  const [visitPatientPhone, setVisitPatientPhone] = useState('')
  const [visitFollowupDate, setVisitFollowupDate] = useState('')
  const [visitTranscript, setVisitTranscript] = useState('')
  const [visitNotes, setVisitNotes] = useState('')
  const [visitSaving, setVisitSaving] = useState(false)
  const [visitListening, setVisitListening] = useState(false)
  const [selectedPatient, setSelectedPatient] = useState(null)
  const [selectedPatientReports, setSelectedPatientReports] = useState([])

  // Doctor Examination Report Modal for Follow-up Completion
  const [examFollowup, setExamFollowup] = useState(null)
  const [examDoctorId, setExamDoctorId] = useState('')
  const [examDiagnosis, setExamDiagnosis] = useState('')
  const [examPrescription, setExamPrescription] = useState('')
  const [examBp, setExamBp] = useState('')
  const [examHr, setExamHr] = useState('')
  const [examTemp, setExamTemp] = useState('')
  const [examSpo2, setExamSpo2] = useState('')
  const [examReport, setExamReport] = useState('')
  const [examSaving, setExamSaving] = useState(false)

  // Seva AI + Voice Mic state
  const [botInput, setBotInput] = useState('')
  const [botMessages, setBotMessages] = useState([
    { role: 'bot', text: UI_TEXT.mr.botWelcome }
  ])
  const handleLanguageChange = (newLang) => {
    setLang(newLang)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('seva_lang', newLang) } catch {}
    }
    setBotMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'bot') {
        return [{ role: 'bot', text: UI_TEXT[newLang].botWelcome }]
      }
      return prev
    })
  }
  const [botLoading, setBotLoading] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [aiPopupOpen, setAiPopupOpen] = useState(true)
  const recognitionRef = useRef(null)

  const roomRef = useRef(null)
  const stageRef = useRef(null)
  const dialSvgRef = useRef(null)
  const brightBarRef = useRef(null)
  const dialAnimRef = useRef(null)
  const brightAnimRef = useRef(null)

  const showToast = useCallback((msg) => {
    setToastMsg(msg)
    setToastVisible(true)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastVisible(false), 2400)
  }, [])

  // Fluid rem scale & desktop overflow
  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const prevHtmlFs = html.style.fontSize
    const prevBodyOverflow = body.style.overflow
    const prevBodyBg = body.style.background

    const applyScale = () => {
      if (window.innerWidth > 900) {
        html.style.fontSize = 'min(calc(100vw / 137.5), calc(100vh / 80.5))'
        body.style.overflow = 'hidden'
      } else {
        html.style.fontSize = '10px'
        body.style.overflow = 'auto'
      }
      body.style.background = '#141612'
    }
    applyScale()
    window.addEventListener('resize', applyScale)

    const params = new URLSearchParams(window.location.search)
    if (params.has('rec')) setRecMode(true)

    return () => {
      window.removeEventListener('resize', applyScale)
      html.style.fontSize = prevHtmlFs
      body.style.overflow = prevBodyOverflow
      body.style.background = prevBodyBg
    }
  }, [])

  // Intro choreography
  useEffect(() => {
    const t0 = setTimeout(() => setIntroReady(true), 80)
    const t1 = setTimeout(() => {
      animateBrightnessTo(76, 900, 20)
    }, 550)
    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
    }
  }, [])

  // Fetch Seva Health live data (Worker + Supervisor reports)
  const refreshSevaData = useCallback(async (workerId) => {
    if (!isDeviceOnline()) return
    try {
      const [pRes, fRes, vRes, rRes, dRes, rejRes] = await Promise.all([
        fetch(`/api/patients?worker_id=${workerId}`),
        fetch(`/api/followups?worker_id=${workerId}&status=pending`),
        fetch(`/api/visits?worker_id=${workerId}`),
        fetch('/api/reports'),
        fetch('/api/doctors'),
        fetch(`/api/followups?worker_id=${workerId}&status=completed&report_status=rejected`),
      ])
      if (pRes.ok) {
        const pd = await pRes.json()
        if (Array.isArray(pd)) setPatients(pd)
      }
      if (fRes.ok) {
        const fd = await fRes.json()
        if (Array.isArray(fd)) setFollowups(fd)
      }
      if (vRes.ok) {
        const vd = await vRes.json()
        if (Array.isArray(vd)) setVisits(vd)
      }
      if (rRes.ok) {
        const rd = await rRes.json()
        if (rd && !rd.error) setReportsData(rd)
      }
      if (dRes.ok) {
        const dd = await dRes.json()
        if (Array.isArray(dd?.doctors)) {
          setDoctors(dd.doctors)
          setSelectedDoctorId((prev) => prev || dd.doctors[0]?.id || null)
        }
      }
      if (rejRes.ok) {
        const rejRows = await rejRes.json()
        if (Array.isArray(rejRows)) setRejectedReports(rejRows)
      }
    } catch {
      // keep local cache
    }
  }, [])

  // Fetch ALL allocated patients + their full visit/problem records for the selected doctor
  useEffect(() => {
    if (!selectedDoctorId || !isDeviceOnline()) return
    let cancelled = false
    fetch(`/api/doctors?doctor_id=${selectedDoctorId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return
        if (Array.isArray(data.doctors)) setDoctors(data.doctors)
        if (Array.isArray(data.patients)) setDoctorPatients(data.patients)
        if (Array.isArray(data.visits)) setDoctorVisits(data.visits)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [selectedDoctorId, visits.length])

  // Fetch completed doctor examination reports when viewing a patient's portal modal
  useEffect(() => {
    if (!selectedPatient?.id || !isDeviceOnline()) {
      setSelectedPatientReports([])
      return
    }
    let cancelled = false
    fetch(`/api/followups?status=completed&patient_id=${selectedPatient.id}&admitted_only=1`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setSelectedPatientReports(rows)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [selectedPatient])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('seva_lang')
        if (saved && UI_TEXT[saved]) {
          setLang(saved)
          setBotMessages([{ role: 'bot', text: UI_TEXT[saved].botWelcome }])
        }
      } catch {}
    }
  }, [])

  useEffect(() => {
    const now = new Date()
    const locale = lang === 'hi' ? 'hi-IN' : lang === 'en' ? 'en-IN' : 'mr-IN'
    setDateStr(formatDigits(now.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), lang))
  }, [lang])

  useEffect(() => {
    setIsOnline(isDeviceOnline())
    const now = new Date()
    setToday(now.toISOString().split('T')[0])

    const parsed = getOrCreateWorker('asha')
    if (parsed?.role === 'patient') {
      router.replace('/patient')
      return
    }
    setWorker(parsed)
    if (parsed?.role === 'doctor' && parsed?.doctor_id) {
      setSelectedDoctorId(parsed.doctor_id)
      setActiveRail('doctors')
    }
    const lp = getLocalPatients()
    if (lp.length) setPatients(lp)
    const lv = getLocalVisits()
    if (lv.length) setVisits(lv)

    refreshSevaData(parsed.id)

    if (parsed?.role === 'patient' && parsed?.patient_id) {
      setDialPatientId(String(parsed.patient_id))
    }

    const onOnline = () => {
      setIsOnline(true)
      refreshSevaData(parsed.id)

    if (parsed?.role === 'patient' && parsed?.patient_id) {
      setDialPatientId(String(parsed.patient_id))
    }
    }
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshSevaData])

  // Recording mode cursor tracking only (no cursor-driven parallax motion)
  useEffect(() => {
    if (roomRef.current) roomRef.current.style.transform = 'none'
    if (stageRef.current) stageRef.current.style.transform = 'none'
    if (!recMode) return

    const onMove = (e) => {
      const isHover = !!e.target.closest('button, a, [data-interactive="true"]')
      setCursorPos((p) => ({ ...p, x: e.clientX, y: e.clientY, hover: isHover }))
    }
    const onDown = () => setCursorPos((p) => ({ ...p, down: true }))
    const onUp = () => setCursorPos((p) => ({ ...p, down: false }))

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
    }
  }, [recMode])

  // Update tab pill
  const updateTabPill = useCallback(() => {
    const el = tabRefs.current[activeZone]
    const bar = tabBarRef.current
    if (el && bar) {
      setPillStyle({ left: el.offsetLeft, width: el.offsetWidth })
    }
  }, [activeZone, lang])

  useEffect(() => {
    updateTabPill()
    window.addEventListener('resize', updateTabPill)
    return () => window.removeEventListener('resize', updateTabPill)
  }, [updateTabPill])


  // Offline Sync progress
  useEffect(() => {
    if (!syncing) return
    const iv = setInterval(() => {
      setSyncPct((p) => {
        if (p + 20 >= 100) {
          setSyncing(false)
          if (worker?.id) refreshSevaData(worker.id)
          showToast(t.syncCompleteToast)
          return 0
        }
        return p + 20
      })
    }, 400)
    return () => clearInterval(iv)
  }, [syncing, worker, refreshSevaData, showToast, t.syncCompleteToast])

  // Audio Health Brief ticker + Web Speech API audio playback
  useEffect(() => {
    if (!briefPlaying) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
      return
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis
      synth.cancel()
      const utter = new SpeechSynthesisUtterance(BRIEFS[briefIdx].script)
      utter.lang = speechLang
      utter.rate = 0.95
      const voices = synth.getVoices()
      const prefix = lang === 'en' ? 'en' : lang === 'hi' ? 'hi' : 'mr'
      const preferred = voices.find((v) => v.lang.startsWith(prefix)) || voices.find((v) => v.lang.startsWith('hi')) || voices.find((v) => v.lang.includes('IN'))
      if (preferred) utter.voice = preferred
      synth.speak(utter)
    }

    const iv = setInterval(() => {
      setBriefTime((t) => {
        const dur = BRIEFS[briefIdx].duration
        if (t + 1 >= dur) {
          setArtWiping(true)
          setTimeout(() => setArtWiping(false), 500)
          setBriefIdx((i) => (i + 1) % BRIEFS.length)
          return 0
        }
        return t + 1
      })
    }, 1000)

    return () => {
      clearInterval(iv)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [briefPlaying, briefIdx, BRIEFS, lang, speechLang])

  const animateDialTo = (target, duration = 700, fromVal = null) => {
    if (dialAnimRef.current) cancelAnimationFrame(dialAnimRef.current)
    const start = fromVal !== null ? fromVal : dialValue
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration)
      const ease = 1 - Math.pow(1 - p, 3)
      setDialValue(Math.round(start + (target - start) * ease))
      if (p < 1) dialAnimRef.current = requestAnimationFrame(step)
    }
    dialAnimRef.current = requestAnimationFrame(step)
  }

  const animateBrightnessTo = (target, duration = 800, fromVal = null) => {
    if (brightAnimRef.current) cancelAnimationFrame(brightAnimRef.current)
    const start = fromVal !== null ? fromVal : brightness
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration)
      const ease = 1 - Math.pow(1 - p, 3)
      setBrightness(Math.round(start + (target - start) * ease))
      if (p < 1) brightAnimRef.current = requestAnimationFrame(step)
    }
    brightAnimRef.current = requestAnimationFrame(step)
  }

  const handleZoneSwitch = (zoneId) => {
    if (zoneId === activeZone) return
    setCameraExpanded(false)
    setZoneWiping(true)
    setCardsDipping(true)
    setActiveZone(zoneId)
    setActiveRail('hub')
    const z = ZONES[zoneId]
    setTimeout(() => setZoneWiping(false), 450)
    setTimeout(() => setCardsDipping(false), 380)
    showToast(`${z.label} · ${z.cameraLabel}`)
  }

  const handlePlayRounds = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setSceneRipple({ x: e.clientX - rect.left, y: e.clientY - rect.top, key: Date.now() })
    setSceneSpinning(true)
    setTimeout(() => setSceneSpinning(false), 2400)
    setAlertsOn(true)
    animateBrightnessTo(86, 700)
    const z = ZONES[activeZone]
    setDialActive(true)
    setBriefPlaying(true)
    showToast(`${z.scene} · ${z.dialTitle} ${formatDigits(dialValue, lang)} ${z.dialUnit}, ${t.audioStartedSuffix}`)
  }

  const updateBrightnessFromPointer = (clientX) => {
    const bar = brightBarRef.current
    if (!bar) return
    const rect = bar.getBoundingClientRect()
    const pct = Math.max(0.01, Math.min(1, (clientX - rect.left) / rect.width))
    setBrightness(Math.round(pct * 100))
    if (!alertsOn) setAlertsOn(true)
  }

  const handleNextBrief = () => {
    setArtWiping(true)
    setTimeout(() => setArtWiping(false), 450)
    setBriefIdx((i) => (i + 1) % BRIEFS.length)
    setBriefTime(0)
    setBriefPlaying(true)
  }

  const handlePrevBrief = () => {
    if (briefTime > 5) {
      setBriefTime(0)
      return
    }
    setArtWiping(true)
    setTimeout(() => setArtWiping(false), 450)
    setBriefIdx((i) => (i - 1 + BRIEFS.length) % BRIEFS.length)
    setBriefTime(0)
    setBriefPlaying(true)
  }

  const sendBotQuery = async (text) => {
    const q = (text ?? botInput).trim()
    if (!q || botLoading) return
    if (!text) setBotInput('')
    setBotMessages((m) => [...m, { role: 'user', text: q }])
    setBotLoading(true)
    try {
      const res = await fetch('/api/bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, lang, workerId: worker?.id || 1 }),
      })
      const data = await res.json()
      setBotMessages((m) => [...m, { role: 'bot', text: data.answer || data.reply || t.botUnavailable }])
    } catch {
      setBotMessages((m) => [...m, { role: 'bot', text: t.botOffline }])
    } finally {
      setBotLoading(false)
    }
  }

  const handleSendBot = async (e) => {
    e.preventDefault()
    await sendBotQuery()
  }

  // Voice Mic for Seva AI (SpeechRecognition)
  const toggleVoiceMic = () => {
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
    setActiveRail('ai')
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
        setBotInput(transcript)
        sendBotQuery(transcript)
      }
      setIsListening(false)
    }
    rec.onerror = () => {
      setIsListening(false)
      showToast(t.micErrorToast)
    }
    rec.onend = () => {
      setIsListening(false)
    }
    try {
      rec.start()
    } catch {
      setIsListening(false)
    }
  }

  const zone = ZONES[activeZone]
  const activeDialPatient = patients.find((p) => String(p.id) === String(dialPatientId)) || patients[0] || null
  const dialReading = getPatientZoneReading(activeDialPatient?.id, activeZone, visits, zone)

  useEffect(() => {
    if (!dialPatientId && patients.length > 0) {
      setDialPatientId(String(patients[0].id))
    }
  }, [patients, dialPatientId])

  useEffect(() => {
    animateDialTo(dialReading.value, 650)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialReading.value, activeZone, activeDialPatient?.id])

  const isClinicalAlert =
    zone.alertDirection === 'high'
      ? dialValue >= zone.alertThreshold
      : dialValue <= zone.alertThreshold

  const dialPct = Math.max(0, Math.min(1, (dialValue - zone.dialMin) / (zone.dialMax - zone.dialMin)))
  const dialAngle = -135 + dialPct * 270
  const knobPos = polarToXY(130, 130, 104, dialAngle)
  const activeArcPath = describeArc(130, 130, 104, -135, Math.max(-134.5, dialAngle))
  const trackPath = describeArc(130, 130, 104, -135, 135)

  const dimOpacity = alertsOn ? ((100 - brightness) / 100) * 0.28 : 0.32
  const sunOpacity = alertsOn ? (brightness / 100) * 0.95 : 0.12

  const highRiskPatients = patients.filter((p) => p.risk_level === 'high')
  const overdueFollowups = today ? followups.filter((f) => f.due_date < today) : []
  const todayDueFollowups = today ? followups.filter((f) => f.due_date === today) : []
  const todayVisits = today ? visits.filter((v) => v.visit_date?.startsWith(today)) : []
  const brief = BRIEFS[briefIdx]
  const supSummary = reportsData?.summary || { totalPatients: patients.length, highRisk: highRiskPatients.length, mediumRisk: 0, lowRisk: 0, overdueFollowups: overdueFollowups.length, totalVisits: visits.length, totalWorkers: 1 }

  return (
    <div className={`haven-root ${introReady ? 'is-ready' : ''} ${recMode ? 'rec-cursor-hide' : ''}`}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap');

        .haven-root {
          --grad: linear-gradient(135deg, #e3fbb0 0%, #8ef0d6 45%, #3cc4b4 100%);
          --m2: #7ee8d0;
          --m3: #3cc4b4;
          --out: cubic-bezier(.16,1,.3,1);
          --ease: cubic-bezier(.65,0,.35,1);
          --spring: cubic-bezier(.34,1.56,.64,1);
          position: fixed;
          inset: 0;
          font-family: 'Manrope', 'Noto Sans Devanagari', system-ui, sans-serif;
          color: #fff;
          user-select: none;
          overflow: hidden;
        }

        .haven-root.rec-cursor-hide, .haven-root.rec-cursor-hide * { cursor: none !important; }

        #room {
          position: fixed;
          inset: 0;
          z-index: 0;
          background: #dcf8d0;
          filter: blur(22px);
          transition: filter 1.4s var(--out);
        }
        .haven-root.is-ready #room { filter: blur(0px); }
        #room .room-media {
          position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center center;
        }
        #room .sun-glow {
          position: absolute;
          inset: 0;
          background: radial-gradient(40% 50% at 18% 30%, rgba(227,251,176,.28), transparent 70%);
          mix-blend-mode: soft-light;
          pointer-events: none;
          transition: opacity 1s var(--ease);
        }
        #room .vignette {
          position: absolute;
          inset: 0;
          background: radial-gradient(75% 75% at 50% 50%, transparent 45%, rgba(12,18,16,.58) 100%);
          pointer-events: none;
        }
        #room .dim-layer {
          position: absolute;
          inset: 0;
          background: #121816;
          pointer-events: none;
          transition: opacity 1s var(--ease);
        }

        .glass {
          background: rgba(24, 48, 44, 0.58);
          backdrop-filter: blur(28px) saturate(1.35);
          -webkit-backdrop-filter: blur(28px) saturate(1.35);
          border: 1px solid rgba(255, 255, 255, 0.28);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 3rem 8rem -3rem rgba(14, 24, 22, 0.45);
        }

        .spatial-perspective {
          position: fixed;
          inset: 0;
          perspective: 1600px;
          z-index: 2;
          pointer-events: none;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .spatial-stage {
          position: relative;
          width: 136.4rem;
          height: 79.4rem;
          transform-style: preserve-3d;
          will-change: transform;
        }

        .spatial-topbar {
          position: absolute;
          top: 0;
          left: 8.4rem;
          right: 0;
          height: 6.2rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1.2rem;
          pointer-events: none;
          z-index: 20;
        }

        .seva-pill-bar {
          position: relative;
          height: 5rem;
          border-radius: 999px;
          padding: 0 1.1rem;
          display: flex;
          align-items: center;
          gap: 0.7rem;
          pointer-events: auto;
          flex-shrink: 0;
          opacity: 0;
          transform: translateY(-2rem);
          transition: opacity 0.8s var(--out) 0.4s, transform 0.8s var(--out) 0.4s;
        }
        .haven-root.is-ready .seva-pill-bar { opacity: 1; transform: translateY(0); }

        .mic-pill-btn {
          width: 3.4rem;
          height: 3.4rem;
          border-radius: 50%;
          border: 1px solid rgba(255,255,255,.28);
          background: rgba(255,255,255,.14);
          color: #fff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: transform 0.25s var(--spring), background 0.25s;
        }
        .mic-pill-btn:hover { transform: scale(1.08); background: rgba(126,232,208,.28); }
        .mic-pill-btn.listening {
          background: #ef4444;
          border-color: #fca5a5;
          animation: micPulse 1.2s ease-in-out infinite;
        }
        @keyframes micPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,.55); }
          50% { box-shadow: 0 0 0 1rem rgba(239,68,68,0); }
        }

        .tab-bar {
          position: relative;
          transform: translateY(-4rem);
          height: 5.8rem;
          padding: 0.5rem;
          border-radius: 999px;
          display: flex;
          align-items: center;
          gap: 0.3rem;
          pointer-events: auto;
          flex-shrink: 1;
          min-width: 0;
          opacity: 0;
          transition: transform 0.9s var(--out) 0.25s, opacity 0.9s var(--out) 0.25s;
        }
        .haven-root.is-ready .tab-bar { transform: translateY(0); opacity: 1; }
        .tab-indicator {
          position: absolute;
          top: 0.5rem;
          height: 4.8rem;
          background: #fff;
          border-radius: 999px;
          transition: left 0.7s var(--spring), width 0.7s var(--spring);
          z-index: 0;
        }
        .tab-btn {
          position: relative;
          z-index: 1;
          height: 4.8rem;
          padding: 0 1rem;
          border-radius: 999px;
          border: none;
          background: transparent;
          color: #fff;
          font-family: inherit;
          font-size: 1.55rem;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 0.55rem;
          cursor: pointer;
          transition: color 0.3s ease;
          white-space: nowrap;
        }
        .tab-btn.active { color: #1b1d19; }
        .tab-add {
          width: 4.8rem;
          height: 4.8rem;
          flex-shrink: 0;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,.12);
          color: #fff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          position: relative;
          z-index: 1;
          transition: transform 0.4s var(--spring), background 0.25s;
        }
        .tab-add:hover { transform: rotate(90deg); background: rgba(255,255,255,.24); }

        .icon-rail {
          position: absolute;
          left: 0;
          top: 43.4rem;
          width: 6.4rem;
          padding: 0.8rem;
          border-radius: 999px;
          display: flex;
          flex-direction: column;
          gap: 0.8rem;
          pointer-events: auto;
          z-index: 35;
          opacity: 0;
          transform: translateY(-50%) translateX(-4rem);
          transition: transform 0.9s var(--out) 0.35s, opacity 0.9s var(--out) 0.35s;
        }
        .haven-root.is-ready .icon-rail { opacity: 1; transform: translateY(-50%) translateX(0); }
        .rail-btn {
          position: relative;
          width: 4.8rem;
          height: 4.8rem;
          border-radius: 50%;
          border: none;
          background: transparent;
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: transform 0.35s var(--spring), background 0.25s, color 0.25s;
        }
        .rail-btn:hover { transform: scale(1.08); background: rgba(255,255,255,.14); }
        .rail-btn.active { background: #fff; color: #1b1d19; }
        .rail-tooltip {
          position: absolute;
          left: 6rem;
          top: 50%;
          transform: translateY(-50%) translateX(-0.8rem);
          padding: 0.6rem 1.2rem;
          border-radius: 999px;
          background: rgba(18, 34, 30, 0.88);
          color: #ffffff;
          font-size: 1.8rem;
          font-weight: 600;
          white-space: nowrap;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.25s var(--out), transform 0.25s var(--out);
        }
        .rail-btn:hover .rail-tooltip { opacity: 1; transform: translateY(-50%) translateX(0); }
        .rail-badge {
          position: absolute;
          top: 0.5rem;
          right: 0.5rem;
          width: 0.9rem;
          height: 0.9rem;
          border-radius: 50%;
          background: #ef4444;
          border: 1.5px solid #1b1d19;
        }

        .haven-window {
          position: absolute;
          left: 8.4rem;
          top: 7.4rem;
          width: 128rem;
          height: 72rem;
          border-radius: 4.2rem;
          pointer-events: auto;
          overflow: hidden;
          opacity: 0;
          transform: translateZ(-260px) translateY(6rem) scale(0.9);
          transition: transform 1.4s var(--out) 0.1s, opacity 1.1s var(--out) 0.1s;
        }
        .haven-root.is-ready .haven-window { opacity: 1; transform: translateZ(0) translateY(0) scale(1); }

        .inner-card {
          position: absolute;
          border-radius: 2.8rem;
          background: rgba(255, 255, 255, 0.085);
          border: 1px solid rgba(255, 255, 255, 0.16);
          overflow: hidden;
          opacity: 0;
          filter: blur(10px);
          transform: translateY(2.2rem);
          transition: opacity 0.8s var(--out), filter 0.8s var(--out), transform 0.5s var(--out), background 0.4s ease;
        }
        .haven-root.is-ready .inner-card { opacity: 1; filter: blur(0px); transform: translateY(0); }
        .haven-root.is-ready .inner-card.dip { transform: translateY(0.8rem) scale(0.985); }

        .c-cam {
          left: 2.2rem; top: 2.2rem; width: 61.2rem; height: 31rem;
          cursor: pointer; z-index: 5;
          transition: left 0.8s var(--ease), top 0.8s var(--ease), width 0.8s var(--ease), height 0.8s var(--ease), border-radius 0.8s var(--ease), opacity 0.8s var(--out), filter 0.8s var(--out);
        }
        .c-cam.expanded { left: 0; top: 0; width: 100%; height: 100%; border-radius: 4.2rem; z-index: 30; }
        .cam-still { width: 100%; height: 100%; object-fit: cover; object-position: center 24%; animation: kenBurns 14s ease-in-out infinite alternate; }
        @keyframes kenBurns { 0% { transform: scale(1) translate(0, 0); } 100% { transform: scale(1.08) translate(-1%, 0%); } }
        .cam-scanlines {
          position: absolute; inset: 0;
          background: repeating-linear-gradient(to bottom, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 2px);
          mix-blend-mode: overlay; pointer-events: none;
        }
        .cam-grad {
          position: absolute; inset: 0;
          background: linear-gradient(180deg, rgba(14,20,18,0.48) 0%, transparent 34%, transparent 58%, rgba(14,20,18,0.72) 100%);
          pointer-events: none;
        }
        .cam-curtain {
          position: absolute; inset: 0; background: #141a18;
          clip-path: inset(0 0 100% 0); transition: clip-path 0.42s var(--ease); pointer-events: none; z-index: 4;
        }
        .cam-curtain.wiping { clip-path: inset(0 0 0% 0); }
        .live-dot { width: 0.8rem; height: 0.8rem; border-radius: 50%; background: var(--m2); box-shadow: 0 0 1rem var(--m2); animation: pulseDot 1.6s ease-in-out infinite; }
        @keyframes pulseDot { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.8); } }

        .c-dial { left: 65.2rem; top: 2.2rem; width: 60.6rem; height: 45rem; padding: 2.4rem 2.8rem; display: flex; flex-direction: column; align-items: center; justify-content: space-between; }
        .gear-btn {
          width: 3.8rem; height: 3.8rem; border-radius: 50%; border: 1px solid rgba(255,255,255,.16);
          background: rgba(255,255,255,.08); color: #fff; display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: transform 0.5s var(--spring), background 0.25s;
        }
        .gear-btn:hover { transform: rotate(120deg); background: rgba(255,255,255,.18); }

        .c-scene { left: 2.2rem; top: 35rem; width: 29.7rem; height: 8rem; border-radius: 999px; padding: 0 1.4rem; display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; cursor: pointer; }
        .sun-spin { animation: spin360 2.4s var(--out); }
        @keyframes spin360 { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .scene-ripple {
          position: absolute; width: 2rem; height: 2rem; border-radius: 50%;
          background: radial-gradient(circle, rgba(227,251,176,0.55), transparent 70%);
          transform: translate(-50%, -50%) scale(0); animation: rippleExpand 0.8s var(--out) forwards; pointer-events: none;
        }
        @keyframes rippleExpand { to { transform: translate(-50%, -50%) scale(16); opacity: 0; } }

        .c-vac { left: 2.2rem; top: 44.8rem; width: 29.7rem; height: 25rem; padding: 2rem; display: flex; flex-direction: column; justify-content: space-between; }
        .vac-spin { animation: spinLinear 1.4s linear infinite; }
        @keyframes spinLinear { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

        .c-lights {
          left: 33.7rem; top: 35rem; width: 29.7rem; height: 25rem; padding: 2rem;
          display: flex; flex-direction: column; justify-content: space-between;
          transition: background 0.5s ease, color 0.4s ease, opacity 0.8s var(--out), filter 0.8s var(--out);
        }
        .c-lights.on { background: var(--grad); color: #133834; border-color: rgba(255,255,255,.45); }

        .c-bright { left: 33.7rem; top: 61.8rem; width: 29.7rem; height: 8rem; border-radius: 999px; cursor: ew-resize; display: flex; align-items: center; padding: 0 2.2rem; }
        .c-bright.disabled { filter: grayscale(1); opacity: 0.55; pointer-events: none; }

        .c-music { left: 65.2rem; top: 49rem; width: 60.6rem; height: 20.8rem; padding: 1.8rem; display: flex; gap: 2rem; align-items: center; }
        .eq-bar { width: 0.25rem; background: var(--m2); border-radius: 999px; animation: eqBounce 0.9s ease-in-out infinite alternate; }
        .eq-bar.paused { animation-play-state: paused; height: 0.4rem !important; }
        @keyframes eqBounce { 0% { height: 0.4rem; } 100% { height: 1.3rem; } }
        .art-wipe { animation: artClip 0.45s var(--out); }
        @keyframes artClip { 0% { clip-path: inset(0 100% 0 0); } 100% { clip-path: inset(0 0% 0 0); } }

        .title-roll { transition: transform 0.35s var(--out), opacity 0.35s var(--out); }
        .inner-card.dip .title-roll { transform: translateY(0.5rem); opacity: 0.5; }

        .haven-toast {
          position: fixed; bottom: 3rem; left: 50%; transform: translateX(-50%) translateY(3rem);
          padding: 1.1rem 2rem 1.1rem 1.4rem; border-radius: 999px; display: flex; align-items: center; gap: 1rem;
          font-size: 1.95rem; font-weight: 600; z-index: 60; opacity: 0; pointer-events: none;
          transition: transform 0.7s var(--out), opacity 0.5s var(--out);
        }
        .haven-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

        .rec-cursor {
          position: fixed; width: 52px; height: 52px; border-radius: 50%; pointer-events: none; z-index: 9999;
          transform: translate(-50%, -50%) scale(1); background: rgba(255, 255, 255, 0.22);
          border: 1px solid rgba(255, 255, 255, 0.45); backdrop-filter: blur(8px);
          transition: transform 0.18s var(--out), background 0.2s, border-color 0.2s;
        }
        .rec-cursor.hover { background: rgba(126, 232, 208, 0.32); border-color: var(--m2); transform: translate(-50%, -50%) scale(1.15); }
        .rec-cursor.down { transform: translate(-50%, -50%) scale(0.85); background: rgba(60, 196, 180, 0.45); }

        .h-toggle {
          width: 4.8rem; height: 2.8rem; border-radius: 999px; background: rgba(255,255,255,.2);
          border: 1px solid rgba(255,255,255,.25); position: relative; cursor: pointer; transition: background 0.3s ease;
        }
        .h-toggle.on { background: var(--m3); }
        .c-lights.on .h-toggle.on { background: rgba(19, 56, 52, 0.85); }
        .h-toggle-knob { position: absolute; top: 0.3rem; left: 0.3rem; width: 2rem; height: 2rem; border-radius: 50%; background: #fff; transition: transform 0.35s var(--spring); }
        .h-toggle.on .h-toggle-knob { transform: translateX(2rem); }

        .seva-panel { position: absolute; inset: 2rem; overflow-y: auto; padding: 1rem; display: flex; flex-direction: column; gap: 1.6rem; }
        .seva-panel::-webkit-scrollbar { width: 6px; }
        .seva-panel::-webkit-scrollbar-thumb { background: rgba(255,255,255,.22); border-radius: 999px; }
        .seva-stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.4rem; }
        .seva-card { border-radius: 2.4rem; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); padding: 1.8rem; }
        .risk-pill { padding: 0.35rem 1rem; border-radius: 999px; font-size: 1.7rem; font-weight: 700; white-space: nowrap; }
        .risk-high { background: rgba(239,68,68,.24); color: #fca5a5; border: 1px solid rgba(239,68,68,.45); }
        .risk-medium { background: rgba(245,158,11,.24); color: #fcd34d; border: 1px solid rgba(245,158,11,.45); }
        .risk-low { background: rgba(126,232,208,.22); color: #8ef0d6; border: 1px solid rgba(126,232,208,.45); }

        @media (max-width: 900px) {
          .haven-root { position: relative; min-height: 100vh; overflow-y: auto; overflow-x: hidden; padding: 1.6rem; }
          .spatial-perspective { position: relative; perspective: none; display: block; }
          .spatial-stage { width: 100%; height: auto; }
          .spatial-topbar { position: relative; left: auto; right: auto; height: auto; flex-direction: column-reverse; align-items: stretch; gap: 1rem; margin-bottom: 1.2rem; }
          .seva-pill-bar { position: relative; top: auto; right: auto; margin-bottom: 0; justify-content: space-between; width: 100%; flex-wrap: wrap; height: auto; padding: 0.8rem 1.2rem; }
          .tab-bar { position: relative; top: auto; left: auto; transform: none !important; width: 100%; overflow-x: auto; margin-bottom: 1.6rem; }
          .icon-rail { display: none; }
          .haven-window {
            position: relative; left: auto; top: auto; width: 100%; height: auto; min-height: 60rem;
            padding: 1.6rem; display: grid; grid-template-columns: 1fr 1fr; gap: 1.4rem; transform: none !important;
          }
          .inner-card { position: relative !important; left: auto !important; top: auto !important; width: 100% !important; }
          .c-cam { grid-column: 1 / -1; aspect-ratio: 16 / 9; height: auto !important; }
          .c-dial { grid-column: 1 / -1; height: auto !important; }
          .c-scene, .c-bright { height: 7rem !important; }
          .c-vac, .c-lights { height: 22rem !important; }
          .c-music { grid-column: 1 / -1; height: auto !important; }
          .seva-panel { position: relative; inset: auto; grid-column: 1 / -1; }
          .seva-stat-grid { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 480px) {
          .c-scene, .c-bright { grid-column: 1 / -1; }
        }
      `}</style>

      {/* Hospital / Clinic Ambient Background */}
      <div id="room" ref={roomRef}>
        <img src={BG_HOSPITAL} alt="Seva Health Clinic" className="room-media" />
        <div className="sun-glow" style={{ opacity: sunOpacity }} />
        <div className="vignette" />
        <div className="dim-layer" style={{ opacity: dimOpacity }} />
      </div>

      <div className="spatial-perspective">
        <div className="spatial-stage" ref={stageRef}>
          <div className="spatial-topbar">
            {/* Top Tab Bar (Healthcare Zones) */}
            <nav className="tab-bar glass" ref={tabBarRef} aria-label="Healthcare Zones">
            <div className="tab-indicator" style={{ left: pillStyle.left, width: pillStyle.width }} />
            {Object.values(ZONES).map((z) => {
              const isActive = activeZone === z.id
              return (
                <button
                  key={z.id}
                  ref={(el) => { tabRefs.current[z.id] = el }}
                  className={`tab-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleZoneSwitch(z.id)}
                  data-interactive="true"
                >
                  {z.id === 'overview' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                    </svg>
                  )}
                  {z.id === 'home_visit' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>
                  )}
                  {z.id === 'maternal' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  )}
                  {z.id === 'child' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="8" r="5" />
                      <path d="M20 21a8 8 0 1 0-16 0" />
                    </svg>
                  )}
                  {z.id === 'telehealth' && (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
                      <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
                      <circle cx="20" cy="10" r="2" />
                    </svg>
                  )}
                  <span>{z.label}</span>
                </button>
              )
            })}
            <button
              className="tab-add"
              aria-label="Quick actions"
              onClick={() => setQuickModalOpen((v) => !v)}
              data-interactive="true"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </nav>

            {/* Top-Right Status Pill with Language Toggle, Mic & Quick Visit */}
            <div className="seva-pill-bar glass">
              <div
                role="group"
                aria-label="Language Selector"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem',
                  padding: '0.2rem',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,.1)',
                  border: '1px solid rgba(255,255,255,.18)',
                }}
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.code
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      data-interactive="true"
                      onClick={() => handleLanguageChange(opt.code)}
                      style={{
                        border: 'none',
                        borderRadius: '999px',
                        padding: '0.3rem 0.75rem',
                        fontSize: '1.5rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: active ? '#fff' : 'transparent',
                        color: active ? '#133834' : 'rgba(255,255,255,.85)',
                        transition: 'background 0.2s ease, color 0.2s ease',
                      }}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              <span style={{ opacity: 0.35 }}>|</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.65rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                <span style={{ width: '0.8rem', height: '0.8rem', borderRadius: '50%', background: isOnline ? '#7ee8d0' : '#f87171', boxShadow: isOnline ? '0 0 0.8rem #7ee8d0' : 'none' }} />
                {formatPersonName(worker?.name, lang)?.split(' ')[0] || t.defaultWorkerFirst}{t.workerSuffix ? ` ${t.workerSuffix}` : ''} · {isOnline ? t.syncedShort : t.offlineShort}
              </span>
              <span style={{ opacity: 0.35 }}>|</span>
              <button
                data-interactive="true"
                onClick={toggleVoiceMic}
                className={`mic-pill-btn ${isListening ? 'listening' : ''}`}
                title={t.voiceMicTitle}
                aria-label="Voice Microphone"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                </svg>
              </button>
              <button
                data-interactive="true"
                onClick={() => {
                  setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                  setVisitTranscript('')
                  setVisitNotes('')
                  setVisitModalOpen(true)
                }}
                style={{
                  border: 'none',
                  background: 'var(--grad)',
                  color: '#133834',
                  padding: '0.5rem 1.1rem',
                  borderRadius: '999px',
                  fontSize: '1.6rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {t.newVisitBtn}
              </button>
            </div>
          </div>

          {/* Left Icon Rail */}
          <aside className="icon-rail glass" aria-label="Seva Health Navigation">
            {RAIL_ITEMS.map((item) => {
              const isActive = activeRail === item.id
              return (
                <button
                  key={item.id}
                  className={`rail-btn ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveRail(item.id)}
                  data-interactive="true"
                >
                  {item.id === 'hub' && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </svg>
                  )}
                  {item.id === 'home' && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                    </svg>
                  )}
                  {item.id === 'patients' && (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      </svg>
                      {highRiskPatients.length > 0 && <span className="rail-badge" />}
                    </>
                  )}
                  {item.id === 'followups' && (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      {(overdueFollowups.length > 0 || rejectedReports.length > 0) && <span className="rail-badge" />}
                    </>
                  )}
                  {item.id === 'doctors' && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
                      <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
                      <circle cx="20" cy="10" r="2" />
                    </svg>
                  )}
                  {item.id === 'ai' && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="22" />
                    </svg>
                  )}
                  <span className="rail-tooltip glass">{item.label}</span>
                </button>
              )
            })}
          </aside>

          {/* Main Spatial Window */}
          <main className="haven-window glass">
            {activeRail === 'hub' && (
              <>
                {/* 1. Hospital / Clinic Live Feed */}
                <div
                  className={`inner-card c-cam ${cameraExpanded ? 'expanded' : ''} ${cardsDipping ? 'dip' : ''}`}
                  onClick={() => setCameraExpanded((e) => !e)}
                  data-interactive="true"
                >
                  <img
                    src={zone.feedUrl}
                    alt={zone.cameraLabel}
                    className="cam-still"
                    style={{
                      objectFit: zone.feedUrl === '/images/aiamswp-logo.jpg' ? 'contain' : 'cover',
                      objectPosition: zone.feedUrl === '/images/asha-health-centre.jpg' ? 'center 22%' : 'center center',
                      background: zone.feedUrl === '/images/aiamswp-logo.jpg' ? '#ffffff' : 'transparent',
                      padding: zone.feedUrl === '/images/aiamswp-logo.jpg' ? '1.2rem' : '0',
                    }}
                  />
                  <div className="cam-scanlines" />
                  <div className="cam-grad" />
                  <div className={`cam-curtain ${zoneWiping ? 'wiping' : ''}`} />

                  <div style={{ position: 'absolute', top: '1.6rem', left: '1.6rem', right: '1.6rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 2 }}>
                    <div className="glass" style={{ padding: '0.55rem 1.2rem', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '0.7rem', fontSize: '1.8rem', fontWeight: 600 }}>
                      <span className="live-dot" />
                      <span>{t.liveFeed}</span>
                    </div>
                  </div>

                  <div style={{ position: 'absolute', bottom: '1.6rem', left: '1.8rem', zIndex: 2 }} className="title-roll">
                    <div style={{ fontSize: '2.3rem', fontWeight: 600 }}>{zone.cameraLabel}</div>
                    <div style={{ fontSize: '1.85rem', color: 'rgba(255,255,255,.72)' }}>
                      {zone.cameraSub} {cameraExpanded ? t.clickToShrink : ''}
                    </div>
                  </div>
                </div>

                {/* 2. Clinical Vitals & CDSS Dial (Read-only, driven by selected patient's recorded visits) */}
                <div className={`inner-card c-dial ${cardsDipping ? 'dip' : ''}`}>
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.8rem' }}>
                    <div className="title-roll" style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '2.8rem', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                        {zone.dialTitle} · {formatDigits(dialValue, lang)}{dialReading.diastolic ? `/${formatDigits(dialReading.diastolic, lang)}` : ''} {zone.dialUnit}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', padding: '0.35rem 1rem', borderRadius: '999px', background: 'rgba(255,255,255,.1)', fontSize: '1.7rem', fontWeight: 600 }}>
                          <span
                            style={{
                              width: '0.7rem',
                              height: '0.7rem',
                              borderRadius: '50%',
                              background: !dialActive ? '#888' : isClinicalAlert ? '#fb923c' : '#7ee8d0',
                              boxShadow: !dialActive ? 'none' : isClinicalAlert ? '0 0 0.8rem #fb923c' : '0 0 0.8rem #7ee8d0',
                            }}
                          />
                          <span>{!dialActive ? t.checkPaused : isClinicalAlert ? zone.alertLabel : zone.normalLabel}</span>
                        </div>
                        {patients.length > 0 && (
                          <select
                            aria-label={t.selectPatientLabel}
                            value={activeDialPatient?.id ? String(activeDialPatient.id) : ''}
                            onChange={(e) => setDialPatientId(e.target.value)}
                            data-interactive="true"
                            style={{
                              padding: '0.35rem 0.9rem',
                              borderRadius: '999px',
                              border: '1px solid rgba(255,255,255,.22)',
                              background: 'rgba(20,30,28,.75)',
                              color: '#e3fbb0',
                              fontSize: '1.65rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              maxWidth: '20rem',
                            }}
                          >
                            {patients.map((p) => (
                              <option key={p.id} value={String(p.id)}>
                                {formatPersonName(p.name, lang)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                    <button
                      className="gear-btn"
                      aria-label="Open CDSS Visit Form"
                      onClick={() => {
                        setVisitPatientId(activeDialPatient?.id ? String(activeDialPatient.id) : (patients[0]?.id ? String(patients[0].id) : ''))
                        setVisitTranscript('')
                        setVisitNotes('')
                        setVisitModalOpen(true)
                      }}
                      data-interactive="true"
                      title={t.visitModalTitle}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </button>
                  </div>

                  <div style={{ position: 'relative', width: '26rem', height: '24rem', marginTop: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg
                      ref={dialSvgRef}
                      viewBox="0 0 260 260"
                      style={{ width: '26rem', height: '26rem' }}
                    >
                      <defs>
                        <linearGradient id="dialGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#e3fbb0" />
                          <stop offset="50%" stopColor="#8ef0d6" />
                          <stop offset="100%" stopColor="#3cc4b4" />
                        </linearGradient>
                        <linearGradient id="dialWarnGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#fde68a" />
                          <stop offset="100%" stopColor="#f97316" />
                        </linearGradient>
                        <filter id="dialGlow" x="-20%" y="-20%" width="140%" height="140%">
                          <feGaussianBlur stdDeviation="6" result="blur" />
                        </filter>
                      </defs>

                      <path d={trackPath} fill="none" stroke="rgba(40,42,38,.45)" strokeWidth="22" strokeLinecap="round" />

                      {dialActive && (
                        <path
                          d={activeArcPath}
                          fill="none"
                          stroke={isClinicalAlert ? 'url(#dialWarnGrad)' : 'url(#dialGrad)'}
                          strokeWidth="22"
                          strokeLinecap="round"
                          filter="url(#dialGlow)"
                          opacity="0.65"
                        />
                      )}

                      <path
                        d={activeArcPath}
                        fill="none"
                        stroke={!dialActive ? 'rgba(150,155,150,.35)' : isClinicalAlert ? 'url(#dialWarnGrad)' : 'url(#dialGrad)'}
                        strokeWidth="22"
                        strokeLinecap="round"
                      />

                      {Array.from({ length: 31 }).map((_, idx) => {
                        const tDeg = -135 + (idx / 30) * 270
                        const isMajor = idx % 5 === 0
                        const p1 = polarToXY(130, 130, 82, tDeg)
                        const p2 = polarToXY(130, 130, isMajor ? 72 : 76, tDeg)
                        const lit = dialActive && tDeg <= dialAngle + 0.5
                        return (
                          <line
                            key={idx}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={lit ? '#ffffff' : 'rgba(255,255,255,.28)'}
                            strokeWidth={isMajor ? 2.2 : 1.3}
                            strokeLinecap="round"
                          />
                        )
                      })}

                      <circle cx={knobPos.x} cy={knobPos.y} r="9" fill="#fff" opacity={dialActive ? 1 : 0.45} />
                    </svg>

                    <button
                      onClick={() => {
                        setDialActive((p) => {
                          showToast(!p ? t.monitoringOn : t.monitoringOff)
                          return !p
                        })
                      }}
                      data-interactive="true"
                      style={{
                        position: 'absolute',
                        width: '6.4rem',
                        height: '6.4rem',
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,.2)',
                        background: 'rgba(30,32,28,.85)',
                        color: !dialActive ? 'rgba(255,255,255,.5)' : isClinicalAlert ? '#fb923c' : '#7ee8d0',
                        boxShadow: !dialActive ? 'none' : isClinicalAlert ? '0 0 2.4rem rgba(251,146,60,.45)' : '0 0 2.4rem rgba(126,232,208,.45)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                      aria-label="Toggle CDSS dial"
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                      </svg>
                    </button>
                  </div>

                  <div style={{ textAlign: 'center', marginTop: '-1.6rem' }}>
                    <div style={{ fontSize: '4.2rem', fontWeight: 600, lineHeight: 1, letterSpacing: '-0.03em' }}>
                      {formatDigits(dialValue, lang)}{dialReading.diastolic ? `/${formatDigits(dialReading.diastolic, lang)}` : ''} <span style={{ fontSize: '2.5rem', opacity: 0.7 }}>{zone.dialUnit}</span>
                    </div>
                    <div style={{ fontSize: '1.75rem', color: 'rgba(255,255,255,.72)', marginTop: '0.4rem' }}>
                      {activeDialPatient ? `${formatPersonName(activeDialPatient.name, lang)} · ` : ''}
                      {dialReading.isRecorded
                        ? `${t.recordedLabel} ${formatDateByLang(dialReading.date, lang, { day: 'numeric', month: 'short' })}`
                        : t.baselineLabel}
                    </div>
                  </div>
                </div>

                {/* 3. Morning Rounds / Quick Clinical Mode Pill */}
                <div
                  className={`inner-card c-scene ${cardsDipping ? 'dip' : ''}`}
                  onClick={handlePlayRounds}
                  data-interactive="true"
                >
                  {sceneRipple && (
                    <span key={sceneRipple.key} className="scene-ripple" style={{ left: sceneRipple.x, top: sceneRipple.y }} />
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0, flex: 1 }}>
                    <div style={{ width: '4.8rem', height: '4.8rem', flexShrink: 0, borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg className={sceneSpinning ? 'sun-spin' : ''} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2" /><path d="M12 20v2" />
                        <path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" />
                        <path d="M2 12h2" /><path d="M20 12h2" />
                      </svg>
                    </div>
                    <div className="title-roll" style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '2.1rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{zone.scene}</div>
                      <div style={{ fontSize: '1.7rem', color: 'rgba(255,255,255,.62)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{zone.sceneSub}</div>
                    </div>
                  </div>
                  <div style={{ width: '3.8rem', height: '3.8rem', flexShrink: 0, borderRadius: '50%', background: 'rgba(255,255,255,.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                  </div>
                </div>

                {/* 4. Offline Sync & PHC Queue Card */}
                <div className={`inner-card c-vac ${cardsDipping ? 'dip' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', gap: '0.8rem' }}>
                      <div style={{ width: '4.2rem', height: '4.2rem', borderRadius: '50%', background: 'rgba(255,255,255,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg className={syncing ? 'vac-spin' : ''} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                          <path d="M3 3v5h5" />
                          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                          <path d="M16 16h5v5" />
                        </svg>
                      </div>
                      <div style={{ width: '4.2rem', height: '4.2rem', borderRadius: '50%', background: 'rgba(255,255,255,.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.85 }}>
                        <span style={{ fontSize: '1.85rem', fontWeight: 700 }}>{formatDigits(visits.length, lang)}</span>
                      </div>
                    </div>
                    <span style={{ fontSize: '1.8rem', fontWeight: 600, color: syncing ? '#8ef0d6' : 'rgba(255,255,255,.72)' }}>
                      {syncing ? `${formatDigits(syncPct, lang)}%` : isOnline ? t.onlineShort : t.offlineShort}
                    </span>
                  </div>

                  <div>
                    <div className="title-roll" style={{ marginBottom: '1rem' }}>
                      <div style={{ fontSize: '2.2rem', fontWeight: 600 }}>{zone.syncTitle}</div>
                      <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.62)' }}>
                        {syncing ? `${zone.syncActive} · ${formatDigits(syncPct, lang)}%` : `${formatDigits(visits.length, lang)} ${t.visitsWord} · ${zone.syncIdle}`}
                      </div>
                    </div>

                    {syncing && (
                      <div style={{ height: '0.45rem', borderRadius: '999px', background: 'rgba(255,255,255,.14)', marginBottom: '1rem', overflow: 'hidden' }}>
                        <div style={{ width: `${syncPct}%`, height: '100%', background: 'var(--grad)', transition: 'width 0.35s linear' }} />
                      </div>
                    )}

                    <div
                      className={`h-toggle ${syncing ? 'on' : ''}`}
                      onClick={() => {
                        setSyncing((v) => {
                          if (!v) setSyncPct(20)
                          else setSyncPct(0)
                          return !v
                        })
                      }}
                      data-interactive="true"
                    >
                      <div className="h-toggle-knob" />
                    </div>
                  </div>
                </div>

                {/* 5. High-Risk & Follow-up Alerts Card (Mint Gradient) */}
                <div className={`inner-card c-lights ${alertsOn ? 'on' : ''} ${cardsDipping ? 'dip' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div
                      onClick={() => setActiveRail('home')}
                      data-interactive="true"
                      style={{
                        width: '4.6rem',
                        height: '4.6rem',
                        borderRadius: '50%',
                        background: alertsOn ? 'rgba(19, 56, 52, 0.14)' : 'rgba(255,255,255,.12)',
                        boxShadow: alertsOn ? `0 0 ${1 + (brightness / 100) * 2.4}rem rgba(255, 240, 175, ${0.35 + (brightness / 100) * 0.5})` : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                      title={t.fullDashboardTitle}
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </div>
                    <span style={{ fontSize: '1.85rem', fontWeight: 700 }}>
                      {formatDigits(highRiskPatients.length, lang)} {t.highShort}
                    </span>
                  </div>

                  <div>
                    <div className="title-roll" style={{ marginBottom: '1.2rem', cursor: 'pointer' }} onClick={() => setActiveRail('followups')} data-interactive="true">
                      <div style={{ fontSize: '2.25rem', fontWeight: 600 }}>{zone.alertCardTitle}</div>
                      <div style={{ fontSize: '1.8rem', opacity: 0.8 }}>
                        {formatDigits(overdueFollowups.length, lang)} {t.overdueFollowupsLabel} · {formatDigits(patients.length, lang)} {t.patientsWord}
                      </div>
                    </div>
                    <div
                      className={`h-toggle ${alertsOn ? 'on' : ''}`}
                      onClick={() => setAlertsOn((v) => !v)}
                      data-interactive="true"
                    >
                      <div className="h-toggle-knob" />
                    </div>
                  </div>
                </div>

                {/* 6. Ambient Visibility / Brightness Slider */}
                <div
                  ref={brightBarRef}
                  className={`inner-card c-bright ${!alertsOn ? 'disabled' : ''} ${cardsDipping ? 'dip' : ''}`}
                  data-interactive="true"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setBrightDragging(true)
                    updateBrightnessFromPointer(e.clientX)
                  }}
                  onPointerMove={(e) => {
                    if (brightDragging) updateBrightnessFromPointer(e.clientX)
                  }}
                  onPointerUp={(e) => {
                    if (brightDragging) {
                      setBrightDragging(false)
                      e.currentTarget.releasePointerCapture(e.pointerId)
                    }
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: `${Math.max(18, brightness)}%`,
                      background: 'var(--grad)',
                      borderRadius: '999px',
                      transition: brightDragging ? 'none' : 'width 0.25s ease',
                    }}
                  />
                  <div style={{ position: 'relative', zIndex: 2, width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#133834', fontWeight: 700, fontSize: '1.95rem' }}>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      style={{ transform: brightDragging ? `rotate(${brightness * 3.6}deg)` : 'none', transition: 'transform 0.1s linear' }}
                    >
                      <circle cx="12" cy="12" r="4" />
                      <path d="M12 2v2" /><path d="M12 20v2" />
                      <path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" />
                      <path d="M2 12h2" /><path d="M20 12h2" />
                    </svg>
                    <span style={{ color: brightness < 75 ? '#fff' : '#133834', textShadow: brightness < 75 ? '0 1px 4px rgba(0,0,0,.4)' : 'none' }}>
                      {formatDigits(brightness, lang)}%
                    </span>
                  </div>
                </div>

                {/* 7. Marathi Health Audio Brief Player */}
                <div className={`inner-card c-music ${cardsDipping ? 'dip' : ''}`}>
                  <img
                    key={brief.art}
                    src={brief.art}
                    alt={brief.title}
                    className={artWiping ? 'art-wipe' : ''}
                    style={{ width: '17rem', height: '17rem', borderRadius: '2rem', objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem' }}>
                      <div className="glass" style={{ padding: '0.45rem 1.1rem', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '0.7rem', fontSize: '1.7rem', fontWeight: 600, minWidth: 0 }}>
                        <span style={{ width: '1.8rem', height: '1.8rem', flexShrink: 0, borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>♪</span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.audioGuideHeader}</span>
                        <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: '0.2rem', height: '1.3rem', flexShrink: 0 }}>
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0s' }} />
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0.25s' }} />
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0.45s' }} />
                        </span>
                      </div>
                      <span style={{ fontSize: '1.75rem', color: 'rgba(255,255,255,.68)', fontVariantNumeric: 'tabular-nums', flexShrink: 0, whiteSpace: 'nowrap' }}>
                        {formatClock(briefTime, lang)} / {formatClock(brief.duration, lang)}
                      </span>
                    </div>

                    <div className="title-roll" style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '2.5rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{brief.title}</div>
                      <div style={{ fontSize: '1.85rem', color: 'rgba(255,255,255,.62)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{brief.artist}</div>
                    </div>

                    <div>
                      <div
                        data-interactive="true"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect()
                          const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                          setBriefTime(Math.floor(pct * brief.duration))
                        }}
                        style={{ height: '0.5rem', borderRadius: '999px', background: 'rgba(255,255,255,.16)', cursor: 'pointer', overflow: 'hidden', marginBottom: '1rem' }}
                      >
                        <div style={{ width: `${(briefTime / brief.duration) * 100}%`, height: '100%', background: 'var(--grad)' }} />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '1.4rem' }}>
                        <button onClick={handlePrevBrief} data-interactive="true" style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }} aria-label="Previous brief">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="19 20 9 12 19 4 19 20" /><line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" strokeWidth="2.5" /></svg>
                        </button>
                        <button
                          onClick={() => setBriefPlaying((p) => !p)}
                          data-interactive="true"
                          style={{ width: '3.6rem', height: '3.6rem', borderRadius: '50%', border: 'none', background: '#fff', color: '#1b1d19', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                          aria-label="Play or pause brief"
                        >
                          {briefPlaying ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4" /></svg>
                          )}
                        </button>
                        <button onClick={handleNextBrief} data-interactive="true" style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }} aria-label="Next brief">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4" /><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" strokeWidth="2.5" /></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Complete Worker + Supervisor Dashboard Features (Home Rail) */}
            {activeRail === 'home' && (
              <div className="seva-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '2.8rem', fontWeight: 700 }}>{t.greetingPrefix} {formatPersonName(worker?.name, lang)?.split(' ')[0] || t.defaultWorkerFirst}{t.workerSuffix ? ` ${t.workerSuffix}` : ''}</div>
                    <div style={{ fontSize: '1.85rem', color: 'rgba(255,255,255,.7)' }}>{dateStr || t.nhmDefaultDate} · {t.blockName}</div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
                    {overdueFollowups.length > 0 && (
                      <span className="risk-pill risk-high">{formatDigits(overdueFollowups.length, lang)} {t.overdueBadgeSuffix}</span>
                    )}
                    <button
                      data-interactive="true"
                      onClick={() => {
                        setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                        setVisitTranscript('')
                        setVisitNotes('')
                        setVisitModalOpen(true)
                      }}
                      style={{ padding: '0.9rem 1.6rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.85rem', cursor: 'pointer' }}
                    >
                      {t.newVisitFullBtn}
                    </button>
                  </div>
                </div>

                {/* 4 Key Stats */}
                <div className="seva-stat-grid">
                  <div className="seva-card">
                    <div style={{ fontSize: '3.3rem', fontWeight: 700, color: '#8ef0d6' }}>{formatDigits(patients.length, lang)}</div>
                    <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.72)' }}>{t.statTotalPatients}</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '3.3rem', fontWeight: 700, color: '#fca5a5' }}>{formatDigits(highRiskPatients.length, lang)}</div>
                    <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.72)' }}>{t.statHighRisk} ({highRiskPatients.length > 0 ? t.statUrgent : t.statOkayNow})</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '3.3rem', fontWeight: 700, color: '#fcd34d' }}>{formatDigits(overdueFollowups.length + todayDueFollowups.length, lang)}</div>
                    <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.72)' }}>{t.statFollowupsDue} ({formatDigits(overdueFollowups.length, lang)} {t.statLate} · {formatDigits(todayDueFollowups.length, lang)} {t.statToday})</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '3.3rem', fontWeight: 700, color: '#e3fbb0' }}>{formatDigits(todayVisits.length, lang)}</div>
                    <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.72)' }}>{t.statTodayVisits} ({t.statTotalPrefix} {formatDigits(visits.length, lang)})</div>
                  </div>
                </div>

                {/* High-Risk & Today Follow-ups */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.4rem' }}>
                  <div className="seva-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{t.highRiskPatientsTitle}</div>
                      <button data-interactive="true" onClick={() => setActiveRail('patients')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.7rem', cursor: 'pointer' }}>{t.viewAll}</button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                      {(highRiskPatients.length ? highRiskPatients : patients).slice(0, 4).map((p) => (
                        <div key={p.id} data-interactive="true" onClick={() => setSelectedPatient(p)} style={{ padding: '1rem 1.2rem', borderRadius: '1.5rem', background: 'rgba(255,255,255,.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                          <div>
                            <div style={{ fontSize: '1.95rem', fontWeight: 600 }}>{formatPersonName(p.name, lang)}</div>
                            <div style={{ fontSize: '1.7rem', color: 'rgba(255,255,255,.6)' }}>{formatVillageName(p.village, lang)} · {p.category === 'pregnant' ? `${formatDigits(p.weeks_pregnant || '-', lang)} ${t.weeksWord}` : t.childLabel}</div>
                          </div>
                          <span className={`risk-pill risk-${p.risk_level || 'low'}`}>{p.risk_level === 'high' ? t.highRiskLabel : t.normalShort}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="seva-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{t.todayAndOverdueTitle}</div>
                      <button data-interactive="true" onClick={() => setActiveRail('followups')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.7rem', cursor: 'pointer' }}>{t.viewAll}</button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                      {overdueFollowups.length === 0 && todayDueFollowups.length === 0 ? (
                        <div style={{ fontSize: '1.9rem', color: '#8ef0d6', padding: '2rem 0', textAlign: 'center' }}>{t.allFollowupsDone}</div>
                      ) : (
                        [...overdueFollowups.slice(0, 2), ...todayDueFollowups.slice(0, 2)].map((f) => {
                          const isOv = f.due_date < today
                          return (
                            <div key={f.id} style={{ padding: '1rem 1.2rem', borderRadius: '1.5rem', background: 'rgba(255,255,255,.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div>
                                <div style={{ fontSize: '1.95rem', fontWeight: 600 }}>{formatPersonName(f.patient_name, lang)}</div>
                                <div style={{ fontSize: '1.7rem', color: 'rgba(255,255,255,.6)' }}>{translateClinicalText(f.notes || t.regularVisit, lang)}</div>
                              </div>
                              <span className={`risk-pill ${isOv ? 'risk-high' : 'risk-medium'}`}>
                                {isOv ? t.statLate : t.statToday} · {formatDateByLang(f.due_date, lang, { day: 'numeric', month: 'short' })}
                              </span>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* Recent Visits with Voice Transcript */}
                <div className="seva-card">
                  <div style={{ fontSize: '2.1rem', fontWeight: 600, marginBottom: '1rem' }}>{t.recentVisitsTitle}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    {visits.slice(0, 5).map((v) => (
                      <div key={v.id} data-interactive="true" onClick={() => { const found = patients.find((pt) => pt.id === v.patient_id); if (found) setSelectedPatient(found) }} style={{ padding: '0.9rem 1.2rem', borderRadius: '1.4rem', background: 'rgba(255,255,255,.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', cursor: 'pointer' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '1.95rem', fontWeight: 600 }}>{formatPersonName(v.patient_name, lang)} <span style={{ fontSize: '1.7rem', opacity: 0.65 }}>· {formatVillageName(v.village, lang)}</span></div>
                          {v.voice_transcript && <div style={{ fontSize: '1.7rem', color: '#8ef0d6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>🎙️ {translateClinicalText(v.voice_transcript, lang)}</div>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexShrink: 0 }}>
                          <span className={`risk-pill risk-${v.risk_level || 'low'}`}>{v.risk_level === 'high' ? t.highShort : v.risk_level === 'medium' ? t.mediumShort : t.normalShort}</span>
                          <span style={{ fontSize: '1.7rem', opacity: 0.65 }}>{formatDateByLang(v.visit_date, lang, { day: 'numeric', month: 'short' })}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Supervisor Block Analytics (Worker & Village Stats + Risk Bar) */}
                {reportsData && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.4rem' }}>
                    <div className="seva-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                        <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{t.ashaPerfTitle} ({formatDigits(supSummary.totalWorkers, lang)} {t.activeWord})</div>
                        <button data-interactive="true" onClick={() => setActiveRail('patients')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.7rem', cursor: 'pointer' }}>{t.viewAll}</button>
                      </div>
                      {(reportsData.workerStats || []).slice(0, 4).map((w, i) => (
                        <div key={i} style={{ marginBottom: '0.9rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.8rem', marginBottom: '0.3rem' }}>
                            <span>{formatPersonName(w.name, lang)} ({formatVillageName(w.village, lang)})</span>
                            <span style={{ opacity: 0.8 }}>{formatDigits(w.patient_count, lang)} {t.patientsWord} · {formatDigits(w.visit_count, lang)} {t.visitsWord}</span>
                          </div>
                          <div style={{ height: '0.45rem', borderRadius: '999px', background: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min((w.visit_count / Math.max(w.patient_count, 1)) * 100, 100)}%`, height: '100%', background: 'var(--grad)' }} />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="seva-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                        <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{t.villageRiskTitle}</div>
                        <button data-interactive="true" onClick={() => showToast(t.reportUpdatedToast)} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.7rem', cursor: 'pointer' }}>{t.updatedBtn}</button>
                      </div>
                      {(reportsData.villageStats || []).slice(0, 4).map((v, i) => (
                        <div key={i} style={{ marginBottom: '0.8rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.8rem', marginBottom: '0.3rem' }}>
                            <span>{formatVillageName(v.village, lang)}</span>
                            <span>{formatDigits(v.total, lang)} {t.patientsWord} {v.high_risk > 0 ? `(${formatDigits(v.high_risk, lang)} ${t.highShort})` : ''}</span>
                          </div>
                          <div style={{ height: '0.45rem', borderRadius: '999px', background: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
                            <div style={{ width: `${(v.total / Math.max(supSummary.totalPatients, 1)) * 100}%`, height: '100%', background: 'var(--grad)' }} />
                          </div>
                        </div>
                      ))}
                      <div style={{ marginTop: '1rem', height: '0.7rem', borderRadius: '999px', overflow: 'hidden', display: 'flex', gap: '2px' }}>
                        <div style={{ width: `${(supSummary.highRisk / Math.max(supSummary.totalPatients, 1)) * 100}%`, background: '#ef4444' }} />
                        <div style={{ width: `${(supSummary.mediumRisk / Math.max(supSummary.totalPatients, 1)) * 100}%`, background: '#f59e0b' }} />
                        <div style={{ flex: 1, background: '#7ee8d0' }} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Patients Rail View */}
            {activeRail === 'patients' && (
              <div className="seva-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '2.7rem', fontWeight: 700 }}>{t.allRegisteredPatients} ({formatDigits(patients.length, lang)})</div>
                  <button
                    data-interactive="true"
                    onClick={() => {
                      setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                      setVisitTranscript('')
                      setVisitNotes('')
                      setVisitModalOpen(true)
                    }}
                    style={{ padding: '0.8rem 1.6rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontSize: '1.8rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {t.newVisitFullBtn}
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.2rem' }}>
                  {patients.map((p) => (
                    <div
                      key={p.id}
                      data-interactive="true"
                      onClick={() => setSelectedPatient(p)}
                      className="seva-card"
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                        <div style={{ width: '4.2rem', height: '4.2rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '2.1rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {formatInitial(p.name, lang)}
                        </div>
                        <div>
                          <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{formatPersonName(p.name, lang)}</div>
                          <div style={{ fontSize: '1.75rem', color: 'rgba(255,255,255,.65)' }}>{formatVillageName(p.village, lang)} · {translateClinicalText(p.condition || p.notes || t.regularCheckup, lang)}</div>
                          {p.allocated_doctor_name && (
                            <div style={{ fontSize: '1.5rem', color: '#8ef0d6', marginTop: '0.2rem' }}>
                              👨‍⚕️ {formatDoctorName(p.allocated_doctor_name, lang)} · {formatDoctorSpecialty(p.allocated_doctor_specialty, lang)}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className={`risk-pill risk-${p.risk_level || 'low'}`}>
                        {p.risk_level === 'high' ? t.highRiskLabel : p.risk_level === 'medium' ? t.mediumShort : t.normalShort}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Follow-ups Rail View */}
            {activeRail === 'followups' && (() => {
              const at = ADMIN_I18N[lang] || ADMIN_I18N.mr
              return (
              <div className="seva-panel">
                {rejectedReports.length > 0 && (
                  <div className="seva-card" style={{ background: 'rgba(239,68,68,.14)', border: '1px solid rgba(248,113,113,.45)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ fontSize: '2.1rem', fontWeight: 700, color: '#fca5a5' }}>
                      ⚠ {at.rejectedSectionTitle} ({formatDigits(rejectedReports.length, lang)})
                    </div>
                    {rejectedReports.map((rr) => (
                      <div key={rr.id} style={{ padding: '1.2rem 1.4rem', borderRadius: '1.4rem', background: 'rgba(20,24,24,.45)', border: '1px solid rgba(255,255,255,.15)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: '24rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          <div style={{ fontSize: '1.95rem', fontWeight: 700 }}>
                            {formatPersonName(rr.patient_name, lang)}{' '}
                            <span style={{ padding: '0.2rem 0.7rem', borderRadius: '999px', background: 'rgba(239,68,68,.25)', color: '#fca5a5', fontSize: '1.35rem', fontWeight: 700 }}>
                              {at.rejectedBadge}
                            </span>
                          </div>
                          {rr.admin_comment && (
                            <div style={{ fontSize: '1.65rem', color: '#fde68a', fontWeight: 600 }}>
                              💬 {at.adminFeedbackLabel} {rr.admin_comment}
                            </div>
                          )}
                          <div style={{ fontSize: '1.55rem', opacity: 0.8 }}>
                            {rr.diagnosis ? `${at.diagnosisLabel}: ${rr.diagnosis}` : ''}
                            {rr.prescription_dosage ? ` · ${rr.prescription_dosage}` : ''}
                          </div>
                        </div>
                        <button
                          data-interactive="true"
                          onClick={() => {
                            setExamFollowup(rr)
                            setExamDoctorId(rr.examined_by_doctor_id ? String(rr.examined_by_doctor_id) : (rr.allocated_doctor_id ? String(rr.allocated_doctor_id) : (doctors[0]?.id ? String(doctors[0].id) : '')))
                            setExamDiagnosis(rr.diagnosis || '')
                            setExamPrescription(rr.prescription_dosage || '')
                            setExamBp(rr.examined_bp || '')
                            setExamHr(rr.examined_heart_rate || '')
                            setExamTemp(rr.examined_temp || '')
                            setExamSpo2(rr.examined_spo2 || '')
                            setExamReport(rr.doctor_report || '')
                          }}
                          style={{ padding: '0.7rem 1.4rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.6rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          {at.editResubmitBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '2.7rem', fontWeight: 700 }}>{t.pendingFollowupsTitle} ({formatDigits(followups.length, lang)})</div>
                  <button
                    data-interactive="true"
                    onClick={() => worker?.id && refreshSevaData(worker.id)}
                    style={{ padding: '0.8rem 1.6rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.1)', color: '#fff', fontSize: '1.8rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    {t.refreshBtn}
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {followups.length === 0 ? (
                    <div className="seva-card" style={{ textAlign: 'center', padding: '4rem', fontSize: '2.05rem', color: 'rgba(255,255,255,.7)' }}>
                      {t.noPendingFollowups}
                    </div>
                  ) : (
                    followups.map((f) => {
                      const isOverdue = f.due_date < today
                      return (
                        <div key={f.id} className="seva-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                          <div>
                            <div style={{ fontSize: '2.1rem', fontWeight: 600 }}>{formatPersonName(f.patient_name || t.patientFallback, lang)}</div>
                            <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.65)' }}>{translateClinicalText(f.notes || t.regularFollowupVisit, lang)}</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                            <span className={`risk-pill ${isOverdue ? 'risk-high' : 'risk-low'}`}>
                              {isOverdue ? t.latePrefix : t.datePrefix}{formatDateByLang(f.due_date, lang, { day: 'numeric', month: 'short' })}
                            </span>
                            <button
                              data-interactive="true"
                              onClick={() => {
                                setExamFollowup(f)
                                setExamDoctorId(
                                  f.allocated_doctor_id
                                    ? String(f.allocated_doctor_id)
                                    : (doctors[0]?.id ? String(doctors[0].id) : '')
                                )
                                setExamDiagnosis('')
                                setExamPrescription('')
                                setExamBp('')
                                setExamHr('')
                                setExamTemp('')
                                setExamSpo2('')
                                setExamReport('')
                              }}
                              style={{ padding: '0.5rem 1.2rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.7rem', cursor: 'pointer' }}
                            >
                              {t.markDoneBtn}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
              )
            })()}

            {/* Doctors & Allocated Patient Records Rail View */}
            {activeRail === 'doctors' && (() => {
              const isDoctorUser = worker?.role === 'doctor' && worker?.doctor_id != null
              const visibleDoctors = isDoctorUser
                ? doctors.filter((d) => String(d.id) === String(worker.doctor_id))
                : doctors
              const activeDoc = isDoctorUser
                ? (visibleDoctors[0] || null)
                : (visibleDoctors.find((d) => String(d.id) === String(selectedDoctorId)) || visibleDoctors[0] || null)
              const allForDoc = doctorPatients.length > 0
                ? doctorPatients
                : (activeDoc ? patients.filter((p) => String(p.allocated_doctor_id) === String(activeDoc.id)) : [])
              const qLower = doctorSearch.trim().toLowerCase()
              const filteredDocPatients = allForDoc.filter((p) => {
                if (doctorRiskFilter !== 'all' && (p.risk_level || 'low') !== doctorRiskFilter) return false
                if (!qLower) return true
                const pVisits = doctorVisits.filter((v) => String(v.patient_id) === String(p.id))
                const haystack = [
                  p.name,
                  formatPersonName(p.name, lang),
                  p.village,
                  formatVillageName(p.village, lang),
                  p.notes,
                  ...pVisits.map((v) => `${v.voice_transcript || ''} ${v.notes || ''} ${v.flags || ''}`),
                ].join(' ').toLowerCase()
                return haystack.includes(qLower)
              })
              return (
                <div className="seva-panel">
                  <div>
                    <div style={{ fontSize: '2.7rem', fontWeight: 700 }}>{t.doctorsHeader}</div>
                    <div style={{ fontSize: '1.7rem', color: 'rgba(255,255,255,.72)' }}>{t.doctorsSubtitle}</div>
                  </div>

                  {/* Doctor Selector Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(32rem, 1fr))', gap: '1.2rem' }}>
                    {visibleDoctors.map((doc) => {
                      const isSel = activeDoc && String(doc.id) === String(activeDoc.id)
                      const count = doc.patient_count ?? patients.filter((p) => String(p.allocated_doctor_id) === String(doc.id)).length
                      return (
                        <div
                          key={doc.id}
                          data-interactive={!isDoctorUser ? 'true' : undefined}
                          onClick={() => { if (!isDoctorUser) setSelectedDoctorId(doc.id) }}
                          className="seva-card"
                          style={{
                            cursor: isDoctorUser ? 'default' : 'pointer',
                            background: isSel ? 'var(--grad)' : 'rgba(255,255,255,.08)',
                            color: isSel ? '#133834' : '#fff',
                            borderColor: isSel ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.16)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.6rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem' }}>
                            <div style={{ fontSize: '1.9rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatDoctorName(doc.name, lang)}</div>
                            <span style={{ padding: '0.3rem 0.9rem', borderRadius: '999px', fontSize: '1.4rem', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, background: isSel ? 'rgba(19,56,52,.15)' : 'rgba(126,232,208,.2)', color: isSel ? '#133834' : '#8ef0d6' }}>
                              {formatDigits(count, lang)} {t.patientsWord}
                            </span>
                          </div>
                          <div style={{ fontSize: '1.55rem', fontWeight: 600, opacity: isSel ? 0.9 : 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatDoctorSpecialty(doc.specialty, lang)}</div>
                          <div style={{ fontSize: '1.45rem', opacity: isSel ? 0.8 : 0.65, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatHospitalName(doc.hospital, lang)} · {formatDigits(doc.phone, lang)}</div>
                        </div>
                      )
                    })}
                  </div>

                  {/* All Allocated Patients & Their Problems for Selected Doctor */}
                  {activeDoc && (
                    <div className="seva-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                        <div style={{ fontSize: '2rem', fontWeight: 700 }}>
                          {t.allocatedPatientsTitle} {formatDoctorName(activeDoc.name, lang)} ({formatDigits(filteredDocPatients.length, lang)})
                        </div>
                        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            value={doctorSearch}
                            onChange={(e) => setDoctorSearch(e.target.value)}
                            placeholder={t.searchDoctorPatientsPlaceholder}
                            style={{
                              padding: '0.55rem 1.2rem',
                              borderRadius: '999px',
                              border: '1px solid rgba(255,255,255,.22)',
                              background: 'rgba(255,255,255,.1)',
                              color: '#fff',
                              fontSize: '1.5rem',
                              outline: 'none',
                              minWidth: '24rem',
                            }}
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
                              data-interactive="true"
                              onClick={() => setDoctorRiskFilter(rf.id)}
                              style={{
                                padding: '0.45rem 1rem',
                                borderRadius: '999px',
                                border: '1px solid rgba(255,255,255,.2)',
                                background: doctorRiskFilter === rf.id ? '#fff' : 'rgba(255,255,255,.08)',
                                color: doctorRiskFilter === rf.id ? '#133834' : '#fff',
                                fontSize: '1.45rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {rf.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredDocPatients.length === 0 ? (
                        <div style={{ fontSize: '1.75rem', opacity: 0.7, padding: '1.6rem 0' }}>{t.noAllocatedPatients}</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          {filteredDocPatients.map((p) => {
                            const pVisits = doctorVisits
                              .filter((v) => String(v.patient_id) === String(p.id))
                              .sort((a, b) => String(b.visit_date || '').localeCompare(String(a.visit_date || '')))
                            return (
                              <div
                                key={p.id}
                                data-interactive="true"
                                onClick={() => setSelectedPatient(p)}
                                style={{
                                  padding: '1.3rem 1.5rem',
                                  borderRadius: '1.6rem',
                                  background: 'rgba(255,255,255,.06)',
                                  border: '1px solid rgba(255,255,255,.14)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.7rem',
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
                                  <div style={{ fontSize: '1.95rem', fontWeight: 700 }}>
                                    {formatPersonName(p.name, lang)}{' '}
                                    <span style={{ fontSize: '1.55rem', fontWeight: 400, opacity: 0.75 }}>
                                      · {formatVillageName(p.village, lang)} · {t.ageLabel} {formatDigits(p.age || '-', lang)} · {p.category === 'pregnant' ? t.pregnantLabel : t.childLabel}
                                    </span>
                                  </div>
                                  <span className={`risk-pill risk-${p.risk_level || 'low'}`}>
                                    {p.risk_level === 'high' ? t.highRiskLabel : p.risk_level === 'medium' ? t.mediumShort : t.normalShort}
                                  </span>
                                </div>

                                <div style={{ fontSize: '1.55rem', fontWeight: 600, color: '#e3fbb0' }}>
                                  {t.allProblemsLabel}
                                </div>

                                {p.notes && (
                                  <div style={{ padding: '0.6rem 1rem', borderRadius: '1rem', background: 'rgba(255,255,255,.05)', fontSize: '1.55rem', color: 'rgba(255,255,255,.88)' }}>
                                    📋 {translateClinicalText(p.notes, lang)}
                                  </div>
                                )}

                                {pVisits.length > 0 && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    {pVisits.map((v) => (
                                      <div key={v.id} style={{ padding: '0.7rem 1rem', borderRadius: '1rem', background: 'rgba(126,232,208,.08)', border: '1px solid rgba(126,232,208,.18)', fontSize: '1.55rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
                                        <div style={{ flex: 1, minWidth: '20rem' }}>
                                          <span style={{ color: '#8ef0d6', fontWeight: 600 }}>
                                            {formatDateByLang(v.visit_date, lang, { day: 'numeric', month: 'short' })}:
                                          </span>{' '}
                                          {translateClinicalText(v.voice_transcript || v.notes || t.regularCheckup, lang)}
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '1.4rem', opacity: 0.85 }}>
                                          {v.bp_systolic && <span>BP: {formatDigits(v.bp_systolic, lang)}/{formatDigits(v.bp_diastolic || '-', lang)}</span>}
                                          {v.weight && <span>· {formatDigits(v.weight, lang)} {lang === 'en' ? 'kg' : lang === 'hi' ? 'किग्रा' : 'किलो'}</span>}
                                          {v.flags && <span style={{ padding: '0.15rem 0.6rem', borderRadius: '999px', background: 'rgba(251,146,60,.2)', color: '#fdba74', fontWeight: 600 }}>{formatFlags(v.flags, lang)}</span>}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Seva AI + Voice Mic Rail View */}
            {activeRail === 'ai' && (
              <div className="seva-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ fontSize: '2.7rem', fontWeight: 700 }}>{t.aiHeader}</div>
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    {t.aiChips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        data-interactive="true"
                        onClick={() => sendBotQuery(chip)}
                        style={{
                          padding: '0.5rem 1.1rem',
                          borderRadius: '999px',
                          border: '1px solid rgba(255,255,255,.22)',
                          background: 'rgba(255,255,255,.1)',
                          color: '#e3fbb0',
                          fontSize: '1.7rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="seva-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
                  {botMessages.map((m, idx) => (
                    <div
                      key={idx}
                      style={{
                        alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '78%',
                        padding: '1.1rem 1.5rem',
                        borderRadius: '1.8rem',
                        background: m.role === 'user' ? 'var(--grad)' : 'rgba(255,255,255,.12)',
                        color: m.role === 'user' ? '#133834' : '#fff',
                        fontSize: '1.9rem',
                        lineHeight: 1.55,
                        whiteSpace: 'pre-line',
                        fontWeight: m.role === 'user' ? 600 : 400,
                      }}
                    >
                      {m.text}
                    </div>
                  ))}
                  {botLoading && <div style={{ fontSize: '1.85rem', color: '#8ef0d6' }}>{t.aiThinking}</div>}
                </div>
                <form onSubmit={handleSendBot} style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={toggleVoiceMic}
                    className={`mic-pill-btn ${isListening ? 'listening' : ''}`}
                    style={{ width: '4.6rem', height: '4.6rem', flexShrink: 0 }}
                    title={t.aiMicTitle}
                    aria-label="Speak with Microphone"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="22" />
                    </svg>
                  </button>
                  <input
                    value={botInput}
                    onChange={(e) => setBotInput(e.target.value)}
                    placeholder={isListening ? t.aiPlaceholderListening : t.aiPlaceholderIdle}
                    style={{
                      flex: 1,
                      padding: '1.2rem 1.8rem',
                      borderRadius: '999px',
                      border: '1px solid rgba(255,255,255,.22)',
                      background: 'rgba(255,255,255,.1)',
                      color: '#fff',
                      fontSize: '1.95rem',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    data-interactive="true"
                    style={{ padding: '1.2rem 2.4rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.95rem', cursor: 'pointer' }}
                  >
                    {t.sendBtn}
                  </button>
                </form>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Quick Actions Modal (+ button) */}
      {quickModalOpen && (
        <div
          onClick={() => setQuickModalOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(10,12,10,.45)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <div
            className="glass"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '40rem', borderRadius: '3.2rem', padding: '2.4rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}
          >
            <div style={{ fontSize: '2.5rem', fontWeight: 700 }}>{t.quickActionsTitle}</div>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setVisitPatientId(patients[0]?.id ? String(patients[0].id) : ''); setVisitTranscript(''); setVisitNotes(''); setVisitModalOpen(true) }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '2rem', cursor: 'pointer', textAlign: 'left' }}>
              {t.quickNewVisit}
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('home') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '2rem', cursor: 'pointer', textAlign: 'left' }}>
              {t.quickFullDash}
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('patients') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '2rem', cursor: 'pointer', textAlign: 'left' }}>
              {t.quickAllPatients}
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('followups') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '2rem', cursor: 'pointer', textAlign: 'left' }}>
              {t.quickFollowups}
            </button>
          </div>
        </div>
      )}

      {/* In-Place New Visit + Voice CDSS Modal */}
      {visitModalOpen && (
        <div
          onClick={() => setVisitModalOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(10,16,14,.55)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.6rem' }}
        >
          <div
            className="glass"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '50rem', maxWidth: '100%', borderRadius: '3.2rem', padding: '2.4rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '2.5rem', fontWeight: 700 }}>{worker?.role === 'anganwadi' ? t.angVisitTitle : worker?.role === 'asha' ? t.ashaVisitTitle : t.visitModalTitle}</div>
              <button data-interactive="true" onClick={() => setVisitModalOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '2.3rem', cursor: 'pointer' }}>✕</button>
            </div>

            <label style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.75)' }}>{worker?.role === 'anganwadi' ? t.angSelectPatientLabel : worker?.role === 'asha' ? t.ashaSelectPatientLabel : t.selectPatientLabel}</label>
            <select
              value={visitPatientId || (patients.length === 0 ? '__new__' : '')}
              onChange={(e) => {
                const val = e.target.value
                setVisitPatientId(val)
                if (val === '__new__') {
                  setVisitPatientPhone('')
                  setVisitFollowupDate(new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0])
                } else {
                  const sel = patients.find((p) => String(p.id) === String(val))
                  setVisitPatientPhone(sel?.phone || '')
                  setVisitFollowupDate(sel?.next_followup ? String(sel.next_followup).split('T')[0] : new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0])
                }
              }}
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(20,30,28,.85)', color: '#fff', fontSize: '1.95rem' }}
            >
              <option value="__new__">{worker?.role === 'anganwadi' ? t.angNewPatientOption : worker?.role === 'asha' ? t.ashaNewPatientOption : t.newPatientOption}</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {formatPersonName(p.name, lang)} ({formatVillageName(p.village, lang)})
                </option>
              ))}
            </select>

            {(visitPatientId === '__new__' || (!visitPatientId && patients.length === 0)) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', padding: '1rem 1.2rem', borderRadius: '1.4rem', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.16)' }}>
                <input
                  value={newPatientName}
                  onChange={(e) => setNewPatientName(e.target.value)}
                  placeholder={worker?.role === 'anganwadi' ? t.angNewPatientNamePlaceholder : worker?.role === 'asha' ? t.ashaNewPatientNamePlaceholder : t.newPatientNamePlaceholder}
                  style={{ padding: '0.9rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.85rem', outline: 'none' }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: worker?.role === 'anganwadi' ? '1fr 0.6fr' : '1fr 0.45fr 0.65fr', gap: '0.8rem' }}>
                  <input
                    value={newPatientVillage}
                    onChange={(e) => setNewPatientVillage(e.target.value)}
                    placeholder={t.newPatientVillagePlaceholder}
                    style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.75rem', outline: 'none' }}
                  />
                  <input
                    type="number"
                    min="0"
                    max={worker?.role === 'anganwadi' ? '18' : '120'}
                    value={newPatientAge}
                    onChange={(e) => setNewPatientAge(e.target.value)}
                    placeholder={worker?.role === 'anganwadi' ? t.angAgePlaceholder : t.newPatientAgePlaceholder}
                    style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.75rem', outline: 'none' }}
                  />
                  {worker?.role !== 'anganwadi' && (
                    <input
                      type="number"
                      min="1"
                      max="42"
                      value={newPatientWeeks}
                      onChange={(e) => setNewPatientWeeks(e.target.value)}
                      placeholder={t.ashaWeeksPlaceholder}
                      style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.75rem', outline: 'none' }}
                    />
                  )}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.75fr', gap: '0.8rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <label style={{ fontSize: '1.55rem', color: 'rgba(255,255,255,.72)' }}>{t.patientPhoneLabel}</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={visitPatientPhone || (visitPatientId !== '__new__' ? (patients.find((p) => String(p.id) === String(visitPatientId))?.phone || '') : '')}
                  onChange={(e) => setVisitPatientPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder={t.patientPhonePlaceholder}
                  style={{ padding: '0.9rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.8rem', outline: 'none' }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <label style={{ fontSize: '1.55rem', color: 'rgba(255,255,255,.72)' }}>{t.followupDateLabel}</label>
                <input
                  type="date"
                  value={visitFollowupDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]}
                  onChange={(e) => setVisitFollowupDate(e.target.value)}
                  style={{ padding: '0.9rem 1.1rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(20,30,28,.85)', color: '#fff', fontSize: '1.7rem', outline: 'none' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem' }}>
              <label style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.75)' }}>{worker?.role === 'anganwadi' ? t.angSymptomsLabel : worker?.role === 'asha' ? t.ashaSymptomsLabel : t.symptomsVoiceLabel}</label>
              <button
                type="button"
                data-interactive="true"
                onClick={() => {
                  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
                  if (!SR) { showToast(t.useChromeEdge); return }
                  const rec = new SR()
                  rec.lang = speechLang
                  setVisitListening(true)
                  rec.onresult = (ev) => {
                    const txt = ev.results?.[0]?.[0]?.transcript || ''
                    setVisitTranscript((prev) => (prev ? `${prev} ${txt}` : txt))
                    setVisitListening(false)
                  }
                  rec.onerror = () => setVisitListening(false)
                  rec.onend = () => setVisitListening(false)
                  rec.start()
                }}
                className={`mic-pill-btn ${visitListening ? 'listening' : ''}`}
                style={{ width: 'auto', padding: '0 1.2rem', borderRadius: '999px', gap: '0.5rem', fontSize: '1.75rem' }}
              >
                🎙️ {visitListening ? t.listeningBtn : t.speakBtn}
              </button>
            </div>

            <textarea
              rows={3}
              value={visitTranscript}
              onChange={(e) => setVisitTranscript(e.target.value)}
              placeholder={worker?.role === 'anganwadi' ? t.angVisitPlaceholder : worker?.role === 'asha' ? t.ashaVisitPlaceholder : t.visitPlaceholder}
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.9rem', resize: 'none', outline: 'none' }}
            />

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {(worker?.role === 'anganwadi' ? t.angVisitPresets : worker?.role === 'asha' ? t.ashaVisitPresets : t.visitPresets).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-interactive="true"
                  onClick={() => setVisitTranscript(preset)}
                  style={{ padding: '0.45rem 1rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.08)', color: '#e3fbb0', fontSize: '1.65rem', cursor: 'pointer' }}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder={t.extraNotesPlaceholder}
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.9rem', outline: 'none' }}
            />

            <button
              data-interactive="true"
              disabled={visitSaving || ((visitPatientId === '__new__' || (!visitPatientId && patients.length === 0)) ? (!newPatientName.trim() || visitPatientPhone.replace(/\D/g, '').length !== 10) : !visitPatientId)}
              onClick={async () => {
                setVisitSaving(true)
                try {
                  const selectedExisting = patients.find((p) => String(p.id) === String(visitPatientId))
                  const effectivePhone = (visitPatientPhone || selectedExisting?.phone || '').replace(/\D/g, '').slice(-10)
                  const effectiveFollowup = visitFollowupDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]
                  let targetPatientId = visitPatientId
                  if (visitPatientId === '__new__' || (!visitPatientId && patients.length === 0)) {
                    const pRes = await fetch('/api/patients', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        name: newPatientName.trim(),
                        phone: effectivePhone || null,
                        village: newPatientVillage.trim() || worker?.village || 'आंबेगाव',
                        age: newPatientAge ? Number(newPatientAge) : null,
                        weeks_pregnant: worker?.role !== 'anganwadi' && newPatientWeeks ? Number(newPatientWeeks) : null,
                        category: worker?.role === 'anganwadi' ? 'child' : 'pregnant',
                        risk_level: 'low',
                        next_followup: effectiveFollowup,
                        notes: visitNotes || visitTranscript || '',
                      }),
                    })
                    if (!pRes.ok) {
                      const err = await pRes.json().catch(() => ({}))
                      showToast(err.error || t.visitSaveErrToast)
                      return
                    }
                    const createdPatient = await pRes.json()
                    targetPatientId = createdPatient.id
                  }
                  const res = await fetch('/api/visits', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      patient_id: Number(targetPatientId),
                      patient_phone: effectivePhone || undefined,
                      next_followup: effectiveFollowup,
                      voice_transcript: visitTranscript,
                      notes: visitNotes || visitTranscript,
                    }),
                  })
                  if (res.ok) {
                    const savedData = await res.json()
                    setVisitModalOpen(false)
                    setNewPatientName('')
                    setNewPatientVillage('')
                    setNewPatientAge('')
                    setNewPatientWeeks('')
                    setVisitPatientPhone('')
                    setVisitFollowupDate('')
                    if (worker?.id) await refreshSevaData(worker.id)
                    if (savedData?.allocatedDoctor?.name) {
                      const smsNote = savedData?.smsNotification?.phone ? ` ${t.smsSentSuffix} +91 ${savedData.smsNotification.phone}` : ''
                      showToast(`${t.allocatedToastPrefix} ${formatDoctorName(savedData.allocatedDoctor.name, lang)} (${formatDoctorSpecialty(savedData.allocatedDoctor.specialty, lang)})${smsNote}`)
                    } else {
                      showToast(t.visitSavedToast)
                    }
                  } else {
                    const err = await res.json()
                    showToast(err.error || t.visitSaveErrToast)
                  }
                } catch {
                  showToast(t.networkErrToast)
                } finally {
                  setVisitSaving(false)
                }
              }}
              style={{ padding: '1.2rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '2rem', cursor: 'pointer' }}
            >
              {visitSaving ? t.savingBtn : t.saveVisitBtn}
            </button>
          </div>
        </div>
      )}

      {/* Doctor Examination Report Modal (Required to complete a Follow-up) */}
      {examFollowup && (() => {
        const at = ADMIN_I18N[lang] || ADMIN_I18N.mr
        return (
          <div
            onClick={() => setExamFollowup(null)}
            style={{ position: 'fixed', inset: 0, zIndex: 58, background: 'rgba(10,16,14,.6)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.6rem' }}
          >
            <div
              className="glass"
              onClick={(e) => e.stopPropagation()}
              style={{ width: '58rem', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', borderRadius: '3.2rem', padding: '2.4rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <div style={{ fontSize: '2.2rem', fontWeight: 700 }}>{t.examReportModalTitle}</div>
                <button data-interactive="true" onClick={() => setExamFollowup(null)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '2.3rem', cursor: 'pointer' }}>✕</button>
              </div>

              <div style={{ padding: '0.8rem 1.2rem', borderRadius: '1.4rem', background: 'rgba(255,255,255,.07)', fontSize: '1.7rem' }}>
                <strong>{formatPersonName(examFollowup.patient_name || t.patientFallback, lang)}</strong> · {translateClinicalText(examFollowup.notes || t.regularFollowupVisit, lang)}
              </div>

              {examFollowup.admin_comment && (
                <div style={{ padding: '0.85rem 1.2rem', borderRadius: '1.4rem', background: 'rgba(239,68,68,.18)', border: '1px solid rgba(248,113,113,.45)', fontSize: '1.65rem', color: '#fde68a', fontWeight: 600 }}>
                  💬 {at.adminFeedbackLabel} {examFollowup.admin_comment}
                </div>
              )}

              <label style={{ fontSize: '1.65rem', color: 'rgba(255,255,255,.78)' }}>{t.examiningDoctorLabel}</label>
              <select
                value={examDoctorId}
                onChange={(e) => setExamDoctorId(e.target.value)}
                style={{ padding: '0.9rem 1.3rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(20,30,28,.85)', color: '#fff', fontSize: '1.75rem' }}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {formatDoctorName(d.name, lang)} ({formatDoctorSpecialty(d.specialty, lang)})
                  </option>
                ))}
              </select>

              <label style={{ fontSize: '1.65rem', color: 'rgba(255,255,255,.78)' }}>{at.diagnosisLabel} *</label>
              <input
                value={examDiagnosis}
                onChange={(e) => setExamDiagnosis(e.target.value)}
                placeholder="e.g. Gestational Hypertension / Moderate Anemia"
                required
                style={{ padding: '0.9rem 1.3rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.7rem', outline: 'none' }}
              />

              <label style={{ fontSize: '1.65rem', color: 'rgba(255,255,255,.78)' }}>{at.prescriptionLabel} *</label>
              <input
                value={examPrescription}
                onChange={(e) => setExamPrescription(e.target.value)}
                placeholder="e.g. Tab. IFA 100mg OD, Tab. Paracetamol 500mg SOS, Syp. Zinc 5ml"
                required
                style={{ padding: '0.9rem 1.3rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.7rem', outline: 'none' }}
              />

              <label style={{ fontSize: '1.65rem', color: 'rgba(255,255,255,.78)' }}>
                {at.bpLabel} · {at.heartRateLabel} · {at.tempLabel} · {at.spo2Label} *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <input
                  value={examBp}
                  onChange={(e) => setExamBp(e.target.value)}
                  placeholder={`${at.bpLabel} * (120/80)`}
                  required
                  style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.6rem', outline: 'none' }}
                />
                <input
                  value={examHr}
                  onChange={(e) => setExamHr(e.target.value)}
                  placeholder={`${at.heartRateLabel} * (78 bpm)`}
                  required
                  style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.6rem', outline: 'none' }}
                />
                <input
                  value={examTemp}
                  onChange={(e) => setExamTemp(e.target.value)}
                  placeholder={`${at.tempLabel} * (98.4°F)`}
                  required
                  style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.6rem', outline: 'none' }}
                />
                <input
                  value={examSpo2}
                  onChange={(e) => setExamSpo2(e.target.value)}
                  placeholder={`${at.spo2Label} * (98%)`}
                  required
                  style={{ padding: '0.85rem 1.2rem', borderRadius: '1.2rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.6rem', outline: 'none' }}
                />
              </div>

              <label style={{ fontSize: '1.65rem', color: 'rgba(255,255,255,.78)' }}>{t.doctorReportLabel} *</label>
              <textarea
                rows={3}
                value={examReport}
                onChange={(e) => setExamReport(e.target.value)}
                placeholder={t.doctorReportPlaceholder}
                required
                style={{ padding: '0.9rem 1.3rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.7rem', resize: 'none', outline: 'none' }}
              />

              <button
                data-interactive="true"
                disabled={examSaving}
                onClick={async () => {
                  if (
                    !examDiagnosis.trim() ||
                    !examPrescription.trim() ||
                    !examBp.trim() ||
                    !examHr.trim() ||
                    !examTemp.trim() ||
                    !examSpo2.trim() ||
                    examReport.trim().length < 5
                  ) {
                    showToast(t.reportRequiredToast)
                    return
                  }
                  setExamSaving(true)
                  try {
                    const res = await fetch('/api/followups', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        id: examFollowup.id,
                        diagnosis: examDiagnosis.trim(),
                        prescription_dosage: examPrescription.trim(),
                        examined_bp: examBp.trim(),
                        examined_heart_rate: examHr.trim(),
                        examined_temp: examTemp.trim(),
                        examined_spo2: examSpo2.trim(),
                        doctor_report: examReport.trim(),
                        examined_by_doctor_id: examDoctorId ? Number(examDoctorId) : null,
                      }),
                    })
                    if (res.ok) {
                      const wasRejected = examFollowup.report_status === 'rejected'
                      setFollowups((prev) => prev.filter((item) => item.id !== examFollowup.id))
                      setRejectedReports((prev) => prev.filter((item) => item.id !== examFollowup.id))
                      setExamFollowup(null)
                      showToast(wasRejected ? at.resubmittedToast : t.followupDoneToast)
                    } else {
                      const err = await res.json().catch(() => ({}))
                      showToast(err.error || t.updateErrorToast)
                    }
                  } catch {
                    showToast(t.updateErrorToast)
                  } finally {
                    setExamSaving(false)
                  }
                }}
                style={{ padding: '1.1rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.85rem', cursor: 'pointer' }}
              >
                {examSaving ? t.savingBtn : t.submitReportBtn}
              </button>
            </div>
          </div>
        )
      })()}

      {/* In-Place Patient Detail Modal */}
      {selectedPatient && (
        <div
          onClick={() => setSelectedPatient(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(10,16,14,.55)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.6rem' }}
        >
          <div
            className="glass"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '48rem', maxWidth: '100%', borderRadius: '3.2rem', padding: '2.4rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                <div style={{ width: '4.6rem', height: '4.6rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '2.3rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {formatInitial(selectedPatient.name, lang)}
                </div>
                <div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 700 }}>{formatPersonName(selectedPatient.name, lang)}</div>
                  <div style={{ fontSize: '1.8rem', color: 'rgba(255,255,255,.7)' }}>
                    {formatVillageName(selectedPatient.village, lang)} · {t.ageLabel} {formatDigits(selectedPatient.age || '-', lang)} · {selectedPatient.category === 'pregnant' ? t.pregnantLabel : t.childLabel}
                  </div>
                </div>
              </div>
              <span className={`risk-pill risk-${selectedPatient.risk_level || 'low'}`}>
                {selectedPatient.risk_level === 'high' ? t.highRiskLabel : selectedPatient.risk_level === 'medium' ? t.mediumShort : t.normalShort}
              </span>
            </div>

            {selectedPatient.allocated_doctor_name && (
              <div style={{ padding: '0.9rem 1.3rem', borderRadius: '1.4rem', background: 'rgba(126,232,208,.14)', border: '1px solid rgba(126,232,208,.32)', fontSize: '1.65rem', color: '#8ef0d6', fontWeight: 600 }}>
                👨‍⚕️ {t.allocatedDoctorLabel}: {formatDoctorName(selectedPatient.allocated_doctor_name, lang)} ({formatDoctorSpecialty(selectedPatient.allocated_doctor_specialty, lang)}) · {formatHospitalName(selectedPatient.allocated_doctor_hospital, lang)}
              </div>
            )}

            <div className="seva-card" style={{ maxHeight: '18rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontSize: '1.9rem', fontWeight: 600, opacity: 0.85 }}>{t.pastVisitsLabel}</div>
              {visits.filter((v) => v.patient_id === selectedPatient.id).length === 0 ? (
                <div style={{ fontSize: '1.8rem', opacity: 0.65 }}>{t.noPastVisits}</div>
              ) : (
                visits.filter((v) => v.patient_id === selectedPatient.id).slice(0, 4).map((v) => (
                  <div key={v.id} style={{ padding: '0.8rem 1rem', borderRadius: '1.2rem', background: 'rgba(255,255,255,.06)', fontSize: '1.75rem' }}>
                    <div style={{ fontWeight: 600 }}>{formatDateByLang(v.visit_date, lang, { day: 'numeric', month: 'short' })}</div>
                    <div style={{ opacity: 0.8 }}>{translateClinicalText(v.voice_transcript || v.notes || '-', lang)}</div>
                  </div>
                ))
              )}
            </div>

            <div className="seva-card" style={{ maxHeight: '18rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontSize: '1.9rem', fontWeight: 600, color: '#e3fbb0' }}>{t.doctorReportsSectionTitle}</div>
              {selectedPatientReports.filter((r) => r.doctor_report).length === 0 ? (
                <div style={{ fontSize: '1.7rem', opacity: 0.65 }}>{t.noDoctorReports}</div>
              ) : (
                selectedPatientReports.filter((r) => r.doctor_report).map((r) => (
                  <div key={r.id} style={{ padding: '0.9rem 1.1rem', borderRadius: '1.2rem', background: 'rgba(126,232,208,.1)', border: '1px solid rgba(126,232,208,.25)', fontSize: '1.65rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#8ef0d6', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span>👨‍⚕️ {formatDoctorName(r.doctor_name, lang) || t.allocatedDoctorLabel}</span>
                      <span>{formatDateByLang(r.completed_at || r.due_date, lang, { day: 'numeric', month: 'short' })}</span>
                    </div>
                    {r.examined_vitals && <div style={{ fontSize: '1.5rem', opacity: 0.85 }}>{translateClinicalText(r.examined_vitals, lang)}</div>}
                    <div style={{ opacity: 0.95 }}>{translateClinicalText(r.doctor_report, lang)}</div>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', gap: '1rem' }}>
              <button
                data-interactive="true"
                onClick={() => {
                  const pid = String(selectedPatient.id)
                  setSelectedPatient(null)
                  setVisitPatientId(pid)
                  setVisitTranscript('')
                  setVisitNotes('')
                  setVisitModalOpen(true)
                }}
                style={{ flex: 1, padding: '1.1rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.9rem', cursor: 'pointer' }}
              >
                {t.recordPatientVisitBtn}
              </button>
              <button
                data-interactive="true"
                onClick={() => setSelectedPatient(null)}
                style={{ padding: '1.1rem 2rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '1.9rem', cursor: 'pointer' }}
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Popup AI Bot Briefing Before Dashboard (Shown on Every Doctor Login) */}
      {aiPopupOpen && (
        <div
          className="ai-briefing-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 65,
            background: 'rgba(10, 18, 16, 0.74)',
            backdropFilter: 'blur(14px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
          }}
        >
          <div
            style={{
              width: '52rem',
              maxWidth: '100%',
              borderRadius: '3rem',
              padding: '2.6rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.3rem',
              boxShadow: '0 28px 70px rgba(0, 0, 0, 0.55)',
            }}
            className="glass ai-briefing-card"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', fontSize: '2.1rem', fontWeight: 700, color: '#e3fbb0' }}>
                <span style={{ width: '3.4rem', height: '3.4rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem' }}>🤖</span>
                <span>{t.aiPopupTitle}</span>
              </div>
              <button
                data-interactive="true"
                onClick={() => setAiPopupOpen(false)}
                style={{ background: 'none', border: 'none', color: '#fff', fontSize: '2.2rem', cursor: 'pointer' }}
                aria-label="Close AI briefing"
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: '1.7rem', color: 'rgba(255,255,255,.86)', lineHeight: 1.5 }}>
              {t.aiPopupGreeting}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', padding: '1.3rem 1.5rem', borderRadius: '1.8rem', background: 'rgba(255,255,255,.08)', fontSize: '1.7rem' }}>
              {overdueFollowups.length === 0 && todayDueFollowups.length === 0 && rejectedReports.length === 0 ? (
                <div style={{ color: '#8ef0d6', fontWeight: 600 }}>{t.allCaughtUpMsg}</div>
              ) : null}
              <div>• <strong>{formatDigits(overdueFollowups.length, lang)}</strong> {t.overdueFollowupsLabel} · <strong>{formatDigits(todayDueFollowups.length, lang)}</strong> {t.statToday}</div>
              <div>• <strong>{formatDigits(highRiskPatients.length, lang)}</strong> {t.highRiskPatientsTitle}</div>
              {rejectedReports.length > 0 && (
                <div style={{ color: '#fca5a5', fontWeight: 600 }}>
                  • ⚠ <strong>{formatDigits(rejectedReports.length, lang)}</strong> {ADMIN_I18N[lang]?.rejectedSectionTitle || 'Returned by Admin'}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap' }}>
              <button
                data-interactive="true"
                onClick={() => {
                  setAiPopupOpen(false)
                  setActiveRail('ai')
                  sendBotQuery(t.askScheduleQuery)
                }}
                style={{ flex: 1, padding: '0.95rem 1.2rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.26)', background: 'rgba(255,255,255,.12)', color: '#fff', fontWeight: 700, fontSize: '1.6rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {t.aiPopupScheduleBtn}
              </button>
              <button
                data-interactive="true"
                onClick={() => {
                  setAiPopupOpen(false)
                  setActiveRail('ai')
                  sendBotQuery(t.askReportQuery)
                }}
                style={{ flex: 1, padding: '0.95rem 1.2rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.26)', background: 'rgba(255,255,255,.12)', color: '#fff', fontWeight: 700, fontSize: '1.6rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {t.aiPopupReportBtn}
              </button>
              <button
                data-interactive="true"
                onClick={() => {
                  setAiPopupOpen(false)
                  setActiveRail('followups')
                }}
                style={{ flex: 1, padding: '0.95rem 1.2rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.06)', color: '#8ef0d6', fontWeight: 600, fontSize: '1.6rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {t.aiPopupViewFollowupsBtn}
              </button>
            </div>

            <button
              data-interactive="true"
              onClick={() => setAiPopupOpen(false)}
              style={{ width: '100%', padding: '1.15rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.8rem', cursor: 'pointer' }}
            >
              {t.continueToDashBtn}
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      <div className={`haven-toast glass ${toastVisible ? 'show' : ''}`}>
        <span style={{ width: '2.2rem', height: '2.2rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.75rem' }}>
          ✓
        </span>
        <span>{toastMsg}</span>
      </div>

      {/* ?rec cursor */}
      {recMode && (
        <div
          className={`rec-cursor ${cursorPos.hover ? 'hover' : ''} ${cursorPos.down ? 'down' : ''}`}
          style={{ left: cursorPos.x, top: cursorPos.y }}
        />
      )}
    </div>
  )
}
