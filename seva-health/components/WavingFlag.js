'use client'
import { useEffect, useRef } from 'react'

/**
 * WavingFlag — draws the tricolour ribbon photo as realistic, rippling cloth.
 *
 * How it works: the cut-out photo is sliced into thin vertical strips and each
 * strip is shifted up/down by a travelling sine wave (plus a smaller second
 * harmonic). The chakra end is "pinned" (tiny amplitude) and the wave grows
 * toward the free end, like real fabric. Strips are lightly shaded by the wave
 * slope so the folds catch the light.
 *
 * orientation="horizontal" → chakra on the left, flag flows right (desktop nav)
 * orientation="vertical"   → rotated 90°: chakra on top, flag flows downward
 *                            (used beside the stacked mobile menu)
 *
 * The component fills its parent: size it with CSS (width for horizontal,
 * height for vertical). Its own aspect-ratio does the rest.
 */

export const FLAG_SRC = '/images/india-flag-ribbon.webp'
const ART_W = 1200
const ART_H = 413
const PAD = 0.1 // extra room above/below (fraction of ribbon height) for the wave to travel
const BOX_RATIO = ART_W / (ART_H * (1 + PAD * 2)) // canvas width / height (horizontal)

const AMPLITUDE = 0.085 // wave height as a fraction of ribbon height
const SPEED = 1 // global speed multiplier
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// displacement of the cloth at position u (0 = pole/chakra end, 1 = free end)
function wave(u, t) {
  const env = smooth(0.0, 0.42, u) * (0.35 + 0.65 * u)
  const a = Math.sin(u * Math.PI * 2 * 1.15 - t * 1.9)
  const b = Math.sin(u * Math.PI * 2 * 2.45 - t * 3.1 + 1.3)
  return env * (a + 0.42 * b) / 1.42
}

export default function WavingFlag({ orientation = 'horizontal', className = '' }) {
  const rootRef = useRef(null)
  const canvasRef = useRef(null)
  const vertical = orientation === 'vertical'

  useEffect(() => {
    const root = rootRef.current
    const canvas = canvasRef.current
    if (!root || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let img = null
    let raf = 0
    let visible = false
    let disposed = false
    let cssW = 0
    let cssH = 0
    let dpr = 1
    const t0 = performance.now()

    const resize = () => {
      cssW = root.clientWidth
      cssH = root.clientHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(cssW * dpr))
      canvas.height = Math.max(1, Math.round(cssH * dpr))
      draw(currentTime())
    }

    const currentTime = () => (reduceMotion.matches ? 0.9 : ((performance.now() - t0) / 1000) * SPEED)

    const draw = (t) => {
      if (!img || !cssW || !cssH) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // work in "logical" coordinates where the flag always runs left → right
      let LW = cssW
      let LH = cssH
      if (vertical) {
        LW = cssH
        LH = cssW
        ctx.translate(cssW, 0)
        ctx.rotate(Math.PI / 2)
      }

      const dh = LW / (ART_W / ART_H) // drawn ribbon height
      const baseY = (LH - dh) / 2
      const amp = dh * AMPLITUDE
      const n = Math.max(48, Math.min(170, Math.round(LW / 2.5)))
      const sliceW = LW / n
      const srcW = ART_W / n
      const bleed = 1.1 // tiny overlap so no hairline seams appear between strips

      const shades = new Array(n)
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n
        const dy = amp * wave(u, t)
        // slope of the cloth here → drives light/shade
        const du = 1 / n
        const slope = (amp * (wave(Math.min(1, u + du), t) - wave(Math.max(0, u - du), t))) / (2 * du * LW)
        // slight perspective: crests look a touch taller
        const tall = 1 + 0.05 * smooth(0, 0.4, u) * Math.sin(u * Math.PI * 2 * 1.15 - t * 1.9 + 0.9)
        const h = dh * tall
        const y = baseY + dy - (h - dh) / 2
        const x = i * sliceW
        ctx.drawImage(img, i * srcW, 0, srcW + (srcW * bleed) / sliceW, ART_H, x, y, sliceW + bleed, h)
        shades[i] = Math.max(-1, Math.min(1, slope * 4.2))
      }

      // second pass: smooth light/shade gradients across the whole flag, applied
      // only where ribbon pixels exist (source-atop) — no visible strip edges
      ctx.globalCompositeOperation = 'source-atop'
      const light = ctx.createLinearGradient(0, 0, LW, 0)
      const dark = ctx.createLinearGradient(0, 0, LW, 0)
      for (let i = 0; i < n; i++) {
        const pos = (i + 0.5) / n
        const s = shades[i]
        light.addColorStop(pos, `rgba(255,255,255,${(Math.max(s, 0) * 0.2).toFixed(3)})`)
        dark.addColorStop(pos, `rgba(8,20,10,${(Math.max(-s, 0) * 0.24).toFixed(3)})`)
      }
      ctx.fillStyle = light
      ctx.fillRect(0, 0, LW, LH)
      ctx.fillStyle = dark
      ctx.fillRect(0, 0, LW, LH)
      ctx.globalCompositeOperation = 'source-over'
    }

    const loop = () => {
      raf = 0
      if (disposed || !visible || reduceMotion.matches) return
      draw(currentTime())
      raf = requestAnimationFrame(loop)
    }
    const kick = () => {
      if (!raf && visible && !disposed) raf = requestAnimationFrame(loop)
    }

    const ro = new ResizeObserver(resize)
    ro.observe(root)

    // only animate while on screen (also skips the hidden mobile/desktop twin)
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        if (visible) kick()
      },
      { threshold: 0 }
    )
    io.observe(root)

    const onMotionChange = () => {
      if (reduceMotion.matches) {
        draw(currentTime())
      } else {
        kick()
      }
    }
    reduceMotion.addEventListener?.('change', onMotionChange)

    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      if (disposed) return
      img = image
      resize()
      kick()
    }
    image.src = FLAG_SRC

    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      reduceMotion.removeEventListener?.('change', onMotionChange)
    }
  }, [vertical])

  return (
    <div
      ref={rootRef}
      className={`waving-flag ${className}`}
      aria-hidden="true"
      style={
        vertical
          ? { height: '100%', aspectRatio: `${1 / BOX_RATIO}` }
          : { width: '100%', aspectRatio: `${BOX_RATIO}` }
      }
    >
      <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  )
}
