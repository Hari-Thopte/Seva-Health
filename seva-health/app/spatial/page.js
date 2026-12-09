'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { toMarathiName, toMarathiVillage, toMarathiInitial, toMarathiDigits, formatMarathiDate } from '@/lib/marathi'
import { getLocalPatients, getLocalVisits, isDeviceOnline } from '@/lib/offlineStorage'
import { getOrCreateWorker } from '@/lib/authHelper'

const BG_HOSPITAL = '/images/india-tricolor-bg.jpg'

const ZONES = {
  overview: {
    id: 'overview',
    label: 'आढावा',
    dialTitle: 'सिस्टोलिक रक्तदाब',
    dialUnit: 'मिमी',
    dialTarget: 120,
    dialMin: 80,
    dialMax: 200,
    alertThreshold: 140,
    alertDirection: 'high',
    normalLabel: 'सामान्य रक्तदाब',
    alertLabel: 'उच्च रक्तदाब (≥१४०)',
    scene: 'सकाळची फेरी',
    sceneSub: 'प्रातःफेरी मोहीम',
    sceneTarget: 120,
    syncTitle: 'ऑफलाइन सिंक',
    syncIdle: 'सर्व सिंक झाले',
    syncActive: 'सिंक सुरू आहे',
    alertCardTitle: 'सक्रिय सूचना',
    cameraLabel: 'आंबेगाव उपकेंद्र',
    cameraSub: 'रुग्णालय व क्षेत्रीय आढावा',
    feedUrl: '/images/asha-health-centre.jpg',
  },
  home_visit: {
    id: 'home_visit',
    label: 'गृहभेट',
    dialTitle: 'सिस्टोलिक रक्तदाब',
    dialUnit: 'मिमी',
    dialTarget: 120,
    dialMin: 80,
    dialMax: 200,
    alertThreshold: 140,
    alertDirection: 'high',
    normalLabel: 'सामान्य रक्तदाब',
    alertLabel: 'उच्च रक्तदाब (≥१४०)',
    scene: 'गृहभेट तपासणी',
    sceneSub: 'घरोघरी आरोग्य सेवा',
    sceneTarget: 120,
    syncTitle: 'भेटींची रांग',
    syncIdle: 'केंद्रात सिंक झाले',
    syncActive: 'अपलोड सुरू',
    alertCardTitle: 'उच्च जोखीम रुग्ण',
    cameraLabel: 'प्राथमिक आरोग्य केंद्र · आंबेगाव',
    cameraSub: 'थेट बाह्यरुग्ण व क्षेत्रीय कक्ष',
    feedUrl: '/images/aiamswp-logo.jpg',
  },
  maternal: {
    id: 'maternal',
    label: 'मातृत्व काळजी',
    dialTitle: 'मातेचे वजन',
    dialUnit: 'किलो',
    dialTarget: 52,
    dialMin: 30,
    dialMax: 90,
    alertThreshold: 45,
    alertDirection: 'low',
    normalLabel: 'निरोगी वजन',
    alertLabel: 'कमी वजन (<४५ किलो)',
    scene: 'प्रसूतीपूर्व तपासणी',
    sceneSub: 'गरोदर माता तपासणी',
    sceneTarget: 52,
    syncTitle: 'मातृत्व नोंदी',
    syncIdle: 'अद्ययावत',
    syncActive: 'सिंक सुरू आहे',
    alertCardTitle: 'मातृत्व प्राधान्य',
    cameraLabel: 'माता व प्रसूती कक्ष',
    cameraSub: 'मातृत्व विभाग · प्रसूतीपूर्व काळजी',
    feedUrl: '/images/card-maternal.jpg',
  },
  child: {
    id: 'child',
    label: 'बाल व पोषण',
    dialTitle: 'शरीर तापमान',
    dialUnit: '°फॅ',
    dialTarget: 98,
    dialMin: 95,
    dialMax: 105,
    alertThreshold: 100,
    alertDirection: 'high',
    normalLabel: 'सामान्य तापमान',
    alertLabel: 'तापाचा इशारा (≥१००°फॅ)',
    scene: 'पोषण मोहीम',
    sceneSub: 'बाल पोषण व लसीकरण',
    sceneTarget: 98,
    syncTitle: 'वाढ नोंदी',
    syncIdle: 'सिंक झाले',
    syncActive: 'सिंक सुरू आहे',
    alertCardTitle: 'पोषण देखरेख',
    cameraLabel: 'बाल आरोग्य व पोषण केंद्र',
    cameraSub: 'बालरोग व लसीकरण कक्ष',
    feedUrl: '/images/card-child.jpg',
  },
  telehealth: {
    id: 'telehealth',
    label: 'टेलि-आरोग्य',
    dialTitle: 'ऑक्सिजन पातळी',
    dialUnit: '%',
    dialTarget: 98,
    dialMin: 80,
    dialMax: 100,
    alertThreshold: 94,
    alertDirection: 'low',
    normalLabel: 'सामान्य ऑक्सिजन',
    alertLabel: 'कमी ऑक्सिजन (<९४%)',
    scene: 'वैद्यकीय सल्ला',
    sceneSub: 'वैद्यकीय अधिकारी सल्ला',
    sceneTarget: 98,
    syncTitle: 'प्राथमिक केंद्र जोडणी',
    syncIdle: 'जोडलेले',
    syncActive: 'सिंक सुरू आहे',
    alertCardTitle: 'फॉलो-अप बाकी',
    cameraLabel: 'जुन्नर ग्रामीण रुग्णालय',
    cameraSub: 'दूरस्थ वैद्यकीय सल्ला व संदर्भ सेवा',
    feedUrl: '/images/asha-health-centre.jpg',
  },
}

