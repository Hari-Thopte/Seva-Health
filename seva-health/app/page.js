'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import WavingFlag from '@/components/WavingFlag'
import { FRONT_I18N } from '@/lib/frontI18n'
import { LANG_OPTIONS } from '@/lib/spatialI18n'

export default function SevaHealthFrontPage() {
  const router = useRouter()
  const [lang, setLang] = useState('mr')
  const t = FRONT_I18N[lang] || FRONT_I18N.mr
  const handleLangChange = (newLang) => {
    setLang(newLang)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('seva_lang', newLang) } catch {}
    }
  }
  const heroRef = useRef(null)
  const trackRef = useRef(null)
  const dotRefs = useRef([])
  const navMainRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [toastShow, setToastShow] = useState(false)
  const toastTimer = useRef(null)

  // Real Seva Health Login Modal state
  const [loginOpen, setLoginOpen] = useState(false)
  const [role, setRole] = useState('asha')
  const [contact, setContact] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState('input') // 'input' | 'otp'
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [phonePopupOpen, setPhonePopupOpen] = useState(false)

  const showToast = (msg) => {
    setToastMsg(msg)
    setToastShow(true)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastShow(false), 3000)
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('seva_lang')
        if (saved && FRONT_I18N[saved]) setLang(saved)
      } catch {}
    }
  }, [])

  // Scroll-driven 4-scene hero + parallax + nav scroll spy
  useEffect(() => {
    const hero = heroRef.current
    const track = trackRef.current
    const dots = dotRefs.current.filter(Boolean)
    if (!hero || !track || dots.length === 0) return

    const nav0 = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav')) || 68
    const SCENES = dots.length
    let stepPx = 0
    let scene = -1

    const update = () => {
      const y = nav0() - track.getBoundingClientRect().top
      const next = Math.min(SCENES - 1, Math.max(0, Math.floor(y / stepPx)))
      if (next === scene) return
      scene = next
      hero.dataset.scene = String(scene)
      dots.forEach((d, n) => d.setAttribute('aria-current', String(n === scene)))
    }

    const measure = () => {
      stepPx = Math.max(320, window.innerHeight * 0.6)
      track.style.height = hero.offsetHeight + SCENES * stepPx + 'px'
      update()
    }

    const goTo = (i) => {
      const idx = Math.min(SCENES - 1, Math.max(0, i))
      const top = window.scrollY + track.getBoundingClientRect().top - nav0()
      window.scrollTo({ top: top + idx * stepPx + 2, behavior: 'smooth' })
    }

    const dotHandlers = dots.map((d, i) => {
      const fn = () => goTo(i)
      d.addEventListener('click', fn)
      return { d, fn }
    })

    const prevBtn = hero.querySelector('.prev')
    const onPrev = () => goTo(scene - 1)
    prevBtn?.addEventListener('click', onPrev)

    const onMove = (e) => {
      const r = hero.getBoundingClientRect()
      hero.style.setProperty('--px', String(((e.clientX - r.left) / r.width - 0.5) * 2))
      hero.style.setProperty('--py', String(((e.clientY - r.top) / r.height - 0.5) * 2))
    }
    const onLeave = () => {
      hero.style.setProperty('--px', '0')
      hero.style.setProperty('--py', '0')
    }
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)

    const links = [...document.querySelectorAll('.nav-main a')]
    const onScroll = () => {
      update()
      let current = links[0]
      links.forEach((a) => {
        if (a.hash && document.querySelector(a.hash)?.getBoundingClientRect().top < 200) {
          current = a
        }
      })
      links.forEach((a) => a.classList.toggle('active', a === current))
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measure)
    measure()

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measure)
      prevBtn?.removeEventListener('click', onPrev)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      dotHandlers.forEach(({ d, fn }) => d.removeEventListener('click', fn))
    }
  }, [])

  // Tricolour ribbon: chakra starts under "मुख्यपृष्ठ" (Home), flag ends under "कार्यपद्धती" (Procedure)
  useEffect(() => {
    const hero = heroRef.current
    const navMain = navMainRef.current
    if (!hero || !navMain) return

    const place = () => {
      const n = navMain.getBoundingClientRect()
      const h = hero.getBoundingClientRect()
      if (!n.width) return // nav is collapsed (mobile) — the vertical menu flag is used instead
      hero.style.setProperty('--flag-left', `${n.left - h.left}px`)
      hero.style.setProperty('--flag-w', `${n.width}px`)
    }

    place()
    const ro = new ResizeObserver(place)
    ro.observe(navMain)
    ro.observe(hero)
    document.fonts?.ready?.then(place)
    return () => ro.disconnect()
  }, [])

  const openLoginModal = (selectedRole = 'asha') => {
    setRole(selectedRole)
    setContact('')
    setStep('input')
    setOtp('')
    setAuthError('')
    setLoginOpen(true)
  }

  const handleQuickDemoLogin = async (workerRole) => {
    setAuthLoading(true)
    setAuthError('')
    try {
      const demoContact =
        workerRole === 'supervisor'
          ? 'desai.supervisor@seva.gov.in'
          : workerRole === 'anganwadi'
          ? 'meera.anganwadi@seva.gov.in'
          : workerRole === 'patient'
          ? '9111111111'
          : 'sunita.pawar@seva.gov.in'
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'demo_login', contact: demoContact, role: workerRole }),
      })
      const data = await res.json()
      if (res.ok && data.worker) {
        localStorage.setItem('seva_worker', JSON.stringify(data.worker))
        router.push('/transition')
      } else {
        openLoginModal(workerRole)
      }
    } catch {
      setAuthError(t.loginError)
    } finally {
      setAuthLoading(false)
    }
  }

  const handleSendOtp = async (e) => {
    e.preventDefault()
    if (!/^\d{10}$/.test(contact)) {
      setAuthError(t.wrongNumberDesc)
      setPhonePopupOpen(true)
      return
    }
    setAuthLoading(true)
    setAuthError('')
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', contact, role }),
      })
      const data = await res.json()
      if (!res.ok) {
        setAuthError(data.error || 'OTP पाठवता आला नाही.')
        return
      }
      setStep('otp')
    } catch {
      setAuthError('नेटवर्क त्रुटी. कृपया पुन्हा प्रयत्न करा.')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleVerifyOtp = async (e) => {
    e.preventDefault()
    setAuthLoading(true)
    setAuthError('')
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', contact, otp, role }),
      })
      const data = await res.json()
      if (!res.ok) {
        setAuthError(data.error || 'चुकीचा OTP.')
        return
      }
      if (data.worker) {
        localStorage.setItem('seva_worker', JSON.stringify(data.worker))
      }
      router.push('/transition')
    } catch {
      setAuthError('पडताळणी करताना त्रुटी आली.')
    } finally {
      setAuthLoading(false)
    }
  }

  return (
    <>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap" rel="stylesheet" />
      <link rel="stylesheet" href="/vitalis-styles.css" />
      <link rel="stylesheet" href="/vitalis-animations.css" />

      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <symbol id="i-pulse" viewBox="0 0 32 32">
            <path d="M16 27S4 20 4 11.5A6 6 0 0 1 16 9a6 6 0 0 1 12 2.500C28 20 16 27 16 27z" />
            <path d="M7 16h5l2-4 3 8 2-4h6" />
          </symbol>
          <symbol id="i-calendar" viewBox="0 0 32 32">
            <rect x="4" y="6" width="22" height="20" rx="3" />
            <path d="M9 3v6M21 3v6M4 12h22M9 17h6M9 21h4" />
            <circle cx="23" cy="23" r="6" fill="#fff" />
            <path d="m20.500 23 2 2 3.500-4" />
          </symbol>
          <symbol id="i-phone" viewBox="0 0 32 32">
            <path d="M7 5h5l2 7-3 2c2 4 4 6 8 8l2-3 7 2v5c0 2-2 3-4 3C13 28 4 19 4 8c0-2 1-3 3-3z" />
            <path d="M19 5a9 9 0 0 1 8 8M19 10a4 4 0 0 1 3 3" />
          </symbol>
          <symbol id="i-note" viewBox="0 0 32 32">
            <rect x="5" y="6" width="18" height="22" rx="3" />
            <path d="M10 4h8v5h-8zM10 15h8M10 20h5" />
            <path d="m18 25 1-4 8-8 3 3-8 8z" fill="#fff" />
          </symbol>
          <symbol id="i-clip" viewBox="0 0 32 32">
            <rect x="5" y="6" width="19" height="23" rx="3" />
            <path d="M10 3h9v6h-9zM10 15h9M10 20h9M10 25h5" />
            <path d="m20 25 8-9 3 3-8 8h-3z" fill="#fff" />
          </symbol>
          <symbol id="i-pharmacy" viewBox="0 0 32 32">
            <rect x="4" y="5" width="21" height="21" rx="4" />
            <path d="M14.500 5v21M4 15.500h21" />
            <circle cx="23" cy="23" r="7" fill="#fff" />
            <path d="M23 19.500v7M19.500 23h7" />
          </symbol>
          <symbol id="i-pill" viewBox="0 0 32 32">
            <path d="M6 17 17 6a6.400 6.400 0 0 1 9 9L15 26a6.400 6.400 0 0 1-9-9zM11.500 11.500l9 9" />
          </symbol>
          <linearGradient id="teal" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#9ad8d6" />
            <stop offset=".55" stopColor="#4fadae" />
            <stop offset="1" stopColor="#2d8a8f" />
          </linearGradient>
          <linearGradient id="tealSoft" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#b9e5e3" />
            <stop offset="1" stopColor="#64bbbb" />
          </linearGradient>
          <radialGradient id="pearl" cx=".35" cy=".28" r=".85">
            <stop stopColor="#fff" />
            <stop offset=".65" stopColor="#f1f9f9" />
            <stop offset="1" stopColor="#bcdcdd" />
          </radialGradient>
        </defs>
      </svg>

      <header className="topbar">
        <a className="brand" href="#home">{t.brandPrefix} <b>{t.brandBold}</b></a>
        <button
          className="menu-toggle"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span /><span />
        </button>
        <nav className={`nav ${menuOpen ? 'open' : ''}`} onClick={(e) => { if (e.target.closest('a, button')) setMenuOpen(false) }}>
          <div className="nav-main" ref={navMainRef}>
            <a className="active" href="#home">{t.navHome}</a>
            <a href="#services">{t.navServices}</a>
            <a href="#reports">{t.navReports}</a>
            <a href="#patients">{t.navHow}</a>
            {/* mobile menu: vertical flag, chakra beside "मुख्यपृष्ठ" → tail ends at "कार्यपद्धती" */}
            <div className="flag-menu" aria-hidden="true">
              <WavingFlag orientation="vertical" />
            </div>
          </div>
          <div className="nav-side" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div
              role="group"
              aria-label="Language Selector"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                padding: '3px',
                borderRadius: '999px',
                background: 'rgba(45, 138, 143, 0.12)',
                border: '1px solid rgba(45, 138, 143, 0.28)',
              }}
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.code
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleLangChange(opt.code)}
                    style={{
                      border: 'none',
                      borderRadius: '999px',
                      padding: '4px 10px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: active ? 'var(--teal)' : 'transparent',
                      color: active ? '#fff' : 'var(--ink)',
                      transition: 'background 0.2s ease, color 0.2s ease',
                    }}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
            <a href="#login" onClick={(e) => { e.preventDefault(); openLoginModal('supervisor') }}>{t.navSupervisor}</a>
            <button className="btn btn-sm" onClick={() => openLoginModal('asha')}>{t.navAsha}</button>
          </div>
        </nav>
      </header>

      <main>
        <div className="hero-track" id="home" ref={trackRef}>
          <section
            className="hero"
            data-scene="0"
            ref={heroRef}
            style={{
              background: 'radial-gradient(circle at 68% 35%, #ffffff 0%, transparent 48%), linear-gradient(125deg, #ffffff 0%, #e4f9ee 48%, #c7f0df 100%)',
            }}
          >
            <i className="blob b1" /><i className="blob b2" /><i className="blob b3" /><i className="blob b4" />
            <div className="flag-hero" aria-hidden="true">
              <WavingFlag />
            </div>
            <button className="prev" aria-label="Previous slide">‹</button>

            <div
              className="copy copy-care"
              style={{
                background: 'rgba(255, 255, 255, 0.74)',
                backdropFilter: 'blur(18px) saturate(1.25)',
                WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
                border: '1px solid rgba(255, 255, 255, 0.88)',
                borderRadius: '26px',
                padding: '28px 30px',
                boxShadow: '0 20px 50px rgba(23, 54, 61, 0.12)',
              }}
            >
              <p className="kicker">{t.heroKicker1}</p>
              <h1>{t.heroTitle1a}<br />{t.heroTitle1b}</h1>
              <p>{t.heroDesc1}</p>
              <button className="btn" onClick={() => openLoginModal('asha')}>{t.heroBtn1}</button>
            </div>

            <div
              className="copy copy-book"
              style={{
                background: 'rgba(255, 255, 255, 0.74)',
                backdropFilter: 'blur(18px) saturate(1.25)',
                WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
                border: '1px solid rgba(255, 255, 255, 0.88)',
                borderRadius: '26px',
                padding: '28px 30px',
                boxShadow: '0 20px 50px rgba(23, 54, 61, 0.12)',
              }}
            >
              <p className="kicker">{t.heroKicker2}</p>
              <h2>{t.heroTitle2a}<br />{t.heroTitle2b}</h2>
              <p>{t.heroDesc2}</p>
              <button className="btn" onClick={() => handleQuickDemoLogin('asha')} disabled={authLoading}>
                {authLoading ? t.demoLoggingIn : t.oneTapDemo}
              </button>
              <button className="btn btn-line" onClick={() => openLoginModal('supervisor')}>{t.supervisorEntry}</button>
            </div>

            <div className="art">
              <div className="layer layer-shield" aria-hidden="true">
                <svg className="shield" viewBox="0 0 200 232">
                  <path d="M100 8C128 28 156 36 184 38V104C184 160 148 196 100 218C52 196 16 160 16 104V38C44 36 72 28 100 8Z" transform="translate(7 6)" fill="#2b7f85" />
                  <path d="M100 8C128 28 156 36 184 38V104C184 160 148 196 100 218C52 196 16 160 16 104V38C44 36 72 28 100 8Z" fill="url(#teal)" />
                  <path d="M100 30C122 45 143 52 164 55V106C164 148 137 177 100 195C63 177 36 148 36 106V55C57 52 78 45 100 30Z" fill="url(#tealSoft)" stroke="#d9f3f2" strokeWidth="2" />
                  <path d="M100 156C60 130 52 112 52 94C52 78 64 68 78 68C88 68 96 74 100 83C104 74 112 68 122 68C136 68 148 78 148 94C148 112 140 130 100 156Z" transform="translate(5 7)" fill="#2f898d" opacity=".35" />
                  <path d="M100 156C60 130 52 112 52 94C52 78 64 68 78 68C88 68 96 74 100 83C104 74 112 68 122 68C136 68 148 78 148 94C148 112 140 130 100 156Z" fill="url(#pearl)" />
                  <ellipse cx="76" cy="86" rx="12" ry="7" fill="#fff" transform="rotate(-35 76 86)" />
                </svg>
                <i className="floor" />
              </div>

              <div className="layer layer-burst" aria-hidden="true">
                <i className="halo" /><i className="ring" /><i className="ring r2" />
                <svg className="obj slab" viewBox="0 0 100 92">
                  <path d="M50 86C13 62 5 46 5 31C5 16 16 6 30 6C40 6 47 12 50 20C53 12 60 6 70 6C84 6 95 16 95 31C95 46 87 62 50 86Z" transform="translate(3 5)" fill="#2b7f85" opacity=".3" />
                  <path d="M50 86C13 62 5 46 5 31C5 16 16 6 30 6C40 6 47 12 50 20C53 12 60 6 70 6C84 6 95 16 95 31C95 46 87 62 50 86Z" fill="url(#teal)" />
                  <path d="M50 74C22 54 15 44 15 32C15 22 22 15 31 15C40 15 46 20 50 27C54 20 60 15 69 15C78 15 85 22 85 32C85 44 78 54 50 74Z" fill="url(#tealSoft)" stroke="#e3f7f6" strokeWidth="1.5" />
                  <path className="beat-line" d="M18 44h15l7-15 10 28 7-13h25" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  <ellipse cx="29" cy="25" rx="9" ry="5" fill="#fff" opacity=".7" transform="rotate(-35 29 25)" />
                </svg>
                <svg className="obj base" viewBox="0 0 300 150">
                  <ellipse cx="150" cy="128" rx="136" ry="18" fill="#2b7f85" opacity=".22" />
                  <path d="M18 80v20c0 17 60 30 132 30s132-13 132-30V80z" fill="url(#teal)" />
                  <path d="M18 80v8c0 17 60 30 132 30s132-13 132-30v-8c0 17-60 30-132 30S18 97 18 80z" fill="#2b7f85" opacity=".25" />
                  <ellipse cx="150" cy="80" rx="132" ry="30" fill="url(#pearl)" />
                  <ellipse cx="150" cy="80" rx="104" ry="22" fill="none" stroke="#8fd3d1" strokeWidth="3" />
                  <ellipse cx="150" cy="80" rx="80" ry="16" fill="#c4efee" opacity=".85" />
                  <ellipse cx="150" cy="80" rx="52" ry="9" fill="#fff" opacity=".9" />
                </svg>
                <svg className="obj steth" viewBox="0 0 120 130" fill="none" strokeLinecap="round">
                  <path d="M28 12C12 18 14 56 28 70C40 82 58 76 66 62C76 44 74 18 60 12" stroke="#50696f" strokeWidth="7" />
                  <path d="M45 77C46 112 80 122 96 98" stroke="#50696f" strokeWidth="7" />
                  <path d="M28 12l10-5M60 12l-10-5" stroke="#9fb4b8" strokeWidth="6" />
                  <circle cx="99" cy="88" r="15" fill="url(#pearl)" stroke="#50696f" strokeWidth="5" />
                  <circle cx="99" cy="88" r="5" fill="#8aa6aa" stroke="none" />
                </svg>
                <svg className="obj cross" viewBox="0 0 100 100">
                  <path d="M36 8h28v28h28v28H64v28H36V64H8V36h28z" transform="translate(5 5)" fill="#2b7f85" stroke="#2b7f85" strokeWidth="8" strokeLinejoin="round" />
                  <path d="M36 8h28v28h28v28H64v28H36V64H8V36h28z" fill="url(#tealSoft)" stroke="url(#tealSoft)" strokeWidth="8" strokeLinejoin="round" />
                </svg>
                <svg className="obj cal" viewBox="0 0 100 96">
                  <rect x="8" y="14" width="86" height="76" rx="10" fill="#9bcbcc" />
                  <rect x="4" y="10" width="86" height="76" rx="10" fill="url(#pearl)" />
                  <path d="M4 20q0-10 10-10h66q10 0 10 10v12H4z" fill="url(#tealSoft)" />
                  <path d="M24 4v14M70 4v14" stroke="#5c8c90" strokeWidth="6" strokeLinecap="round" />
                  <g fill="#a9cfd0"><path d="M16 42h12v10H16zM34 42h12v10H34zM52 42h12v10H52zM16 59h12v10H16zM52 59h12v10H52zM70 59h12v10H70zM16 74h12v6H16zM34 74h12v6H34z" /></g>
                  <path d="M70 42h12v10H70zM34 59h12v10H34z" fill="#e58a8a" />
                </svg>
                <svg className="obj dna" viewBox="0 0 60 150" fill="none" strokeLinecap="round">
                  <path d="M18 22h24M24 38h12M18 56h24M16 70h28M18 94h24M24 112h12M18 130h24" stroke="#8fcfcd" strokeWidth="5" />
                  <path d="M12 6C12 40 48 42 48 75S12 110 12 144" stroke="#3f9a9d" strokeWidth="8" />
                  <path d="M48 6C48 40 12 42 12 75S48 110 48 144" stroke="#6fc0bf" strokeWidth="8" />
                </svg>
                <svg className="obj capsule" viewBox="0 0 100 100">
                  <g transform="rotate(-42 50 50)">
                    <rect x="8" y="32" width="84" height="36" rx="18" fill="url(#pearl)" />
                    <path d="M50 32H26a18 18 0 0 0 0 36h24z" fill="url(#teal)" />
                    <path d="M24 41h50" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" />
                  </g>
                </svg>
                <svg className="obj tablets" viewBox="0 0 90 60">
                  <g transform="rotate(25 30 28)">
                    <rect x="6" y="18" width="50" height="22" rx="11" fill="url(#pearl)" />
                    <path d="M31 18h14a11 11 0 0 1 0 22H31z" fill="#e79a9a" />
                  </g>
                  <circle cx="68" cy="36" r="17" fill="url(#pearl)" stroke="#4fadae" strokeWidth="5" />
                  <path d="M68 27v10l7 4" stroke="#2d8a8f" strokeWidth="3" fill="none" />
                </svg>
                <svg className="obj spark s1" viewBox="0 0 20 20"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff" /></svg>
                <svg className="obj spark s2" viewBox="0 0 20 20"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff" /></svg>
                <svg className="obj spark s3" viewBox="0 0 20 20"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff" /></svg>
                <svg className="obj spark s4" viewBox="0 0 20 20"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff" /></svg>
                <svg className="obj spark s5" viewBox="0 0 20 20"><path d="M10 0C11 7 13 9 20 10C13 11 11 13 10 20C9 13 7 11 0 10C7 9 9 7 10 0Z" fill="#fff" /></svg>
                <i className="obj orb o1" /><i className="obj orb o2" /><i className="obj orb o3" />
              </div>
            </div>

            <div className="layer layer-tiles">
              <svg className="swoosh" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
                <path pathLength="1" d="M60 260C140 450 620 440 860 320S1000 110 840 70" />
              </svg>
              <div className="tiles">
                <a className="tile" style={{ '--i': 0 }} href="#login" onClick={(e) => { e.preventDefault(); openLoginModal('asha') }}>
                  <svg className="ic" aria-hidden="true"><use href="#i-calendar" /></svg>
                  <b>{t.tile1TitleA}<br />{t.tile1TitleB}</b>
                  <small>{t.tile1Sub}</small>
                </a>
                <a className="tile" style={{ '--i': 1 }} href="#reports">
                  <svg className="ic" aria-hidden="true"><use href="#i-pulse" /></svg>
                  <b>{t.tile2TitleA}<br />{t.tile2TitleB}</b>
                  <small>{t.tile2Sub}</small>
                </a>
                <a className="tile" style={{ '--i': 2 }} href="#services">
                  <svg className="ic" aria-hidden="true"><use href="#i-note" /></svg>
                  <b>{t.tile3TitleA}<br />{t.tile3TitleB}</b>
                  <small>{t.tile3Sub}</small>
                </a>
                <a className="tile" style={{ '--i': 3 }} href="#services">
                  <svg className="ic" aria-hidden="true"><use href="#i-clip" /></svg>
                  <b>{t.tile4TitleA}<br />{t.tile4TitleB}</b>
                  <small>{t.tile4Sub}</small>
                </a>
                <a className="tile" style={{ '--i': 4 }} href="#services">
                  <svg className="ic" aria-hidden="true"><use href="#i-pharmacy" /></svg>
                  <b>{t.tile5TitleA}<br />{t.tile5TitleB}</b>
                  <small>{t.tile5Sub}</small>
                </a>
                <a className="tile" style={{ '--i': 5 }} href="#services">
                  <svg className="ic" aria-hidden="true"><use href="#i-pill" /></svg>
                  <b>{t.tile6TitleA}<br />{t.tile6TitleB}</b>
                  <small>{t.tile6Sub}</small>
                </a>
              </div>
            </div>

            <div className="layer layer-doctor">
              <span className="chip chip-phone" aria-hidden="true"><svg className="ic" aria-hidden="true"><use href="#i-phone" /></svg></span>
              <span className="chip chip-plus" aria-hidden="true">✚</span>
              <div className="doc">
                <span className="avatar">
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="60" fill="#dcebec" />
                    <path d="M31 56C28 24 46 11 62 11C80 11 93 26 89 56C91 76 88 90 82 98H38C32 90 29 76 31 56z" fill="#4a3426" />
                    <path d="M16 120c2-30 20-40 44-40s42 10 44 40z" fill="#fff" />
                    <path d="M45 82l15 38 15-38-15-5z" fill="#79aeda" />
                    <path d="M52 66h16v18q-8 8-16 0z" fill="#d39a78" />
                    <ellipse cx="60" cy="50" rx="21" ry="26" fill="#e6b08c" />
                    <path d="M37 52C34 27 47 19 62 19C77 19 87 29 83 52C80 41 74 34 66 31C58 37 46 40 37 52z" fill="#5b4030" />
                    <path d="M44 44q5-3 10 0M66 44q5-3 10 0" stroke="#4a3426" strokeWidth="2" fill="none" strokeLinecap="round" />
                    <g fill="#36494f"><circle cx="49" cy="52" r="2" /><circle cx="71" cy="52" r="2" /></g>
                    <circle cx="44" cy="61" r="4" fill="#e58a8a" opacity=".3" /><circle cx="76" cy="61" r="4" fill="#e58a8a" opacity=".3" />
                    <path d="M51 63q9 8 18 0" stroke="#b8614f" strokeWidth="2.5" fill="none" strokeLinecap="round" />
                  </svg>
                </span>
                <b>{t.docName}</b>
                <small>{t.docSub} <i /> {t.docVerified}</small>
                <button className="btn" onClick={() => handleQuickDemoLogin('asha')}>{t.docBtn}</button>
              </div>
            </div>

            <svg className="ecg" viewBox="0 0 1000 130" preserveAspectRatio="none" aria-hidden="true">
              <path className="ecg-base" d="M0 70H70L85 62L100 74L115 70L130 15L146 112L160 50L172 78L195 70H215L232 58L248 70H400L412 66L424 72L440 24L456 104L470 56L482 74L500 70H540L556 60L570 70H1000" />
              <path className="ecg-glow" pathLength="1" d="M0 70H70L85 62L100 74L115 70L130 15L146 112L160 50L172 78L195 70H215L232 58L248 70H400L412 66L424 72L440 24L456 104L470 56L482 74L500 70H540L556 60L570 70H1000" />
            </svg>

            <div className="quick">
              <a className="more" href="#services" aria-label="Scroll to services">⌄</a>
              <a href="#asha" onClick={(e) => { e.preventDefault(); handleQuickDemoLogin('asha') }}>
                <svg className="ic" aria-hidden="true"><use href="#i-pulse" /></svg>
                <b>{t.quick1Title}</b>
                <small>{t.quick1Sub}</small>
              </a>
              <a href="#supervisor" onClick={(e) => { e.preventDefault(); handleQuickDemoLogin('supervisor') }}>
                <svg className="ic" aria-hidden="true"><use href="#i-calendar" /></svg>
                <b>{t.quick2Title}</b>
                <small>{t.quick2Sub}</small>
              </a>
              <a href="#reports">
                <svg className="ic" aria-hidden="true"><use href="#i-pill" /></svg>
                <b>{t.quick3Title}</b>
                <small>{t.quick3Sub}</small>
              </a>
            </div>

            <div className="controls">
              {[0, 1, 2, 3].map((idx) => (
                <button
                  key={idx}
                  ref={(el) => { dotRefs.current[idx] = el }}
                  className="dot"
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          </section>
        </div>

        <section className="section" id="services">
          <p className="kicker">{t.servicesKicker}</p>
          <h2>{t.servicesTitle}</h2>
          <div className="grid">
            <a className="tile" style={{ '--i': 0 }} href="#login" onClick={(e) => { e.preventDefault(); openLoginModal('asha') }}>
              <svg className="ic" aria-hidden="true"><use href="#i-calendar" /></svg>
              <b>{t.srv1TitleA}<br />{t.srv1TitleB}</b>
              <small>{t.srv1Sub}</small>
            </a>
            <a className="tile" style={{ '--i': 1 }} href="#reports">
              <svg className="ic" aria-hidden="true"><use href="#i-pulse" /></svg>
              <b>{t.srv2TitleA}<br />{t.srv2TitleB}</b>
              <small>{t.srv2Sub}</small>
            </a>
            <a className="tile" style={{ '--i': 2 }} href="#patients">
              <svg className="ic" aria-hidden="true"><use href="#i-note" /></svg>
              <b>{t.srv3TitleA}<br />{t.srv3TitleB}</b>
              <small>{t.srv3Sub}</small>
            </a>
            <a className="tile" style={{ '--i': 3 }} href="#patients">
              <svg className="ic" aria-hidden="true"><use href="#i-clip" /></svg>
              <b>{t.srv4TitleA}<br />{t.srv4TitleB}</b>
              <small>{t.srv4Sub}</small>
            </a>
            <a className="tile" style={{ '--i': 4 }} href="#patients">
              <svg className="ic" aria-hidden="true"><use href="#i-pharmacy" /></svg>
              <b>{t.srv5TitleA}<br />{t.srv5TitleB}</b>
              <small>{t.srv5Sub}</small>
            </a>
            <a className="tile" style={{ '--i': 5 }} href="#patients">
              <svg className="ic" aria-hidden="true"><use href="#i-pill" /></svg>
              <b>{t.srv6TitleA}<br />{t.srv6TitleB}</b>
              <small>{t.srv6Sub}</small>
            </a>
          </div>
        </section>

        <section className="section tint" id="reports">
          <p className="kicker">{t.reportsKicker}</p>
          <h2>{t.reportsTitle}</h2>
          <p className="lead">{t.reportsLead}</p>
        </section>

        <section className="section" id="patients">
          <p className="kicker">{t.howKicker}</p>
          <h2>{t.howTitle}</h2>
          <ol className="steps">
            <li><b>{t.step1Title}</b>{t.step1Desc}</li>
            <li><b>{t.step2Title}</b>{t.step2Desc}</li>
            <li><b>{t.step3Title}</b>{t.step3Desc}</li>
          </ol>
        </section>

        <section className="cta" id="book">
          <h2>{t.ctaTitle}</h2>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-white" onClick={() => handleQuickDemoLogin('asha')}>{t.ctaAsha}</button>
            <button className="btn btn-line" style={{ color: '#fff', borderColor: '#fff' }} onClick={() => openLoginModal('supervisor')}>{t.ctaSup}</button>
          </div>
        </section>
      </main>

      <footer>
        <span className="brand">{t.brandPrefix} <b>{t.brandBold}</b></span>
        <span>{t.footerText}</span>
      </footer>

      <button
        className="chat"
        aria-label="आरोग्य मित्र मदत"
        onClick={() => showToast(t.chatToast)}
      >
        <svg viewBox="0 0 24 24"><path d="M4 4h16v13H10l-6 4z" /></svg>
      </button>

      <div className={`toast ${toastShow ? 'show' : ''}`} role="status">{toastMsg}</div>

      {/* Real Seva Health OTP + Demo Login Modal */}
      {loginOpen && (
        <div
          onClick={() => setLoginOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(15, 39, 45, 0.52)',
            backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '420px', background: '#fff', borderRadius: '22px',
              padding: '28px', boxShadow: '0 24px 60px rgba(23, 54, 61, 0.25)', color: 'var(--ink)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ fontSize: '18px', fontWeight: 600 }}>{t.loginTitle}</div>
              <button onClick={() => setLoginOpen(false)} style={{ fontSize: '20px', color: 'var(--muted)' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px' }}>
              <button
                type="button"
                onClick={() => { setRole('asha'); setContact(''); setStep('input') }}
                style={{
                  padding: '9px 10px', borderRadius: '10px', fontSize: '13px', fontWeight: 600,
                  background: role === 'asha' ? 'var(--teal)' : 'var(--pale)',
                  color: role === 'asha' ? '#fff' : 'var(--ink)',
                }}
              >
                {t.roleAsha}
              </button>
              <button
                type="button"
                onClick={() => { setRole('anganwadi'); setContact(''); setStep('input') }}
                style={{
                  padding: '9px 10px', borderRadius: '10px', fontSize: '13px', fontWeight: 600,
                  background: role === 'anganwadi' ? 'var(--teal)' : 'var(--pale)',
                  color: role === 'anganwadi' ? '#fff' : 'var(--ink)',
                }}
              >
                {t.roleAnganwadi}
              </button>
              <button
                type="button"
                onClick={() => { setRole('patient'); setContact(''); setStep('input') }}
                style={{
                  padding: '9px 10px', borderRadius: '10px', fontSize: '13px', fontWeight: 600,
                  background: role === 'patient' ? 'var(--teal)' : 'var(--pale)',
                  color: role === 'patient' ? '#fff' : 'var(--ink)',
                }}
              >
                {t.rolePatient}
              </button>
              <button
                type="button"
                onClick={() => { setRole('supervisor'); setContact(''); setStep('input') }}
                style={{
                  padding: '9px 10px', borderRadius: '10px', fontSize: '13px', fontWeight: 600,
                  background: role === 'supervisor' ? 'var(--teal)' : 'var(--pale)',
                  color: role === 'supervisor' ? '#fff' : 'var(--ink)',
                }}
              >
                {t.roleSup}
              </button>
            </div>

            {authError && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: '10px', fontSize: '13px', marginBottom: '12px' }}>
                {authError}
              </div>
            )}

            {step === 'input' ? (
              <form onSubmit={handleSendOtp} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label style={{ fontSize: '13px', color: 'var(--muted)' }}>{t.phoneLabel}</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={contact}
                  onChange={(e) => setContact(e.target.value.replace(/\D/g, ''))}
                  placeholder={t.phonePlaceholder}
                  style={{ padding: '11px 14px', borderRadius: '12px', border: '1.5px solid #cbd5e1', fontSize: '14px', letterSpacing: '0.06em' }}
                />
                <button type="submit" className="btn" disabled={authLoading} style={{ width: '100%', textAlign: 'center' }}>
                  {authLoading ? t.sendingOtpBtn : t.sendOtpBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickDemoLogin(role)}
                  className="btn btn-line"
                  disabled={authLoading}
                  style={{ width: '100%', textAlign: 'center' }}
                >
                  {t.demoRoleBtnPrefix} ({role === 'supervisor' ? t.demoSupName : role === 'anganwadi' ? t.demoAnganwadiName : role === 'patient' ? t.demoPatientName : t.demoAshaName})
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label style={{ fontSize: '13px', color: 'var(--muted)' }}>{t.otpLabel}</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  required
                  style={{ padding: '11px 14px', borderRadius: '12px', border: '1.5px solid #cbd5e1', fontSize: '16px', letterSpacing: '0.2em' }}
                />
                <button type="submit" className="btn" disabled={authLoading} style={{ width: '100%', textAlign: 'center' }}>
                  {authLoading ? t.verifyingBtn : t.verifyBtn}
                </button>
                <button type="button" onClick={() => setStep('input')} style={{ fontSize: '13px', color: 'var(--muted)' }}>
                  {t.changePhoneBtn}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Invalid Phone Number Pop-up */}
      {phonePopupOpen && (
        <div
          onClick={() => setPhonePopupOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(15, 39, 45, 0.58)',
            backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '360px', background: '#fff', borderRadius: '20px',
              padding: '24px', boxShadow: '0 24px 60px rgba(23, 54, 61, 0.3)', textAlign: 'center', color: 'var(--ink)',
            }}
          >
            <div style={{ width: '48px', height: '48px', margin: '0 auto 12px', borderRadius: '50%', background: '#fef2f2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px', fontWeight: 700 }}>
              !
            </div>
            <div style={{ fontSize: '17px', fontWeight: 600, marginBottom: '6px' }}>{t.wrongNumberTitle}</div>
            <div style={{ fontSize: '13.5px', color: 'var(--muted)', marginBottom: '18px' }}>
              {t.wrongNumberDesc}
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => setPhonePopupOpen(false)}
              style={{ width: '100%', textAlign: 'center' }}
            >
              {t.okBtn}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
