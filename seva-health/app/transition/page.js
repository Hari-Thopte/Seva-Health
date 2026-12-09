'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

export default function TransitionLoadingPage() {
  const router = useRouter()
  const [stage, setStage] = useState('ecg') // 'ecg' -> 'morph' -> 'ready'
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const t1 = setTimeout(() => setStage('morph'), 950)
    const t2 = setTimeout(() => setStage('ready'), 1350)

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
      router.replace('/spatial')
    }, 2800)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(tDone)
      clearInterval(progInterval)
    }
  }, [router])

  return (
    <div className="trans-root">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700&display=swap');

        .trans-root {
          position: fixed;
          inset: 0;
          background: radial-gradient(circle at 50% 42%, #135c4f 0%, #09332c 55%, #041c18 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          font-family: 'Manrope', 'Noto Sans Devanagari', system-ui, sans-serif;
          color: #fff;
          overflow: hidden;
          user-select: none;
        }

        .trans-glow {
          position: absolute;
          width: 420px;
          height: 420px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(126, 232, 208, 0.22) 0%, transparent 70%);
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
            linear-gradient(to right, rgba(142, 240, 214, 0.045) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(142, 240, 214, 0.045) 1px, transparent 1px);
          background-size: 32px 32px;
          mask-image: radial-gradient(circle at 50% 45%, black 15%, transparent 72%);
          pointer-events: none;
          transition: opacity 0.6s ease;
        }

        /* Stage 1: ECG Heartbeat Wave */
        .ecg-wrap {
          position: absolute;
          width: 100%;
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
          animation: ecgDraw 1.05s cubic-bezier(.22, 1, .36, 1) forwards;
          filter: drop-shadow(0 0 10px rgba(142, 240, 214, 0.9));
        }
        .ecg-glow-path {
          stroke-dasharray: 640;
          stroke-dashoffset: 640;
          animation: ecgDraw 1.05s cubic-bezier(.22, 1, .36, 1) forwards;
          filter: blur(6px);
          opacity: 0.7;
        }
        @keyframes ecgDraw {
          0% { stroke-dashoffset: 640; }
          100% { stroke-dashoffset: 0; }
        }

        /* Stage 2: Circular Glass Heart Emblem */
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
          width: 96px;
          height: 96px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.14);
          border: 1.5px solid rgba(255, 255, 255, 0.34);
          backdrop-filter: blur(18px);
          box-shadow: 0 0 40px rgba(126, 232, 208, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          animation: ringPulse 1.6s ease-in-out infinite;
        }
        @keyframes ringPulse {
          0%, 100% { box-shadow: 0 0 32px rgba(126, 232, 208, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.35); }
          50% { box-shadow: 0 0 56px rgba(142, 240, 214, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.5); }
        }
        .pulse-wave {
          position: absolute;
          inset: -2px;
          border-radius: 50%;
          border: 2px solid rgba(142, 240, 214, 0.65);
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

        /* Brand Reveal */
        .brand-text {
          margin-top: 22px;
          text-align: center;
          opacity: 0;
          transform: translateY(14px);
          transition: opacity 0.55s ease 0.12s, transform 0.55s cubic-bezier(.16, 1, .3, 1) 0.12s;
        }
        .brand-text.show {
          opacity: 1;
          transform: translateY(0);
        }

        /* Bottom Progress */
        .progress-footer {
          position: fixed;
          bottom: 54px;
          width: 240px;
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
          background: rgba(255, 255, 255, 0.18);
          overflow: hidden;
        }
        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #e3fbb0 0%, #8ef0d6 50%, #3cc4b4 100%);
          border-radius: 999px;
          transition: width 0.12s linear;
        }
      `}</style>

      <div className="ecg-grid" style={{ opacity: stage === 'ecg' ? 1 : 0.25 }} />
      <div className="trans-glow" />

      <div className="center-stage">
        {/* ECG Pulse Wave */}
        <div className={`ecg-wrap ${stage !== 'ecg' ? 'hide' : ''}`}>
          <svg width="360" height="110" viewBox="0 0 360 110" fill="none">
            <defs>
              <linearGradient id="ecgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3cc4b4" stopOpacity="0.3" />
                <stop offset="50%" stopColor="#8ef0d6" />
                <stop offset="85%" stopColor="#e3fbb0" />
                <stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
              <radialGradient id="sparkGlow">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="45%" stopColor="#8ef0d6" />
                <stop offset="100%" stopColor="#8ef0d6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <path
              id="ecgWaveTrack"
              className="ecg-glow-path"
              d="M 0 58 L 95 58 L 112 58 L 122 36 L 134 78 L 148 16 L 164 94 L 178 46 L 190 58 L 230 58 L 240 44 L 250 70 L 260 58 L 360 58"
              stroke="url(#ecgGrad)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              className="ecg-path"
              d="M 0 58 L 95 58 L 112 58 L 122 36 L 134 78 L 148 16 L 164 94 L 178 46 L 190 58 L 230 58 L 240 44 L 250 70 L 260 58 L 360 58"
              stroke="url(#ecgGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle r="10" fill="url(#sparkGlow)">
              <animateMotion dur="1.05s" fill="freeze" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.22 1 0.36 1">
                <mpath href="#ecgWaveTrack" />
              </animateMotion>
            </circle>
          </svg>
        </div>

        {/* Circular Glass Heart Emblem + Brand */}
        <div className={`emblem-wrap ${stage !== 'ecg' ? 'show' : ''}`}>
          <div className="glass-ring">
            <span className="pulse-wave" />
            <span className="pulse-wave delay" />
            <div className="heart-tile">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#ef4444">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </div>
          </div>

          <div className={`brand-text ${stage === 'ready' ? 'show' : ''}`}>
            <div style={{ fontSize: '30px', fontWeight: 700, letterSpacing: '-0.02em' }}>सेवा आरोग्य</div>
            <div style={{ fontSize: '13.5px', color: 'rgba(255, 255, 255, 0.72)', marginTop: '4px' }}>
              आरोग्य सेवा आपल्या दारी · Care that comes to you
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Progress Bar */}
      <div className={`progress-footer ${stage !== 'ecg' ? 'show' : ''}`}>
        <div style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.72)', fontWeight: 500 }}>
          तुमचा आरोग्य डॅशबोर्ड तयार होत आहे...
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  )
}