const BRIEFS = [
  {
    title: 'गरोदर माता काळजी',
    artist: 'राष्ट्रीय आरोग्य अभियान · ऑडिओ मार्गदर्शक',
    duration: 204,
    art: '/images/card-maternal.jpg',
    script: 'गरोदर माता काळजी मार्गदर्शक. गर्भधारणा समजल्यापासून पहिल्या बारा आठवड्यांत नोंदणी करणे आवश्यक आहे. किमान चार तपासण्या, रक्तदाब, वजन आणि हिमोग्लोबिन तपासणी करावी. दररोज एक लोह आणि कॅल्शियम गोळी घ्यावी. पायांवर सूज, तीव्र डोकेदुखी किंवा रक्तस्त्राव आढळल्यास त्वरित १०२ जननी एक्सप्रेसने प्राथमिक आरोग्य केंद्रात पाठवा.',
  },
  {
    title: 'उच्च रक्तदाब तपासणी',
    artist: 'वैद्यकीय निर्णय प्रणाली · डॉ. देशमुख',
    duration: 238,
    art: '/images/card-civic.jpg',
    script: 'उच्च रक्तदाब तपासणी प्रोटोकॉल. रक्तदाब १४० किंवा ९० पेक्षा जास्त असल्यास तो उच्च रक्तदाब मानला जातो. गरोदर मातेमध्ये उच्च रक्तदाब आणि पायांवर सूज असल्यास प्री-एक्लाम्पसियाचा धोका असू शकतो. रुग्णाला डाव्या कुशीवर झोपवा, मीठ कमी करण्याचा सल्ला द्या आणि त्वरित वैद्यकीय अधिकाऱ्यांकडे पाठवा.',
  },
  {
    title: 'बाल पोषण व लोह गोळ्या',
    artist: 'आशा प्रशिक्षण · जुन्नर ब्लॉक',
    duration: 192,
    art: '/images/card-child.jpg',
    script: 'बाल पोषण व कुपोषण तपासणी. बाळाची मुआक पट्टी ११.५ सेंटीमीटरपेक्षा कमी असल्यास अति तीव्र कुपोषण म्हणजेच सॅम श्रेणीत नोंद करा आणि तातडीने पोषण पुनर्वसन केंद्रात पाठवा. सहा महिन्यांपर्यंत फक्त आईचे दूध आणि त्यानंतर पूरक पोषण आहार सुरू करा. सर्व लसीकरण वेळापत्रकानुसार पूर्ण करा.',
  },
]

const RAIL_ITEMS = [
  { id: 'hub', label: 'फील्ड हब' },
  { id: 'home', label: 'डॅशबोर्ड व अहवाल' },
  { id: 'patients', label: 'रुग्ण यादी' },
  { id: 'followups', label: 'फॉलो-अप' },
  { id: 'ai', label: 'आशा सहाय्यक (माईक)' },
]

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

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return toMarathiDigits(`${m}:${String(r).padStart(2, '0')}`)
}

