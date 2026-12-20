'use client'
import { useEffect, useRef, useState } from 'react'

export default function SevaLoader({ onComplete }) {
  const pathRef = useRef(null)
  const dotRef = useRef(null)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
  const [stage, setStage] = useState('ecg') // 'ecg' -> 'morph' -> 'ready'
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let rafId = null
    const startTime = performance.now()
    const ecgDuration = 1150

    const animateEcg = (now) => {
      const elapsed = now - startTime
      const rawT = Math.min(1, elapsed / ecgDuration)
      // Ease out cubic
      const t = 1 - Math.pow(1 - rawT, 3)

      const pathEl = pathRef.current
      const dotEl = dotRef.current
      if (pathEl) {
        const totalLen = pathEl.getTotalLength()
        pathEl.style.strokeDasharray = `${totalLen}`
        pathEl.style.strokeDashoffset = `${totalLen * (1 - t)}`
        if (dotEl) {
          const pt = pathEl.getPointAtLength(totalLen * t)
          dotEl.setAttribute('cx', String(pt.x))
          dotEl.setAttribute('cy', String(pt.y))
          dotEl.setAttribute('opacity', '1')
        }
      }

      if (rawT < 1) {
        rafId = requestAnimationFrame(animateEcg)
      }
    }

    rafId = requestAnimationFrame(animateEcg)

    const t1 = setTimeout(() => setStage('morph'), 1450)
    const t2 = setTimeout(() => setStage('ready'), 1850)

    const progInterval = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          clearInterval(progInterval)
          return 100
        }
        return Math.min(100, p + 4)
      })
    }, 90)

    const tDone = setTimeout(() => {
      onCompleteRef.current?.()
    }, 3050)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(tDone)
      clearInterval(progInterval)
    }
  }, [])

  return (
    <div className="trans-root">
      <style>{`
        .trans-root {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: radial-gradient(circle at 50% 42%, rgba(132, 160, 122, 0.48) 0%, rgba(82, 112, 88, 0.72) 55%, rgba(24, 46, 39, 0.96) 100%), #52684f;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          font-family: 'Inter', 'Noto Sans Devanagari', sans-serif;
          color: #ffffff;
          overflow: hidden;
          user-select: none;
        }

        .trans-root::before {
          content: '';
          position: absolute;
          inset: 0;
          background: url('/images/loading-bg.jpg') center top / contain no-repeat;
          opacity: 0.58;
          filter: saturate(0.92);
          -webkit-mask-image: linear-gradient(to right, transparent 0%, black 16%, black 84%, transparent 100%);
          mask-image: linear-gradient(to right, transparent 0%, black 16%, black 84%, transparent 100%);
          pointer-events: none;
        }
        .trans-root > :not(style) { z-index: 1; }
        .trans-glow {
          position: absolute;
          width: 420px;
          height: 420px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(227, 251, 176, 0.2) 0%, transparent 70%);
          filter: blur(30px);
          pointer-events: none;
        }

        .center-stage {
          position: relative;
          width: 100%;
          max-width: 520px;
          height: 220px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .ecg-grid {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(to right, rgba(255, 255, 255, 0.075) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.075) 1px, transparent 1px);
          background-size: 36px 36px;
          mask-image: radial-gradient(circle at 50% 45%, black 15%, transparent 72%);
          pointer-events: none;
          transition: opacity 0.6s ease;
        }

        .ecg-wrap {
          position: absolute;
          padding: 14px 28px;
          border-radius: 22px;
          background: rgba(8, 22, 19, 0.68);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(142, 240, 214, 0.28);
          box-shadow: 0 14px 40px rgba(0, 0, 0, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: opacity 0.45s ease, transform 0.55s cubic-bezier(.16, 1, .3, 1);
        }
        .ecg-wrap.hide {
          opacity: 0;
          transform: scale(0.25);
        }
        .ecg-path {
          stroke-dasharray: 640;
          stroke-dashoffset: 640;
          filter: drop-shadow(0 0 12px rgba(142, 240, 214, 0.95)) drop-shadow(0 0 4px rgba(255, 255, 255, 0.7));
        }

        .emblem-wrap {
          display: flex;
          flex-direction: column;
          align-items: center;
          opacity: 0;
          transform: scale(0.6);
          transition: opacity 0.5s ease, transform 0.65s cubic-bezier(.34, 1.56, .64, 1);
        }
        .emblem-wrap.show {
          opacity: 1;
          transform: scale(1);
        }

        .glass-ring {
          position: relative;
          width: 108px;
          height: 108px;
          border-radius: 50%;
          background: radial-gradient(circle at 30% 30%, rgba(16, 48, 42, 0.85), rgba(8, 22, 19, 0.78));
          backdrop-filter: blur(10px);
          border: 1.5px solid rgba(142, 240, 214, 0.45);
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45), 0 0 40px rgba(142, 240, 214, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          animation: ringBreath 2.2s ease-in-out infinite;
        }
        @keyframes ringBreath {
          0%, 100% { box-shadow: 0 0 32px rgba(142, 240, 214, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.8); }
          50% { box-shadow: 0 0 56px rgba(142, 240, 214, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.95); }
        }
        .pulse-wave {
          position: absolute;
          inset: -2px;
          border-radius: 50%;
          border: 2px solid rgba(255, 255, 255, 0.42);
          pointer-events: none;
          animation: pulseRipple 1.8s cubic-bezier(.16, 1, .3, 1) infinite;
        }
        .pulse-wave.delay {
          animation-delay: 0.9s;
        }
        @keyframes pulseRipple {
          0% { transform: scale(1); opacity: 0.75; }
          100% { transform: scale(2.15); opacity: 0; }
        }

        .heart-tile {
          width: 52px;
          height: 52px;
          border-radius: 16px;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
          animation: heartBeat 1.3s ease-in-out infinite;
        }
        @keyframes heartBeat {
          0%, 100% { transform: scale(1); }
          25% { transform: scale(1.08); }
          45% { transform: scale(0.98); }
          65% { transform: scale(1.05); }
        }

        .brand-text {
          margin-top: 22px;
          text-align: center;
          padding: 12px 24px;
          border-radius: 16px;
          background: rgba(10, 26, 22, 0.62);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
          opacity: 0;
          transform: translateY(14px);
          transition: opacity 0.55s ease 0.12s, transform 0.55s cubic-bezier(.16, 1, .3, 1) 0.12s;
        }
        .brand-text.show {
          opacity: 1;
          transform: translateY(0);
        }

        .progress-footer {
          position: fixed;
          bottom: 44px;
          width: 280px;
          padding: 10px 18px;
          border-radius: 14px;
          background: rgba(10, 26, 22, 0.62);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(255, 255, 255, 0.14);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          opacity: 0;
          transition: opacity 0.5s ease 0.2s;
        }
        .progress-footer.show {
          opacity: 1;
        }
        .progress-track {
          width: 100%;
          height: 3.5px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.22);
          overflow: hidden;
        }
        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #8ef0d6 0%, #3cc4b4 55%, #8ef0d6 100%);
          border-radius: 999px;
          transition: width 0.12s linear;
        }
      `}</style>

      <div className="ecg-grid" style={{ opacity: stage === 'ecg' ? 1 : 0.25 }} />
      <div className="trans-glow" />

      <div className="center-stage">
        {/* Stage 1: ECG Pulse Wave (always plays first) */}
        <div className={`ecg-wrap ${stage !== 'ecg' ? 'hide' : ''}`}>
          <svg width="360" height="110" viewBox="0 0 360 110" fill="none" style={{ overflow: 'visible' }}>
            <defs>
              <linearGradient id="sevaEcgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#8ef0d6" stopOpacity="0.35" />
                <stop offset="50%" stopColor="#3cc4b4" />
                <stop offset="85%" stopColor="#8ef0d6" />
                <stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
              <radialGradient id="sevaSparkGlow">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="45%" stopColor="#3cc4b4" />
                <stop offset="100%" stopColor="#3cc4b4" stopOpacity="0" />
              </radialGradient>
            </defs>
            <path
              ref={pathRef}
              className="ecg-path"
              d="M 12 58 L 95 58 L 112 58 L 122 36 L 134 78 L 148 16 L 164 94 L 178 46 L 190 58 L 230 58 L 240 44 L 250 70 L 260 58 L 348 58"
              stroke="url(#sevaEcgGrad)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle ref={dotRef} cx="12" cy="58" r="10" fill="url(#sevaSparkGlow)" opacity="0" />
          </svg>
        </div>

        {/* Stage 2: Circular Glass Heart Emblem + Brand */}
        <div className={`emblem-wrap ${stage !== 'ecg' ? 'show' : ''}`}>
          <div className="glass-ring">
            <span className="pulse-wave" />
            <span className="pulse-wave delay" />
            <div className="heart-tile">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#8ef0d6">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </div>
          </div>

          <div className={`brand-text ${stage === 'ready' ? 'show' : ''}`}>
            <div style={{ fontSize: '30px', fontWeight: 700, letterSpacing: '-0.02em', color: '#ffffff', textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>सेवा आरोग्य</div>
            <div style={{ fontSize: '13.5px', color: 'rgba(232, 250, 243, 0.92)', marginTop: '4px', fontWeight: 500 }}>
              आरोग्य सेवा आपल्या दारी · Care that comes to you
            </div>
          </div>
        </div>
      </div>

      <div className={`progress-footer ${stage !== 'ecg' ? 'show' : ''}`}>
        <div style={{ fontSize: '12.5px', color: 'rgba(232, 250, 243, 0.95)', fontWeight: 500 }}>
          तुमचा आरोग्य डॅशबोर्ड तयार होत आहे...
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  )
}
