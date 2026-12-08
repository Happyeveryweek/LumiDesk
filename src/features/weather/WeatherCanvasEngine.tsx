import { useEffect, useRef } from 'react'
import { useVisual } from '../../stores/runtime'
import { particleColors } from '../../theme/particles'
import type { Scene } from '../../theme/weatherQuotes'

const TAU = 2 * Math.PI
const FRAME_MS = 1000 / 60
const counts: Record<Scene, number> = { rain: 64, snow: 70, sunny: 24, mist: 6, storm: 95, starry: 78 }
const intensity = { soft: 0.55, normal: 1, rich: 1.55 }
const wrap = (value: number, size: number) => ((value % size) + size) % size

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, alpha: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width, height)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, `rgba(${color},${alpha})`)
  gradient.addColorStop(1, `rgba(${color},0)`)
  ctx.fillStyle = gradient
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function createWeatherLoop(canvas: HTMLCanvasElement, scene: Scene, strength: number, mini: boolean) {
  const context = canvas.getContext('2d')
  if (!context) return
  const ctx: CanvasRenderingContext2D = context
  let width = 1
  let height = 1
  const resize = () => {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }
  const color = particleColors[scene].join(',')
  const particles = Array.from({ length: Math.ceil(counts[scene] * strength * (mini ? 0.48 : 1)) }, () => ({
    x: Math.random(), y: Math.random(), size: Math.random(), phase: Math.random() * TAU,
  }))
  let frame: number | undefined
  let previous = 0
  let elapsed = 0
  let nextFrame: number | undefined
  function draw(time: number) {
    frame = requestAnimationFrame(draw)
    if (nextFrame === undefined || time - nextFrame > FRAME_MS) nextFrame = time
    if (time + 1 < nextFrame) return
    nextFrame += FRAME_MS
    elapsed += previous ? Math.min((time - previous) / 1000, 0.05) : 0
    previous = time
    ctx.clearRect(0, 0, width, height)
    if (scene === 'sunny') {
      const sun = 1 + Math.sin(elapsed) * 0.04
      glow(ctx, width * (mini ? 0.82 : 0.84), height * 0.14, width * 0.59 * sun, width * 0.55 * sun, color, mini ? 0.42 : 0.46)
      for (let i = 0; i < 3; i++) {
        const x = wrap(width * (0.2 + i * 0.28) + elapsed * (5 + i * 2), width * 1.6) - width * 0.2
        glow(ctx, x, height * (0.19 + i * 0.12), width * 0.45, height * 0.08, color, 0.14)
      }
    }
    if (scene === 'storm') {
      const flash = wrap(elapsed, 5.3) - 4.8
      if (flash > 0) glow(ctx, width * 0.72, height * 0.14, width, width, color, 0.36 * Math.exp(-flash * 12))
    }
    if (scene === 'starry' && wrap(elapsed, 8) > 7.1) {
      const t = (wrap(elapsed, 8) - 7.1) / 0.9
      const x = width * (0.8 - t * 0.52)
      const y = height * (0.06 + t * 0.36)
      const dx = mini ? 24 : 42
      const dy = mini ? 11 : 19
      const gradient = ctx.createLinearGradient(x, y, x + dx, y - dy)
      gradient.addColorStop(0, `rgba(${color},${(1 - t) * 0.85})`)
      gradient.addColorStop(1, `rgba(${color},0)`)
      ctx.strokeStyle = gradient
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx, y - dy)
      ctx.stroke()
    }
    for (const p of particles) {
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 1.9 + p.phase)
      if (scene === 'mist') {
        const x = wrap(p.x * width + elapsed * (p.size - 0.5) * 36, width * 1.8) - width * 0.4
        glow(ctx, x, p.y * height, width * 0.74, height * 0.18, color, 0.15 + p.size * 0.1)
      } else if (scene === 'rain' || scene === 'storm') {
        const speed = (scene === 'storm' ? 470 : 300) * (0.65 + p.size)
        const length = (mini ? 9 : 14) + p.size * (mini ? 9 : 17)
        const x = wrap(p.x * width - elapsed * speed * 0.19, width + 24) - 12
        const y = wrap(p.y * height + elapsed * speed, height + length) - length
        ctx.strokeStyle = `rgba(${color},${0.14 + p.size * 0.42})`
        ctx.lineWidth = 0.65 + p.size * 0.65
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - length * 0.21, y + length)
        ctx.stroke()
      } else {
        const snow = scene === 'snow'
        const x = wrap(p.x * width + (snow ? 10 * Math.sin(elapsed + p.phase) : 0), width)
        const y = wrap(p.y * height + elapsed * (snow ? 24 + 60 * p.size : scene === 'sunny' ? -7 : 0), height)
        ctx.fillStyle = `rgba(${color},${snow ? 0.3 + p.size * 0.54 : pulse * 0.64})`
        ctx.beginPath()
        ctx.arc(x, y, 0.45 + p.size * (mini ? (snow ? 2.0 : 1.25) : snow ? 2.9 : 1.5), 0, TAU)
        ctx.fill()
      }
    }
  }
  const sync = (visible: boolean) => {
    if (visible && frame === undefined) {
      resize()
      previous = 0
      nextFrame = undefined
      frame = requestAnimationFrame(draw)
    } else if (!visible && frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
    }
  }
  const stop = useVisual.subscribe((next, previous) => {
    if (next.visible !== previous.visible) sync(next.visible)
  })
  sync(useVisual.getState().visible)
  const onResize = () => { if (frame !== undefined) resize() }
  window.addEventListener('resize', onResize)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
  observer?.observe(canvas)
  return () => {
    sync(false)
    stop()
    window.removeEventListener('resize', onResize)
    observer?.disconnect()
    ctx.clearRect(0, 0, width, height)
  }
}

export function WeatherCanvasEngine({ scene, mini = false }: { scene: Scene; mini?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const enabled = useVisual(state => state.weatherFxEnabled)
  const strength = useVisual(state => intensity[state.weatherFxIntensity])
  useEffect(() => {
    if (enabled && canvas.current) return createWeatherLoop(canvas.current, scene, strength, mini)
  }, [enabled, mini, scene, strength])
  return <canvas className="weather-canvas" ref={canvas} aria-hidden="true" />
}