export default function SpatialSevaDashboard() {
  const router = useRouter()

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

  // Vitals Dial
  const [dialValue, setDialValue] = useState(90)
  const [dialActive, setDialActive] = useState(true)
  const [dialDragging, setDialDragging] = useState(false)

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
  const [visits, setVisits] = useState([])
  const [reportsData, setReportsData] = useState(null)

  // In-place Spatial Modals (New Visit & Patient Detail — never leaves /spatial)
  const [visitModalOpen, setVisitModalOpen] = useState(false)
  const [visitPatientId, setVisitPatientId] = useState('')
  const [visitTranscript, setVisitTranscript] = useState('')
  const [visitNotes, setVisitNotes] = useState('')
  const [visitSaving, setVisitSaving] = useState(false)
  const [visitListening, setVisitListening] = useState(false)
  const [selectedPatient, setSelectedPatient] = useState(null)

  // Seva AI + Voice Mic state
  const [botInput, setBotInput] = useState('')
  const [botMessages, setBotMessages] = useState([
    { role: 'bot', text: 'नमस्कार! मी सेवा आरोग्य सहाय्यक. माईक (🎙️) दाबून बोला किंवा रक्तदाब, वजन, गरोदर माता, लसीकरण बद्दल विचारा.' }
  ])
  const [botLoading, setBotLoading] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef(null)

  const roomRef = useRef(null)
  const stageRef = useRef(null)
  const dialSvgRef = useRef(null)
  const brightBarRef = useRef(null)
  const animFrameRef = useRef(null)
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
        html.style.fontSize = 'min(calc(100vw / 144), calc(100vh / 81))'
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
      animateDialTo(120, 700, 90)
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
      const [pRes, fRes, vRes, rRes] = await Promise.all([
        fetch(`/api/patients?worker_id=${workerId}`),
        fetch(`/api/followups?worker_id=${workerId}&status=pending`),
        fetch(`/api/visits?worker_id=${workerId}`),
        fetch('/api/reports'),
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
    } catch {
      // keep local cache
    }
  }, [])

  useEffect(() => {
    setIsOnline(isDeviceOnline())
    const now = new Date()
    setToday(now.toISOString().split('T')[0])
    setDateStr(toMarathiDigits(now.toLocaleDateString('mr-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })))

    const parsed = getOrCreateWorker('asha')
    setWorker(parsed)
    const lp = getLocalPatients()
    if (lp.length) setPatients(lp)
    const lv = getLocalVisits()
    if (lv.length) setVisits(lv)

    refreshSevaData(parsed.id)

    const onOnline = () => {
      setIsOnline(true)
      refreshSevaData(parsed.id)
    }
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshSevaData])

  // Mouse parallax (lerp .05)
  useEffect(() => {
    let targetX = 0
    let targetY = 0
    let sx = 0
    let sy = 0

    const onMove = (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2
      targetY = (e.clientY / window.innerHeight - 0.5) * 2
      if (recMode) {
        const isHover = !!e.target.closest('button, a, [data-interactive="true"]')
        setCursorPos((p) => ({ ...p, x: e.clientX, y: e.clientY, hover: isHover }))
      }
    }
    const onDown = () => recMode && setCursorPos((p) => ({ ...p, down: true }))
    const onUp = () => recMode && setCursorPos((p) => ({ ...p, down: false }))

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)

    const tick = () => {
      if (window.innerWidth > 900) {
        sx += (targetX - sx) * 0.05
        sy += (targetY - sy) * 0.05
        if (roomRef.current) {
          roomRef.current.style.transform = `scale(1.04) translate(${(sx * 18).toFixed(2)}px, ${(sy * 12).toFixed(2)}px)`
        }
        if (stageRef.current) {
          stageRef.current.style.transform = `rotateY(${(sx * 4).toFixed(2)}deg) rotateX(${(-sy * 3).toFixed(2)}deg) translate(${(sx * -14).toFixed(2)}px, ${(sy * -10).toFixed(2)}px)`
        }
      } else {
        if (roomRef.current) roomRef.current.style.transform = 'none'
        if (stageRef.current) stageRef.current.style.transform = 'none'
      }

      animFrameRef.current = requestAnimationFrame(tick)
    }
    animFrameRef.current = requestAnimationFrame(tick)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [recMode])

  // Update tab pill
  const updateTabPill = useCallback(() => {
    const el = tabRefs.current[activeZone]
    const bar = tabBarRef.current
    if (el && bar) {
      setPillStyle({ left: el.offsetLeft, width: el.offsetWidth })
    }
  }, [activeZone])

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
          showToast('सर्व रुग्ण व भेटी PHC सर्व्हरवर सिंक झाल्या ✓')
          return 0
        }
        return p + 20
      })
    }, 400)
    return () => clearInterval(iv)
  }, [syncing, worker, refreshSevaData, showToast])

  // Audio Health Brief ticker + Web Speech API Marathi audio playback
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
      utter.lang = 'mr-IN'
      utter.rate = 0.95
      const voices = synth.getVoices()
      const preferred = voices.find((v) => v.lang.startsWith('mr')) || voices.find((v) => v.lang.startsWith('hi')) || voices.find((v) => v.lang.includes('IN'))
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
  }, [briefPlaying, briefIdx])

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
    animateDialTo(z.dialTarget, 700, z.dialMin)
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
    animateDialTo(z.sceneTarget, 700)
    setBriefPlaying(true)
    showToast(`${z.scene} · ${z.dialTitle} ${toMarathiDigits(z.sceneTarget)} ${z.dialUnit}, ऑडिओ मार्गदर्शक सुरू`)
  }

  const updateDialFromPointer = (clientX, clientY) => {
    const svg = dialSvgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    let deg = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90
    if (deg > 180) deg -= 360
    const clamped = Math.max(-135, Math.min(135, deg))
    const pct = (clamped + 135) / 270
    const z = ZONES[activeZone]
    const val = Math.round(z.dialMin + pct * (z.dialMax - z.dialMin))
    setDialValue(val)
    if (!dialActive) setDialActive(true)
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
        body: JSON.stringify({ query: q, lang: 'mr' }),
      })
      const data = await res.json()
      setBotMessages((m) => [...m, { role: 'bot', text: data.answer || data.reply || 'माहिती उपलब्ध नाही.' }])
    } catch {
      setBotMessages((m) => [...m, { role: 'bot', text: 'ऑफलाइन मोड: कृपया नेटवर्क तपासा.' }])
    } finally {
      setBotLoading(false)
    }
  }

  const handleSendBot = async (e) => {
    e.preventDefault()
    await sendBotQuery()
  }

  // Voice Mic for Seva AI (SpeechRecognition mr-IN)
  const toggleVoiceMic = () => {
    if (typeof window === 'undefined') return
    if (isListening) {
      try { recognitionRef.current?.stop() } catch {}
      setIsListening(false)
      return
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      showToast('या ब्राऊझरमध्ये व्हॉईस माईक उपलब्ध नाही — कृपया Chrome/Edge वापरा.')
      return
    }
    setActiveRail('ai')
    const rec = new SR()
    rec.lang = 'mr-IN'
    rec.interimResults = false
    rec.maxAlternatives = 1
    recognitionRef.current = rec
    setIsListening(true)
    showToast('ऐकत आहे... मराठीत बोला 🎙️')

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
      showToast('माईक त्रुटी — कृपया परवानगी तपासा')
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
          inset: -3%;
          z-index: 0;
          background: #dcf8d0;
          filter: blur(22px);
          transition: filter 1.4s var(--out);
          will-change: transform;
        }
        .haven-root.is-ready #room { filter: blur(0px); }
        #room .room-media {
          position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center;
          animation: bgDrift 26s ease-in-out infinite alternate;
        }
        @keyframes bgDrift {
          0% { transform: scale(1.02) translate(0, 0); }
          100% { transform: scale(1.09) translate(-1.5%, -1%); }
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

        .spatial-perspective { position: fixed; inset: 0; perspective: 1600px; z-index: 2; pointer-events: none; }
        .spatial-stage { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; will-change: transform; }

        .seva-pill-bar {
          position: fixed;
          top: 3.2rem;
          right: 4rem;
          height: 4.8rem;
          border-radius: 999px;
          padding: 0 1.4rem;
          display: flex;
          align-items: center;
          gap: 1rem;
          pointer-events: auto;
          z-index: 20;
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
          position: absolute;
          top: 3.2rem;
          left: 44%;
          transform: translateX(-50%) translateY(-4rem);
          height: 6rem;
          padding: 0.6rem;
          border-radius: 999px;
          display: flex;
          align-items: center;
          gap: 0.4rem;
          pointer-events: auto;
          opacity: 0;
          transition: transform 0.9s var(--out) 0.25s, opacity 0.9s var(--out) 0.25s;
        }
        .haven-root.is-ready .tab-bar { transform: translateX(-50%) translateY(0); opacity: 1; }
        .tab-indicator {
          position: absolute;
          top: 0.6rem;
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
          padding: 0 1.6rem;
          border-radius: 999px;
          border: none;
          background: transparent;
          color: #fff;
          font-family: inherit;
          font-size: 1.4rem;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 0.7rem;
          cursor: pointer;
          transition: color 0.3s ease;
          white-space: nowrap;
        }
        .tab-btn.active { color: #1b1d19; }
        .tab-add {
          width: 4.8rem;
          height: 4.8rem;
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
          left: 11.4rem;
          top: 27.4rem;
          width: 6.4rem;
          padding: 0.8rem;
          border-radius: 999px;
          display: flex;
          flex-direction: column;
          gap: 0.8rem;
          pointer-events: auto;
          opacity: 0;
          transform: translateX(-4rem);
          transition: transform 0.9s var(--out) 0.35s, opacity 0.9s var(--out) 0.35s;
        }
        .haven-root.is-ready .icon-rail { opacity: 1; transform: translateX(0); }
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
          font-size: 1.25rem;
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
          left: 20.4rem;
          top: 11.2rem;
          width: 111.8rem;
          height: 63.4rem;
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
          left: 2.2rem; top: 1.8rem; width: 53.6rem; height: 27rem;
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

        .c-dial { left: 57.8rem; top: 1.8rem; width: 51.8rem; height: 40.2rem; padding: 2.4rem 2.8rem; display: flex; flex-direction: column; align-items: center; }
        .gear-btn {
          width: 3.8rem; height: 3.8rem; border-radius: 50%; border: 1px solid rgba(255,255,255,.16);
          background: rgba(255,255,255,.08); color: #fff; display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: transform 0.5s var(--spring), background 0.25s;
        }
        .gear-btn:hover { transform: rotate(120deg); background: rgba(255,255,255,.18); }

        .c-scene { left: 2.2rem; top: 30.6rem; width: 26.2rem; height: 7rem; border-radius: 999px; padding: 0 1rem; display: flex; align-items: center; justify-content: space-between; cursor: pointer; }
        .sun-spin { animation: spin360 2.4s var(--out); }
        @keyframes spin360 { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .scene-ripple {
          position: absolute; width: 2rem; height: 2rem; border-radius: 50%;
          background: radial-gradient(circle, rgba(227,251,176,0.55), transparent 70%);
          transform: translate(-50%, -50%) scale(0); animation: rippleExpand 0.8s var(--out) forwards; pointer-events: none;
        }
        @keyframes rippleExpand { to { transform: translate(-50%, -50%) scale(16); opacity: 0; } }

        .c-vac { left: 2.2rem; top: 39.4rem; width: 26.2rem; height: 22.2rem; padding: 2rem; display: flex; flex-direction: column; justify-content: space-between; }
        .vac-spin { animation: spinLinear 1.4s linear infinite; }
        @keyframes spinLinear { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

        .c-lights {
          left: 30.2rem; top: 30.6rem; width: 25.6rem; height: 22.4rem; padding: 2rem;
          display: flex; flex-direction: column; justify-content: space-between;
          transition: background 0.5s ease, color 0.4s ease, opacity 0.8s var(--out), filter 0.8s var(--out);
        }
        .c-lights.on { background: var(--grad); color: #133834; border-color: rgba(255,255,255,.45); }

        .c-bright { left: 30.2rem; top: 54.8rem; width: 25.6rem; height: 7rem; border-radius: 999px; cursor: ew-resize; display: flex; align-items: center; padding: 0 2rem; }
        .c-bright.disabled { filter: grayscale(1); opacity: 0.55; pointer-events: none; }

        .c-music { left: 57.8rem; top: 43.6rem; width: 51.8rem; height: 18.2rem; padding: 1.6rem; display: flex; gap: 1.8rem; align-items: center; }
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
          font-size: 1.4rem; font-weight: 600; z-index: 60; opacity: 0; pointer-events: none;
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
        .risk-pill { padding: 0.35rem 1rem; border-radius: 999px; font-size: 1.15rem; font-weight: 700; white-space: nowrap; }
        .risk-high { background: rgba(239,68,68,.24); color: #fca5a5; border: 1px solid rgba(239,68,68,.45); }
        .risk-medium { background: rgba(245,158,11,.24); color: #fcd34d; border: 1px solid rgba(245,158,11,.45); }
        .risk-low { background: rgba(126,232,208,.22); color: #8ef0d6; border: 1px solid rgba(126,232,208,.45); }

        @media (max-width: 900px) {
          .haven-root { position: relative; min-height: 100vh; overflow-y: auto; overflow-x: hidden; padding: 1.6rem; }
          .spatial-perspective { position: relative; perspective: none; }
          .seva-pill-bar { position: relative; top: auto; right: auto; margin-bottom: 1.2rem; justify-content: space-between; width: 100%; }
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

      {/* Top-Right Status Pill with Mic & Quick Visit */}
      <div className="seva-pill-bar glass">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', fontSize: '1.3rem', fontWeight: 600 }}>
          <span style={{ width: '0.8rem', height: '0.8rem', borderRadius: '50%', background: isOnline ? '#7ee8d0' : '#f87171', boxShadow: isOnline ? '0 0 0.8rem #7ee8d0' : 'none' }} />
          {toMarathiName(worker?.name)?.split(' ')[0] || 'सुनिता'} ताई · {isOnline ? 'सिंक' : 'ऑफलाइन'}
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <button
          data-interactive="true"
          onClick={toggleVoiceMic}
          className={`mic-pill-btn ${isListening ? 'listening' : ''}`}
          title="मराठीत बोला (Voice Mic)"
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
            padding: '0.5rem 1.2rem',
            borderRadius: '999px',
            fontSize: '1.2rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          + भेट नोंद
        </button>
      </div>

      <div className="spatial-perspective">
        <div className="spatial-stage" ref={stageRef}>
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
                      {overdueFollowups.length > 0 && <span className="rail-badge" />}
                    </>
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
                    <div className="glass" style={{ padding: '0.55rem 1.2rem', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '0.7rem', fontSize: '1.25rem', fontWeight: 600 }}>
                      <span className="live-dot" />
                      <span>थेट प्रक्षेपण</span>
                    </div>
                  </div>

                  <div style={{ position: 'absolute', bottom: '1.6rem', left: '1.8rem', zIndex: 2 }} className="title-roll">
                    <div style={{ fontSize: '1.8rem', fontWeight: 600 }}>{zone.cameraLabel}</div>
                    <div style={{ fontSize: '1.3rem', color: 'rgba(255,255,255,.72)' }}>
                      {zone.cameraSub} {cameraExpanded ? '· लहान करण्यासाठी क्लिक करा' : ''}
                    </div>
                  </div>
                </div>

                {/* 2. Clinical Vitals & CDSS Dial */}
                <div className={`inner-card c-dial ${cardsDipping ? 'dip' : ''}`}>
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div className="title-roll">
                      <div style={{ fontSize: '2.5rem', fontWeight: 600, letterSpacing: '-0.02em' }}>
                        {zone.dialTitle} · {toMarathiDigits(dialValue)} {zone.dialUnit}
                      </div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.7rem', marginTop: '0.5rem', padding: '0.35rem 1rem', borderRadius: '999px', background: 'rgba(255,255,255,.1)', fontSize: '1.2rem', fontWeight: 600 }}>
                        <span
                          style={{
                            width: '0.7rem',
                            height: '0.7rem',
                            borderRadius: '50%',
                            background: !dialActive ? '#888' : isClinicalAlert ? '#fb923c' : '#7ee8d0',
                            boxShadow: !dialActive ? 'none' : isClinicalAlert ? '0 0 0.8rem #fb923c' : '0 0 0.8rem #7ee8d0',
                          }}
                        />
                        <span>{!dialActive ? 'तपासणी थांबवली' : isClinicalAlert ? zone.alertLabel : zone.normalLabel}</span>
                      </div>
                    </div>
                    <button
                      className="gear-btn"
                      aria-label="Open CDSS Visit Form"
                      onClick={() => {
                        setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                        setVisitTranscript('')
                        setVisitNotes('')
                        setVisitModalOpen(true)
                      }}
                      data-interactive="true"
                      title="नवीन रुग्ण भेट नोंदवा"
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
                      style={{ width: '26rem', height: '26rem', cursor: 'grab', touchAction: 'none' }}
                      data-interactive="true"
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId)
                        setDialDragging(true)
                        updateDialFromPointer(e.clientX, e.clientY)
                      }}
                      onPointerMove={(e) => {
                        if (dialDragging) updateDialFromPointer(e.clientX, e.clientY)
                      }}
                      onPointerUp={(e) => {
                        if (dialDragging) {
                          setDialDragging(false)
                          e.currentTarget.releasePointerCapture(e.pointerId)
                          showToast(`${zone.dialTitle}: ${toMarathiDigits(dialValue)} ${zone.dialUnit} — ${isClinicalAlert ? zone.alertLabel : zone.normalLabel}`)
                        }
                      }}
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
                          showToast(`वैद्यकीय देखरेख ${!p ? 'सुरू' : 'थांबवली'}`)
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
                      {toMarathiDigits(dialValue)} <span style={{ fontSize: '2rem', opacity: 0.7 }}>{zone.dialUnit}</span>
                    </div>
                    <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.62)', marginTop: '0.4rem' }}>
                      वैद्यकीय निर्णय प्रणाली · मानक तपासणी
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                    <div style={{ width: '5rem', height: '5rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg className={sceneSpinning ? 'sun-spin' : ''} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2" /><path d="M12 20v2" />
                        <path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" />
                        <path d="M2 12h2" /><path d="M20 12h2" />
                      </svg>
                    </div>
                    <div className="title-roll">
                      <div style={{ fontSize: '1.55rem', fontWeight: 600 }}>{zone.scene}</div>
                      <div style={{ fontSize: '1.15rem', color: 'rgba(255,255,255,.62)' }}>{zone.sceneSub}</div>
                    </div>
                  </div>
                  <div style={{ width: '3.8rem', height: '3.8rem', borderRadius: '50%', background: 'rgba(255,255,255,.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
                        <span style={{ fontSize: '1.3rem', fontWeight: 700 }}>{toMarathiDigits(visits.length)}</span>
                      </div>
                    </div>
                    <span style={{ fontSize: '1.25rem', fontWeight: 600, color: syncing ? '#8ef0d6' : 'rgba(255,255,255,.72)' }}>
                      {syncing ? `${toMarathiDigits(syncPct)}%` : isOnline ? 'ऑनलाइन' : 'ऑफलाइन'}
                    </span>
                  </div>

                  <div>
                    <div className="title-roll" style={{ marginBottom: '1rem' }}>
                      <div style={{ fontSize: '1.7rem', fontWeight: 600 }}>{zone.syncTitle}</div>
                      <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.62)' }}>
                        {syncing ? `${zone.syncActive} · ${toMarathiDigits(syncPct)}%` : `${toMarathiDigits(visits.length)} भेटी · ${zone.syncIdle}`}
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
                      title="पूर्ण डॅशबोर्ड पहा"
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </div>
                    <span style={{ fontSize: '1.3rem', fontWeight: 700 }}>
                      {toMarathiDigits(highRiskPatients.length)} उच्च
                    </span>
                  </div>

                  <div>
                    <div className="title-roll" style={{ marginBottom: '1.2rem', cursor: 'pointer' }} onClick={() => setActiveRail('followups')} data-interactive="true">
                      <div style={{ fontSize: '1.75rem', fontWeight: 600 }}>{zone.alertCardTitle}</div>
                      <div style={{ fontSize: '1.25rem', opacity: 0.8 }}>
                        {toMarathiDigits(overdueFollowups.length)} उशिरा फॉलो-अप · {toMarathiDigits(patients.length)} रुग्ण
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
                  <div style={{ position: 'relative', zIndex: 2, width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#133834', fontWeight: 700, fontSize: '1.4rem' }}>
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
                      {toMarathiDigits(brightness)}%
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
                    style={{ width: '15rem', height: '15rem', borderRadius: '2rem', objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="glass" style={{ padding: '0.4rem 1rem', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '0.7rem', fontSize: '1.15rem', fontWeight: 600 }}>
                        <span style={{ width: '1.8rem', height: '1.8rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>♪</span>
                        <span>राष्ट्रीय आरोग्य ऑडिओ मार्गदर्शक</span>
                        <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: '0.2rem', height: '1.3rem' }}>
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0s' }} />
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0.25s' }} />
                          <span className={`eq-bar ${!briefPlaying ? 'paused' : ''}`} style={{ animationDelay: '0.45s' }} />
                        </span>
                      </div>
                      <span style={{ fontSize: '1.2rem', color: 'rgba(255,255,255,.68)', fontVariantNumeric: 'tabular-nums' }}>
                        {formatClock(briefTime)} / {formatClock(brief.duration)}
                      </span>
                    </div>

                    <div className="title-roll">
                      <div style={{ fontSize: '2rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{brief.title}</div>
                      <div style={{ fontSize: '1.3rem', color: 'rgba(255,255,255,.62)' }}>{brief.artist}</div>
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
                    <div style={{ fontSize: '2.3rem', fontWeight: 700 }}>नमस्कार, {toMarathiName(worker?.name)?.split(' ')[0] || 'सुनिता'} ताई</div>
                    <div style={{ fontSize: '1.3rem', color: 'rgba(255,255,255,.7)' }}>{dateStr || 'राष्ट्रीय आरोग्य अभियान'} · जुन्नर ब्लॉक</div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
                    {overdueFollowups.length > 0 && (
                      <span className="risk-pill risk-high">{toMarathiDigits(overdueFollowups.length)} फॉलो-अप उशिरा आहेत</span>
                    )}
                    <button
                      data-interactive="true"
                      onClick={() => {
                        setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                        setVisitTranscript('')
                        setVisitNotes('')
                        setVisitModalOpen(true)
                      }}
                      style={{ padding: '0.9rem 1.6rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.3rem', cursor: 'pointer' }}
                    >
                      + भेट नोंद करा
                    </button>
                  </div>
                </div>

                {/* 4 Key Stats */}
                <div className="seva-stat-grid">
                  <div className="seva-card">
                    <div style={{ fontSize: '2.8rem', fontWeight: 700, color: '#8ef0d6' }}>{toMarathiDigits(patients.length)}</div>
                    <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.72)' }}>एकूण रुग्ण (माझ्या यादीतील)</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '2.8rem', fontWeight: 700, color: '#fca5a5' }}>{toMarathiDigits(highRiskPatients.length)}</div>
                    <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.72)' }}>उच्च जोखीम ({highRiskPatients.length > 0 ? 'तातडीने भेट द्या' : 'सध्या ठीक'})</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '2.8rem', fontWeight: 700, color: '#fcd34d' }}>{toMarathiDigits(overdueFollowups.length + todayDueFollowups.length)}</div>
                    <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.72)' }}>फॉलो-अप बाकी ({toMarathiDigits(overdueFollowups.length)} उशिरा · {toMarathiDigits(todayDueFollowups.length)} आज)</div>
                  </div>
                  <div className="seva-card">
                    <div style={{ fontSize: '2.8rem', fontWeight: 700, color: '#e3fbb0' }}>{toMarathiDigits(todayVisits.length)}</div>
                    <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.72)' }}>आजच्या भेटी (एकूण {toMarathiDigits(visits.length)})</div>
                  </div>
                </div>

                {/* High-Risk & Today Follow-ups */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.4rem' }}>
                  <div className="seva-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <div style={{ fontSize: '1.6rem', fontWeight: 600 }}>उच्च जोखीम रुग्ण</div>
                      <button data-interactive="true" onClick={() => setActiveRail('patients')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.15rem', cursor: 'pointer' }}>सर्व पहा</button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                      {(highRiskPatients.length ? highRiskPatients : patients).slice(0, 4).map((p) => (
                        <div key={p.id} data-interactive="true" onClick={() => setSelectedPatient(p)} style={{ padding: '1rem 1.2rem', borderRadius: '1.5rem', background: 'rgba(255,255,255,.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                          <div>
                            <div style={{ fontSize: '1.4rem', fontWeight: 600 }}>{toMarathiName(p.name)}</div>
                            <div style={{ fontSize: '1.15rem', color: 'rgba(255,255,255,.6)' }}>{toMarathiVillage(p.village)} · {p.category === 'pregnant' ? `${toMarathiDigits(p.weeks_pregnant || '-')} आठवडे` : 'बालक'}</div>
                          </div>
                          <span className={`risk-pill risk-${p.risk_level || 'low'}`}>{p.risk_level === 'high' ? 'उच्च जोखीम' : 'सामान्य'}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="seva-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <div style={{ fontSize: '1.6rem', fontWeight: 600 }}>आजचे व उशिरा फॉलो-अप</div>
                      <button data-interactive="true" onClick={() => setActiveRail('followups')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.15rem', cursor: 'pointer' }}>सर्व पहा</button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                      {overdueFollowups.length === 0 && todayDueFollowups.length === 0 ? (
                        <div style={{ fontSize: '1.35rem', color: '#8ef0d6', padding: '2rem 0', textAlign: 'center' }}>आजचे सर्व फॉलो-अप पूर्ण! ✓</div>
                      ) : (
                        [...overdueFollowups.slice(0, 2), ...todayDueFollowups.slice(0, 2)].map((f) => {
                          const isOv = f.due_date < today
                          return (
                            <div key={f.id} style={{ padding: '1rem 1.2rem', borderRadius: '1.5rem', background: 'rgba(255,255,255,.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 600 }}>{toMarathiName(f.patient_name)}</div>
                                <div style={{ fontSize: '1.15rem', color: 'rgba(255,255,255,.6)' }}>{toMarathiDigits(f.notes || 'नियमित भेट')}</div>
                              </div>
                              <span className={`risk-pill ${isOv ? 'risk-high' : 'risk-medium'}`}>
                                {isOv ? 'उशिरा' : 'आज'} · {formatMarathiDate(f.due_date, { day: 'numeric', month: 'short' })}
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
                  <div style={{ fontSize: '1.6rem', fontWeight: 600, marginBottom: '1rem' }}>अलीकडील भेटी व व्हॉईस नोंदी</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    {visits.slice(0, 5).map((v) => (
                      <div key={v.id} data-interactive="true" onClick={() => { const found = patients.find((pt) => pt.id === v.patient_id); if (found) setSelectedPatient(found) }} style={{ padding: '0.9rem 1.2rem', borderRadius: '1.4rem', background: 'rgba(255,255,255,.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', cursor: 'pointer' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '1.4rem', fontWeight: 600 }}>{toMarathiName(v.patient_name)} <span style={{ fontSize: '1.15rem', opacity: 0.65 }}>· {toMarathiVillage(v.village)}</span></div>
                          {v.voice_transcript && <div style={{ fontSize: '1.15rem', color: '#8ef0d6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>🎙️ {v.voice_transcript}</div>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexShrink: 0 }}>
                          <span className={`risk-pill risk-${v.risk_level || 'low'}`}>{v.risk_level === 'high' ? 'उच्च' : v.risk_level === 'medium' ? 'मध्यम' : 'सामान्य'}</span>
                          <span style={{ fontSize: '1.15rem', opacity: 0.65 }}>{formatMarathiDate(v.visit_date, { day: 'numeric', month: 'short' })}</span>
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
                        <div style={{ fontSize: '1.55rem', fontWeight: 600 }}>आशा सेविका कामगिरी ({toMarathiDigits(supSummary.totalWorkers)} सक्रिय)</div>
                        <button data-interactive="true" onClick={() => setActiveRail('patients')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.15rem', cursor: 'pointer' }}>सर्व पहा</button>
                      </div>
                      {(reportsData.workerStats || []).slice(0, 4).map((w, i) => (
                        <div key={i} style={{ marginBottom: '0.9rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.25rem', marginBottom: '0.3rem' }}>
                            <span>{toMarathiName(w.name)} ({toMarathiVillage(w.village)})</span>
                            <span style={{ opacity: 0.8 }}>{toMarathiDigits(w.patient_count)} रुग्ण · {toMarathiDigits(w.visit_count)} भेटी</span>
                          </div>
                          <div style={{ height: '0.45rem', borderRadius: '999px', background: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min((w.visit_count / Math.max(w.patient_count, 1)) * 100, 100)}%`, height: '100%', background: 'var(--grad)' }} />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="seva-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                        <div style={{ fontSize: '1.55rem', fontWeight: 600 }}>गावनिहाय व जोखीम प्रमाण</div>
                        <button data-interactive="true" onClick={() => showToast('ब्लॉक प्रगती अहवाल अद्ययावत आहे ✓')} style={{ background: 'rgba(255,255,255,.12)', border: 'none', color: '#fff', padding: '0.4rem 1rem', borderRadius: '999px', fontSize: '1.15rem', cursor: 'pointer' }}>अद्ययावत</button>
                      </div>
                      {(reportsData.villageStats || []).slice(0, 4).map((v, i) => (
                        <div key={i} style={{ marginBottom: '0.8rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.25rem', marginBottom: '0.3rem' }}>
                            <span>{toMarathiVillage(v.village)}</span>
                            <span>{toMarathiDigits(v.total)} रुग्ण {v.high_risk > 0 ? `(${toMarathiDigits(v.high_risk)} उच्च)` : ''}</span>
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
                  <div style={{ fontSize: '2.2rem', fontWeight: 700 }}>सर्व नोंदणीकृत रुग्ण ({toMarathiDigits(patients.length)})</div>
                  <button
                    data-interactive="true"
                    onClick={() => {
                      setVisitPatientId(patients[0]?.id ? String(patients[0].id) : '')
                      setVisitTranscript('')
                      setVisitNotes('')
                      setVisitModalOpen(true)
                    }}
                    style={{ padding: '0.8rem 1.6rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontSize: '1.25rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    + भेट नोंद करा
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
                        <div style={{ width: '4.2rem', height: '4.2rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.6rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {toMarathiInitial(p.name)}
                        </div>
                        <div>
                          <div style={{ fontSize: '1.55rem', fontWeight: 600 }}>{toMarathiName(p.name)}</div>
                          <div style={{ fontSize: '1.2rem', color: 'rgba(255,255,255,.65)' }}>{toMarathiVillage(p.village)} · {p.condition || 'नियमित तपासणी'}</div>
                        </div>
                      </div>
                      <span className={`risk-pill risk-${p.risk_level || 'low'}`}>
                        {p.risk_level === 'high' ? 'उच्च जोखीम' : p.risk_level === 'medium' ? 'मध्यम' : 'सामान्य'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Follow-ups Rail View */}
            {activeRail === 'followups' && (
              <div className="seva-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '2.2rem', fontWeight: 700 }}>प्रलंबित फॉलो-अप ({toMarathiDigits(followups.length)})</div>
                  <button
                    data-interactive="true"
                    onClick={() => worker?.id && refreshSevaData(worker.id)}
                    style={{ padding: '0.8rem 1.6rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.1)', color: '#fff', fontSize: '1.25rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    रिफ्रेश करा ↻
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {followups.length === 0 ? (
                    <div className="seva-card" style={{ textAlign: 'center', padding: '4rem', fontSize: '1.5rem', color: 'rgba(255,255,255,.7)' }}>
                      सध्या कोणतेही प्रलंबित फॉलो-अप नाहीत.
                    </div>
                  ) : (
                    followups.map((f) => {
                      const isOverdue = f.due_date < today
                      return (
                        <div key={f.id} className="seva-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                          <div>
                            <div style={{ fontSize: '1.55rem', fontWeight: 600 }}>{toMarathiName(f.patient_name || 'रुग्ण')}</div>
                            <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.65)' }}>{f.notes || 'नियमित फॉलो-अप भेट'}</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                            <span className={`risk-pill ${isOverdue ? 'risk-high' : 'risk-low'}`}>
                              {isOverdue ? 'उशिरा: ' : 'तारीख: '}{formatMarathiDate(f.due_date, { day: 'numeric', month: 'short' })}
                            </span>
                            <button
                              data-interactive="true"
                              onClick={async () => {
                                try {
                                  const res = await fetch('/api/followups', {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ id: f.id }),
                                  })
                                  if (res.ok) {
                                    setFollowups((prev) => prev.filter((item) => item.id !== f.id))
                                    showToast('फॉलो-अप पूर्ण म्हणून नोंदवले ✓')
                                  }
                                } catch {
                                  showToast('अपडेट करताना त्रुटी आली')
                                }
                              }}
                              style={{ padding: '0.5rem 1.2rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.15rem', cursor: 'pointer' }}
                            >
                              ✓ पूर्ण
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )}

            {/* Seva AI + Voice Mic Rail View */}
            {activeRail === 'ai' && (
              <div className="seva-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ fontSize: '2.2rem', fontWeight: 700 }}>आशा सहाय्यक · व्हॉईस व वैद्यकीय मार्गदर्शन</div>
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    {['रक्तदाब १५०/९५', 'गरोदर माता काळजी', 'बाल लसीकरण', 'तीव्र कुपोषण', 'जुलाब व जलसंजीवनी', 'आपत्कालीन १०८'].map((chip) => (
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
                          fontSize: '1.15rem',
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
                        fontSize: '1.35rem',
                        lineHeight: 1.55,
                        whiteSpace: 'pre-line',
                        fontWeight: m.role === 'user' ? 600 : 400,
                      }}
                    >
                      {m.text}
                    </div>
                  ))}
                  {botLoading && <div style={{ fontSize: '1.3rem', color: '#8ef0d6' }}>विचार करत आहे...</div>}
                </div>
                <form onSubmit={handleSendBot} style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={toggleVoiceMic}
                    className={`mic-pill-btn ${isListening ? 'listening' : ''}`}
                    style={{ width: '4.6rem', height: '4.6rem', flexShrink: 0 }}
                    title="माईकने मराठीत बोला"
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
                    placeholder={isListening ? 'ऐकत आहे... मराठीत बोला...' : 'माईक दाबा किंवा रक्तदाब १५०/९५, गरोदर माता बद्दल विचारा...'}
                    style={{
                      flex: 1,
                      padding: '1.2rem 1.8rem',
                      borderRadius: '999px',
                      border: '1px solid rgba(255,255,255,.22)',
                      background: 'rgba(255,255,255,.1)',
                      color: '#fff',
                      fontSize: '1.4rem',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    data-interactive="true"
                    style={{ padding: '1.2rem 2.4rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.4rem', cursor: 'pointer' }}
                  >
                    पाठवा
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
            <div style={{ fontSize: '2rem', fontWeight: 700 }}>त्वरित सेवा कृती</div>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setVisitPatientId(patients[0]?.id ? String(patients[0].id) : ''); setVisitTranscript(''); setVisitNotes(''); setVisitModalOpen(true) }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.45rem', cursor: 'pointer', textAlign: 'left' }}>
              + नवीन रुग्ण भेट नोंदवा (व्हॉईस व तपासणी)
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('home') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '1.45rem', cursor: 'pointer', textAlign: 'left' }}>
              पूर्ण डॅशबोर्ड व ब्लॉक अहवाल पहा
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('patients') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '1.45rem', cursor: 'pointer', textAlign: 'left' }}>
              सर्व नोंदणीकृत रुग्ण पहा
            </button>
            <button data-interactive="true" onClick={() => { setQuickModalOpen(false); setActiveRail('followups') }} style={{ padding: '1.2rem 1.6rem', borderRadius: '1.6rem', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '1.45rem', cursor: 'pointer', textAlign: 'left' }}>
              नियमित फॉलो-अप पहा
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
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>नवीन रुग्ण भेट नोंदवा</div>
              <button data-interactive="true" onClick={() => setVisitModalOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '1.8rem', cursor: 'pointer' }}>✕</button>
            </div>

            <label style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.75)' }}>रुग्ण निवडा</label>
            <select
              value={visitPatientId}
              onChange={(e) => setVisitPatientId(e.target.value)}
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(20,30,28,.85)', color: '#fff', fontSize: '1.4rem' }}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {toMarathiName(p.name)} ({toMarathiVillage(p.village)})
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem' }}>
              <label style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.75)' }}>लक्षणे / व्हॉईस नोंद (मराठी)</label>
              <button
                type="button"
                data-interactive="true"
                onClick={() => {
                  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
                  if (!SR) { showToast('कृपया क्रोम किंवा एज ब्राऊझर वापरा'); return }
                  const rec = new SR()
                  rec.lang = 'mr-IN'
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
                style={{ width: 'auto', padding: '0 1.2rem', borderRadius: '999px', gap: '0.5rem', fontSize: '1.2rem' }}
              >
                🎙️ {visitListening ? 'ऐकत आहे...' : 'बोला'}
              </button>
            </div>

            <textarea
              rows={3}
              value={visitTranscript}
              onChange={(e) => setVisitTranscript(e.target.value)}
              placeholder="उदा. रक्तदाब १५०/९५, डोकेदुखी, वजन ४३ किलो..."
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.35rem', resize: 'none', outline: 'none' }}
            />

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {['रक्तदाब १५०/९५, डोकेदुखी', 'वजन ४२ किलो, रक्तक्षय', 'सामान्य तपासणी, रक्तदाब १२०/८०'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-interactive="true"
                  onClick={() => setVisitTranscript(preset)}
                  style={{ padding: '0.45rem 1rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.08)', color: '#e3fbb0', fontSize: '1.1rem', cursor: 'pointer' }}
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder="अतिरिक्त क्लिनिकल टीप (ऐच्छिक)"
              style={{ padding: '1rem 1.4rem', borderRadius: '1.4rem', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.08)', color: '#fff', fontSize: '1.35rem', outline: 'none' }}
            />

            <button
              data-interactive="true"
              disabled={visitSaving || !visitPatientId}
              onClick={async () => {
                setVisitSaving(true)
                try {
                  const res = await fetch('/api/visits', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      patient_id: Number(visitPatientId),
                      voice_transcript: visitTranscript,
                      notes: visitNotes || visitTranscript,
                    }),
                  })
                  if (res.ok) {
                    setVisitModalOpen(false)
                    if (worker?.id) await refreshSevaData(worker.id)
                    showToast('रुग्ण भेट यशस्वीरित्या जतन झाली ✓')
                  } else {
                    const err = await res.json()
                    showToast(err.error || 'नोंद करताना त्रुटी आली')
                  }
                } catch {
                  showToast('नेटवर्क त्रुटी — कृपया पुन्हा प्रयत्न करा')
                } finally {
                  setVisitSaving(false)
                }
              }}
              style={{ padding: '1.2rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.45rem', cursor: 'pointer' }}
            >
              {visitSaving ? 'जतन होत आहे...' : 'भेट जतन करा ✓'}
            </button>
          </div>
        </div>
      )}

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
                <div style={{ width: '4.6rem', height: '4.6rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {toMarathiInitial(selectedPatient.name)}
                </div>
                <div>
                  <div style={{ fontSize: '2rem', fontWeight: 700 }}>{toMarathiName(selectedPatient.name)}</div>
                  <div style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,.7)' }}>
                    {toMarathiVillage(selectedPatient.village)} · वय {toMarathiDigits(selectedPatient.age || '-')} · {selectedPatient.category === 'pregnant' ? 'गरोदर माता' : 'बालक'}
                  </div>
                </div>
              </div>
              <span className={`risk-pill risk-${selectedPatient.risk_level || 'low'}`}>
                {selectedPatient.risk_level === 'high' ? 'उच्च जोखीम' : selectedPatient.risk_level === 'medium' ? 'मध्यम' : 'सामान्य'}
              </span>
            </div>

            <div className="seva-card" style={{ maxHeight: '22rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, opacity: 0.85 }}>मागील भेटी:</div>
              {visits.filter((v) => v.patient_id === selectedPatient.id).length === 0 ? (
                <div style={{ fontSize: '1.25rem', opacity: 0.65 }}>अजून कोणत्याही भेटीची नोंद नाही.</div>
              ) : (
                visits.filter((v) => v.patient_id === selectedPatient.id).slice(0, 4).map((v) => (
                  <div key={v.id} style={{ padding: '0.8rem 1rem', borderRadius: '1.2rem', background: 'rgba(255,255,255,.06)', fontSize: '1.25rem' }}>
                    <div style={{ fontWeight: 600 }}>{formatMarathiDate(v.visit_date, { day: 'numeric', month: 'short' })}</div>
                    <div style={{ opacity: 0.8 }}>{v.voice_transcript || v.notes || '-'}</div>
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
                style={{ flex: 1, padding: '1.1rem', borderRadius: '999px', border: 'none', background: 'var(--grad)', color: '#133834', fontWeight: 700, fontSize: '1.35rem', cursor: 'pointer' }}
              >
                + या रुग्णाची भेट नोंदवा
              </button>
              <button
                data-interactive="true"
                onClick={() => setSelectedPatient(null)}
                style={{ padding: '1.1rem 2rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.1)', color: '#fff', fontWeight: 600, fontSize: '1.35rem', cursor: 'pointer' }}
              >
                बंद करा
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      <div className={`haven-toast glass ${toastVisible ? 'show' : ''}`}>
        <span style={{ width: '2.2rem', height: '2.2rem', borderRadius: '50%', background: 'var(--grad)', color: '#133834', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.2rem' }}>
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
