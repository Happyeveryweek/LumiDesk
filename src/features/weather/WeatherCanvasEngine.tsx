import { useEffect, useRef } from 'react'
import { useVisual, type Intensity } from '../../stores/runtime'
import { particlePalettes, particleShadow, type EffectMode, type ParticlePalette } from '../../theme/particles'
import type { Scene } from '../../theme/weatherQuotes'

const TAU = Math.PI * 2
const MAX_DPR = 1.5

const INTENSITY_STRENGTH: Record<Intensity, number> = {
  soft: 0.6,
  normal: 1,
  rich: 1.45,
}

const MODE_FPS: Record<EffectMode, number> = {
  rain: 45,
  storm: 45,
  snow: 36,
  mist: 30,
  cloudy: 30,
  sunny: 30,
  starry: 30,
}

const CLOUDY_TEXT_RE = /云|阴/
const HEAVY_TEXT_RE = /大|暴|强|狂|骤/
const LIGHT_TEXT_RE = /小|微|轻|零星/

export function resolveEffectMode(scene: Scene, weatherText?: string | null): EffectMode {
  if (scene === 'sunny' && weatherText && CLOUDY_TEXT_RE.test(weatherText)) return 'cloudy'
  return scene
}

export function resolveWeatherScale(weatherText?: string | null): number {
  if (!weatherText) return 1
  if (HEAVY_TEXT_RE.test(weatherText)) return 1.2
  if (LIGHT_TEXT_RE.test(weatherText)) return 0.85
  return 1
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const rand = (min: number, max: number) => min + Math.random() * (max - min)

type SpriteSet = {
  snowCrystalA: HTMLCanvasElement | null
  snowCrystalB: HTMLCanvasElement | null
  snowSoft: HTMLCanvasElement | null
  snowBokeh: HTMLCanvasElement | null
  clouds: (HTMLCanvasElement | null)[]
  starCross: HTMLCanvasElement | null
  mote: HTMLCanvasElement | null
  sunRay: HTMLCanvasElement | null
}

const spriteCache = new Map<string, SpriteSet>()

function createOffscreen(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null
  return [canvas, ctx]
}

function buildCrystalSprite(size: number, palette: ParticlePalette, branched: boolean): HTMLCanvasElement | null {
  const created = createOffscreen(size, size)
  if (!created) return null
  const [canvas, ctx] = created
  const half = size / 2
  const r = half * 0.82

  const halo = ctx.createRadialGradient(half, half, 0, half, half, half)
  halo.addColorStop(0, `rgba(${palette.highlight},0.75)`)
  halo.addColorStop(0.42, `rgba(${palette.primary},0.32)`)
  halo.addColorStop(1, `rgba(${palette.primary},0)`)
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, size, size)

  ctx.save()
  ctx.translate(half, half)
  ctx.shadowColor = `rgba(${particleShadow},0.46)`
  ctx.shadowBlur = size * 0.09
  ctx.strokeStyle = `rgba(${palette.highlight},0.98)`
  ctx.lineCap = 'round'

  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.rotate((i * Math.PI) / 3)
    ctx.lineWidth = branched ? size * 0.056 : size * 0.048
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -r)
    ctx.stroke()

    if (branched) {
      ctx.lineWidth = size * 0.034
      const branchA = r * 0.44
      const lenA = r * 0.28
      ctx.beginPath()
      ctx.moveTo(0, -branchA)
      ctx.lineTo(-lenA * 0.72, -branchA - lenA * 0.68)
      ctx.moveTo(0, -branchA)
      ctx.lineTo(lenA * 0.72, -branchA - lenA * 0.68)
      const branchB = r * 0.72
      const lenB = r * 0.22
      ctx.moveTo(0, -branchB)
      ctx.lineTo(-lenB * 0.72, -branchB - lenB * 0.68)
      ctx.moveTo(0, -branchB)
      ctx.lineTo(lenB * 0.72, -branchB - lenB * 0.68)
      ctx.stroke()
    } else {
      ctx.lineWidth = size * 0.03
      const mid = r * 0.58
      const len = r * 0.24
      ctx.beginPath()
      ctx.moveTo(0, -mid)
      ctx.lineTo(-len * 0.65, -mid - len * 0.7)
      ctx.moveTo(0, -mid)
      ctx.lineTo(len * 0.65, -mid - len * 0.7)
      ctx.stroke()
    }
    ctx.restore()
  }

  ctx.fillStyle = `rgba(${palette.highlight},0.95)`
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.065, 0, TAU)
  ctx.fill()
  ctx.restore()
  return canvas
}

function buildRadialSprite(size: number, stops: [number, string][]): HTMLCanvasElement | null {
  const created = createOffscreen(size, size)
  if (!created) return null
  const [canvas, ctx] = created
  const half = size / 2
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half)
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return canvas
}

function buildCloudSprite(variant: number, palette: ParticlePalette): HTMLCanvasElement | null {
  const width = 260
  const height = 110
  const created = createOffscreen(width, height)
  if (!created) return null
  const [canvas, ctx] = created

  const presets: [number, number, number, number, number][][] = [
    [
      [0.24, 0.56, 0.25, 0.30, 0.62],
      [0.46, 0.44, 0.32, 0.38, 0.78],
      [0.68, 0.54, 0.28, 0.32, 0.66],
      [0.54, 0.64, 0.38, 0.22, 0.52],
      [0.34, 0.48, 0.22, 0.28, 0.56],
    ],
    [
      [0.20, 0.54, 0.22, 0.26, 0.58],
      [0.42, 0.56, 0.36, 0.30, 0.74],
      [0.64, 0.44, 0.30, 0.36, 0.70],
      [0.80, 0.58, 0.20, 0.26, 0.54],
      [0.50, 0.66, 0.40, 0.20, 0.48],
    ],
    [
      [0.26, 0.48, 0.28, 0.32, 0.66],
      [0.52, 0.54, 0.38, 0.32, 0.76],
      [0.74, 0.48, 0.26, 0.30, 0.60],
      [0.44, 0.64, 0.34, 0.22, 0.52],
    ],
  ]

  const puffs = presets[variant % presets.length]
  for (const [cx, cy, rx, ry, alpha] of puffs) {
    ctx.save()
    ctx.translate(cx * width, cy * height)
    ctx.scale(rx * width, ry * height)
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, `rgba(${palette.highlight},${alpha})`)
    gradient.addColorStop(0.45, `rgba(${palette.primary},${alpha * 0.62})`)
    gradient.addColorStop(0.78, `rgba(${palette.secondary},${alpha * 0.24})`)
    gradient.addColorStop(1, `rgba(${palette.secondary},0)`)
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  return canvas
}

function buildStarCrossSprite(size: number, palette: ParticlePalette): HTMLCanvasElement | null {
  const created = createOffscreen(size, size)
  if (!created) return null
  const [canvas, ctx] = created
  const half = size / 2

  const halo = ctx.createRadialGradient(half, half, 0, half, half, half * 0.72)
  halo.addColorStop(0, `rgba(${palette.highlight},0.92)`)
  halo.addColorStop(0.32, `rgba(${palette.primary},0.34)`)
  halo.addColorStop(1, `rgba(${palette.primary},0)`)
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, size, size)

  const ray = (vertical: boolean) => {
    ctx.save()
    ctx.translate(half, half)
    if (vertical) ctx.rotate(Math.PI / 2)
    ctx.scale(half * 0.92, size * 0.055)
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, `rgba(${palette.highlight},0.95)`)
    gradient.addColorStop(0.5, `rgba(${palette.primary},0.38)`)
    gradient.addColorStop(1, `rgba(${palette.primary},0)`)
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  ray(false)
  ray(true)
  return canvas
}

function buildSunRaySprite(palette: ParticlePalette): HTMLCanvasElement | null {
  const width = 110
  const height = 240
  const created = createOffscreen(width, height)
  if (!created) return null
  const [canvas, ctx] = created
  if (typeof ctx.createLinearGradient !== 'function') return null

  const horizontal = ctx.createLinearGradient(0, 0, width, 0)
  horizontal.addColorStop(0, `rgba(${palette.glow},0)`)
  horizontal.addColorStop(0.28, `rgba(${palette.glow},0.62)`)
  horizontal.addColorStop(0.5, `rgba(${palette.highlight},0.96)`)
  horizontal.addColorStop(0.72, `rgba(${palette.glow},0.62)`)
  horizontal.addColorStop(1, `rgba(${palette.glow},0)`)
  ctx.fillStyle = horizontal
  ctx.fillRect(0, 0, width, height)

  ctx.globalCompositeOperation = 'destination-in'
  const vertical = ctx.createLinearGradient(0, 0, 0, height)
  vertical.addColorStop(0, `rgba(${palette.highlight},1)`)
  vertical.addColorStop(0.55, `rgba(${palette.highlight},0.58)`)
  vertical.addColorStop(1, `rgba(${palette.highlight},0)`)
  ctx.fillStyle = vertical
  ctx.fillRect(0, 0, width, height)
  return canvas
}

function getSprites(mode: EffectMode, palette: ParticlePalette): SpriteSet {
  const key = `${mode}:${palette.primary}:${palette.highlight}`
  const existing = spriteCache.get(key)
  if (existing) return existing

  const needSnow = mode === 'snow'
  const needClouds = mode === 'mist' || mode === 'cloudy' || mode === 'snow' || mode === 'storm'
  const needStar = mode === 'starry'
  const needRay = mode === 'sunny' || mode === 'cloudy'

  const created: SpriteSet = {
    snowCrystalA: needSnow ? buildCrystalSprite(36, palette, true) : null,
    snowCrystalB: needSnow ? buildCrystalSprite(32, palette, false) : null,
    snowSoft: needSnow
      ? buildRadialSprite(24, [
          [0, `rgba(${palette.highlight},1)`],
          [0.48, `rgba(${palette.primary},0.74)`],
          [1, `rgba(${palette.primary},0)`],
        ])
      : null,
    snowBokeh: needSnow
      ? buildRadialSprite(44, [
          [0, `rgba(${palette.highlight},0.54)`],
          [0.62, `rgba(${palette.primary},0.28)`],
          [1, `rgba(${palette.secondary},0)`],
        ])
      : null,
    clouds: needClouds
      ? [buildCloudSprite(0, palette), buildCloudSprite(1, palette), buildCloudSprite(2, palette)]
      : [],
    starCross: needStar ? buildStarCrossSprite(36, palette) : null,
    mote:
      mode === 'sunny' || mode === 'cloudy' || mode === 'mist'
        ? buildRadialSprite(28, [
            [0, `rgba(${palette.highlight},1)`],
            [0.36, `rgba(${palette.primary},0.62)`],
            [1, `rgba(${palette.primary},0)`],
          ])
        : null,
    sunRay: needRay ? buildSunRaySprite(palette) : null,
  }

  spriteCache.set(key, created)
  return created
}

type SnowFlake = {
  x: number
  y: number
  vy: number
  size: number
  depth: 0 | 1 | 2
  kind: 0 | 1 | 2 | 3
  alpha: number
  angle: number
  spin: number
  swayPhase1: number
  swayFreq1: number
  swayAmp1: number
  swayPhase2: number
  swayFreq2: number
  swayAmp2: number
  windFactor: number
  liftPhase: number
  twinklePhase: number
}

type RainDrop = {
  x: number
  y: number
  speed: number
  length: number
  width: number
  alpha: number
  depth: 0 | 1 | 2
  windFactor: number
  cooldown: number
  splashRatio: number
}

type RainSplash = {
  active: boolean
  x: number
  y: number
  age: number
  life: number
  radius: number
  alpha: number
  vx1: number
  vy1: number
  vx2: number
  vy2: number
}

type MistCloud = {
  x: number
  y: number
  width: number
  height: number
  vx: number
  bobAmp: number
  bobFreq: number
  bobPhase: number
  baseAlpha: number
  fadePhase: number
  fadeFreq: number
  spriteIdx: number
}

type AirMote = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  phase1: number
  phase2: number
  freq1: number
  freq2: number
}

type StarNode = {
  x: number
  y: number
  size: number
  baseAlpha: number
  phase: number
  freq: number
  bright: boolean
  warm: boolean
}

type MeteorState = {
  active: boolean
  wait: number
  x: number
  y: number
  vx: number
  vy: number
  length: number
  age: number
  life: number
}

type LightningState = {
  wait: number
  age: number
  duration: number
  active: boolean
  flashX: number
  mainPts: [number, number][]
  branchPts: [number, number][]
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function createWeatherLoop(
  canvas: HTMLCanvasElement,
  scene: Scene,
  strength: number,
  mini: boolean,
  weatherText?: string | null,
) {
  const context = canvas.getContext('2d')
  if (!context) return
  const ctx: CanvasRenderingContext2D = context

  const mode = resolveEffectMode(scene, weatherText)
  const palette = particlePalettes[mode]
  const reduced = prefersReducedMotion()
  const weatherScale = resolveWeatherScale(weatherText)
  const countFactor = strength * weatherScale * (mini ? 0.54 : 1) * (reduced ? 0.52 : 1)
  const alphaFactor = clamp(0.76 + (strength - 0.6) * 0.56, 0.72, 1.28)
  const sizeFactor = clamp(0.9 + (strength - 0.6) * 0.28, 0.88, 1.16)
  const speedScale = reduced ? 0.38 : 1
  const frameMs = 1000 / MODE_FPS[mode]

  let width = 320
  let height = 180
  let sprites: SpriteSet | null = null

  const resize = () => {
    width = Math.max(1, canvas.clientWidth || 320)
    height = Math.max(1, canvas.clientHeight || (mini ? 132 : 196))
    const scale = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    const pixelW = Math.round(width * scale)
    const pixelH = Math.round(height * scale)
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }

  // ---- Particle pools (allocated once, mutated in place for zero GC) ----
  const flakes: SnowFlake[] = []
  const drops: RainDrop[] = []
  const splashes: RainSplash[] = []
  const clouds: MistCloud[] = []
  const motes: AirMote[] = []
  const stars: StarNode[] = []

  const meteor: MeteorState = {
    active: false,
    wait: rand(2.2, 5.2),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    length: 48,
    age: 0,
    life: 0.75,
  }

  const lightning: LightningState = {
    wait: rand(2.4, 5.5),
    age: 0,
    duration: 0.22,
    active: false,
    flashX: 0.65,
    mainPts: [],
    branchPts: [],
  }

  const spawnFlake = (flake: SnowFlake, initial: boolean, windNow = 0) => {
    const roll = Math.random()
    const depth: 0 | 1 | 2 = roll < 0.46 ? 0 : roll < 0.82 ? 1 : 2
    flake.depth = depth
    if (depth === 0) {
      flake.kind = 2
      flake.size = rand(3.0, 5.4) * (mini ? 0.84 : 1) * sizeFactor
      flake.vy = rand(14, 28) * (mini ? 0.82 : 1)
      flake.alpha = rand(0.38, 0.64) * alphaFactor
      flake.windFactor = rand(0.75, 1.25)
      flake.swayAmp1 = rand(6, 15)
      flake.swayAmp2 = rand(2, 6)
    } else if (depth === 1) {
      flake.kind = Math.random() < 0.45 ? (Math.random() < 0.5 ? 0 : 1) : 2
      flake.size = rand(6.8, 11.4) * (mini ? 0.82 : 1) * sizeFactor
      flake.vy = rand(24, 42) * (mini ? 0.85 : 1)
      flake.alpha = rand(0.64, 0.9) * alphaFactor
      flake.windFactor = rand(0.55, 0.95)
      flake.swayAmp1 = rand(10, 22)
      flake.swayAmp2 = rand(4, 10)
    } else {
      const crystalRoll = Math.random()
      flake.kind = crystalRoll < 0.48 ? 0 : crystalRoll < 0.82 ? 1 : 3
      flake.size = (flake.kind === 3 ? rand(15, 22) : rand(12.5, 19.5)) * (mini ? 0.74 : 1) * sizeFactor
      flake.vy = rand(32, 54) * (mini ? 0.85 : 1)
      flake.alpha = (flake.kind === 3 ? rand(0.42, 0.62) : rand(0.82, 0.98)) * alphaFactor
      flake.windFactor = rand(0.38, 0.74)
      flake.swayAmp1 = rand(12, 26)
      flake.swayAmp2 = rand(5, 12)
    }

    if (initial) {
      flake.x = rand(-12, width + 12)
      flake.y = rand(-18, height + 10)
    } else {
      const enterFromSide = Math.abs(windNow) > 10 && Math.random() < 0.24
      if (enterFromSide) {
        flake.x = windNow > 0 ? -flake.size : width + flake.size
        flake.y = rand(0, height * 0.72)
      } else {
        flake.x = rand(-width * 0.16, width * 1.16)
        flake.y = -flake.size - rand(2, 24)
      }
    }

    flake.angle = rand(0, TAU)
    flake.spin = rand(-1.35, 1.35) * (depth === 2 ? 0.85 : 0.6)
    flake.swayPhase1 = rand(0, TAU)
    flake.swayFreq1 = rand(0.65, 1.45)
    flake.swayPhase2 = rand(0, TAU)
    flake.swayFreq2 = rand(1.6, 2.9)
    flake.liftPhase = rand(0, TAU)
    flake.twinklePhase = rand(0, TAU)
  }

  const spawnDrop = (drop: RainDrop, initial: boolean, isStorm: boolean, gustRatio = 1) => {
    const roll = Math.random()
    const depth: 0 | 1 | 2 = roll < 0.4 ? 0 : roll < 0.82 ? 1 : 2
    drop.depth = depth
    const baseSpeed = isStorm ? 460 : 310
    if (depth === 0) {
      drop.speed = baseSpeed * rand(0.58, 0.82) * (mini ? 0.86 : 1)
      drop.length = rand(10, 17) * (mini ? 0.78 : 1) * sizeFactor
      drop.width = rand(0.65, 0.95)
      drop.alpha = rand(0.28, 0.48) * alphaFactor
      drop.windFactor = rand(0.85, 1.08)
    } else if (depth === 1) {
      drop.speed = baseSpeed * rand(0.85, 1.18) * (mini ? 0.88 : 1)
      drop.length = rand(18, 28) * (mini ? 0.78 : 1) * sizeFactor
      drop.width = rand(0.95, 1.35)
      drop.alpha = rand(0.52, 0.78) * alphaFactor
      drop.windFactor = rand(0.92, 1.12)
    } else {
      drop.speed = baseSpeed * rand(1.18, 1.52) * (mini ? 0.9 : 1)
      drop.length = rand(26, 38) * (mini ? 0.74 : 1) * sizeFactor
      drop.width = rand(1.25, 1.7)
      drop.alpha = rand(0.72, 0.94) * alphaFactor
      drop.windFactor = rand(1.0, 1.18)
    }

    drop.splashRatio = rand(0.84, 0.99)
    if (initial) {
      drop.x = rand(-width * 0.15, width * 1.25)
      drop.y = rand(-drop.length, height)
      drop.cooldown = 0
    } else {
      drop.x = rand(-width * 0.12, width * 1.34)
      drop.y = -drop.length - rand(2, 26)
      drop.cooldown = Math.random() < 0.45 ? rand(0.02, 0.24) / clamp(gustRatio, 0.65, 1.4) : 0
    }
  }

  const triggerSplash = (x: number, y: number, depth: 0 | 1 | 2) => {
    for (const splash of splashes) {
      if (!splash.active) {
        splash.active = true
        splash.x = x
        splash.y = y
        splash.age = 0
        splash.life = rand(0.2, 0.34)
        splash.radius = (depth === 2 ? rand(5.8, 9.8) : rand(4.0, 6.8)) * (mini ? 0.8 : 1)
        splash.alpha = (depth === 2 ? 0.84 : 0.62) * alphaFactor
        splash.vx1 = -rand(14, 34)
        splash.vy1 = -rand(22, 48)
        splash.vx2 = rand(14, 34)
        splash.vy2 = -rand(20, 44)
        return
      }
    }
  }

  const spawnCloud = (cloud: MistCloud, index: number, total: number, isMist: boolean) => {
    const layer = index % 3
    cloud.width = width * (isMist ? rand(0.75, 1.32) : rand(0.58, 1.04)) * (0.85 + layer * 0.18)
    cloud.height = height * (isMist ? rand(0.42, 0.72) : rand(0.32, 0.56))
    cloud.x = (index / Math.max(1, total)) * (width + cloud.width) - cloud.width * 0.5 + rand(-36, 36)
    cloud.y = isMist
      ? rand(height * 0.08, height * 0.92)
      : rand(height * 0.04, height * 0.62)
    const dir = isMist && Math.random() < 0.28 ? -1 : 1
    cloud.vx = dir * (isMist ? rand(8, 26) : rand(6, 19)) * (0.72 + layer * 0.32) * (mini ? 0.82 : 1)
    cloud.bobAmp = isMist ? rand(3, 9) : rand(2, 6)
    cloud.bobFreq = rand(0.25, 0.6)
    cloud.bobPhase = rand(0, TAU)
    cloud.baseAlpha = (isMist ? rand(0.32, 0.50) : rand(0.26, 0.42)) * alphaFactor
    cloud.fadePhase = rand(0, TAU)
    cloud.fadeFreq = rand(0.18, 0.45)
    cloud.spriteIdx = index % 3
  }

  const spawnMote = (mote: AirMote, initial: boolean, modeKind: 'sunny' | 'cloudy' | 'mist') => {
    mote.x = initial ? rand(0, width) : rand(-10, width + 10)
    mote.y = initial ? rand(0, height) : modeKind === 'sunny' ? height + rand(4, 18) : rand(0, height)
    mote.vx = modeKind === 'mist' ? rand(5, 16) : rand(-5, 9)
    mote.vy = modeKind === 'sunny' ? -rand(5, 13) : rand(-4, 4)
    mote.size = (modeKind === 'sunny' ? rand(5.5, 13.0) : rand(4.2, 9.5)) * (mini ? 0.8 : 1) * sizeFactor
    mote.alpha = (modeKind === 'sunny' ? rand(0.52, 0.92) : rand(0.34, 0.64)) * alphaFactor
    mote.phase1 = rand(0, TAU)
    mote.phase2 = rand(0, TAU)
    mote.freq1 = rand(0.45, 1.15)
    mote.freq2 = rand(1.1, 2.2)
  }

  const initPools = () => {
    flakes.length = 0
    drops.length = 0
    splashes.length = 0
    clouds.length = 0
    motes.length = 0
    stars.length = 0

    if (mode === 'snow') {
      const total = Math.max(16, Math.min(115, Math.round(62 * countFactor)))
      for (let i = 0; i < total; i++) {
        const flake = {} as SnowFlake
        spawnFlake(flake, true)
        flakes.push(flake)
      }
      // 2 subtle low-lying cold frost mist wisps for winter depth
      const wispCount = mini ? 2 : 3
      for (let i = 0; i < wispCount; i++) {
        const cloud = {} as MistCloud
        spawnCloud(cloud, i, wispCount, true)
        cloud.y = i === 0 ? height * 0.14 : height * 0.88
        cloud.baseAlpha = 0.14 * alphaFactor
        cloud.vx = rand(5, 12)
        clouds.push(cloud)
      }
    } else if (mode === 'rain' || mode === 'storm') {
      const isStorm = mode === 'storm'
      const total = Math.max(18, Math.min(130, Math.round((isStorm ? 82 : 58) * countFactor)))
      for (let i = 0; i < total; i++) {
        const drop = {} as RainDrop
        spawnDrop(drop, true, isStorm)
        drops.push(drop)
      }
      const splashCap = mini ? 8 : isStorm ? 22 : 16
      for (let i = 0; i < splashCap; i++) {
        splashes.push({
          active: false, x: 0, y: 0, age: 0, life: 0.25, radius: 4, alpha: 0.5,
          vx1: 0, vy1: 0, vx2: 0, vy2: 0,
        })
      }
      if (isStorm) {
        const stormClouds = mini ? 2 : 4
        for (let i = 0; i < stormClouds; i++) {
          const cloud = {} as MistCloud
          spawnCloud(cloud, i, stormClouds, false)
          cloud.y = rand(height * 0.04, height * 0.34)
          cloud.vx = rand(14, 30)
          cloud.baseAlpha = rand(0.16, 0.28) * alphaFactor
          clouds.push(cloud)
        }
      }
    } else if (mode === 'mist' || mode === 'cloudy') {
      const isMist = mode === 'mist'
      const total = Math.max(4, Math.min(14, Math.round((isMist ? 10 : 7) * clamp(countFactor, 0.65, 1.35))))
      for (let i = 0; i < total; i++) {
        const cloud = {} as MistCloud
        spawnCloud(cloud, i, total, isMist)
        clouds.push(cloud)
      }
      const moteCount = Math.max(6, Math.min(28, Math.round((isMist ? 18 : 14) * countFactor)))
      for (let i = 0; i < moteCount; i++) {
        const mote = {} as AirMote
        spawnMote(mote, true, isMist ? 'mist' : 'cloudy')
        motes.push(mote)
      }
    } else if (mode === 'sunny') {
      const moteCount = Math.max(10, Math.min(36, Math.round(24 * countFactor)))
      for (let i = 0; i < moteCount; i++) {
        const mote = {} as AirMote
        spawnMote(mote, true, 'sunny')
        motes.push(mote)
      }
    } else if (mode === 'starry') {
      const starCount = Math.max(24, Math.min(90, Math.round(62 * countFactor)))
      for (let i = 0; i < starCount; i++) {
        const bright = i < Math.max(5, Math.round(starCount * 0.16))
        stars.push({
          x: Math.random(),
          y: rand(0.03, 0.88),
          size: bright ? rand(11, 18) * (mini ? 0.78 : 1) * sizeFactor : rand(0.8, 2.2) * sizeFactor,
          baseAlpha: (bright ? rand(0.76, 1) : rand(0.32, 0.82)) * alphaFactor,
          phase: rand(0, TAU),
          freq: rand(0.9, 2.6),
          bright,
          warm: Math.random() < 0.28,
        })
      }
    }
  }

  const triggerLightning = () => {
    lightning.active = true
    lightning.age = 0
    lightning.duration = rand(0.18, 0.28)
    lightning.flashX = rand(0.18, 0.84)
    lightning.mainPts.length = 0
    lightning.branchPts.length = 0

    let cx = width * lightning.flashX
    let cy = -4
    const segments = 6
    const targetY = height * rand(0.48, 0.76)
    lightning.mainPts.push([cx, cy])
    for (let i = 1; i <= segments; i++) {
      cx += rand(-18, 18) * (mini ? 0.7 : 1)
      cy = (i / segments) * targetY
      lightning.mainPts.push([cx, cy])
    }

    const branchOrigin = lightning.mainPts[2]
    if (branchOrigin) {
      let bx = branchOrigin[0]
      let by = branchOrigin[1]
      const dir = Math.random() < 0.5 ? -1 : 1
      lightning.branchPts.push([bx, by])
      for (let i = 0; i < 3; i++) {
        bx += dir * rand(8, 18)
        by += rand(10, 20)
        lightning.branchPts.push([bx, by])
      }
    }
  }

  const drawClouds = (dt: number, elapsed: number, spriteList: (HTMLCanvasElement | null)[]) => {
    for (const cloud of clouds) {
      cloud.x += cloud.vx * dt * speedScale
      if (cloud.vx > 0 && cloud.x - cloud.width * 0.5 > width + 24) {
        cloud.x = -cloud.width * 0.5 - rand(8, 40)
      } else if (cloud.vx < 0 && cloud.x + cloud.width * 0.5 < -24) {
        cloud.x = width + cloud.width * 0.5 + rand(8, 40)
      }
      const breathe = 0.72 + 0.28 * Math.sin(elapsed * cloud.fadeFreq + cloud.fadePhase)
      const alpha = clamp(cloud.baseAlpha * breathe, 0, 0.68)
      const drawY = cloud.y + Math.sin(elapsed * cloud.bobFreq + cloud.bobPhase) * cloud.bobAmp
      const sprite = spriteList[cloud.spriteIdx % spriteList.length]
      if (sprite) {
        ctx.globalAlpha = alpha
        ctx.drawImage(sprite, cloud.x - cloud.width * 0.5, drawY - cloud.height * 0.5, cloud.width, cloud.height)
      }
    }
    ctx.globalAlpha = 1
  }

  const drawMotes = (dt: number, elapsed: number, sprite: HTMLCanvasElement | null, modeKind: 'sunny' | 'cloudy' | 'mist') => {
    for (const mote of motes) {
      const driftX = Math.sin(elapsed * mote.freq1 + mote.phase1) * 8 + Math.cos(elapsed * mote.freq2 + mote.phase2) * 4
      const driftY = Math.cos(elapsed * mote.freq1 * 0.8 + mote.phase2) * 5
      mote.x += (mote.vx + driftX) * dt * speedScale
      mote.y += (mote.vy + driftY) * dt * speedScale

      if (mote.x < -16 || mote.x > width + 16 || mote.y < -16 || mote.y > height + 16) {
        spawnMote(mote, false, modeKind)
      }

      const pulse = 0.45 + 0.55 * Math.sin(elapsed * mote.freq2 + mote.phase1)
      const alpha = clamp(mote.alpha * pulse, 0, 0.92)
      if (sprite) {
        ctx.globalAlpha = alpha
        ctx.drawImage(sprite, mote.x - mote.size * 0.5, mote.y - mote.size * 0.5, mote.size, mote.size)
      } else {
        ctx.fillStyle = `rgba(${palette.primary},${alpha})`
        ctx.beginPath()
        ctx.arc(mote.x, mote.y, mote.size * 0.3, 0, TAU)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  const drawSunBeams = (elapsed: number, raySprite: HTMLCanvasElement | null, isCloudy: boolean) => {
    if (!raySprite) return
    const originX = width * (mini ? 0.88 : 0.9)
    const originY = -height * 0.14
    const beams = isCloudy
      ? [
          { angle: 0.46, w: width * 0.36, h: height * 1.55, alpha: 0.28, freq: 0.32, phase: 0.4 },
          { angle: 0.74, w: width * 0.26, h: height * 1.48, alpha: 0.22, freq: 0.45, phase: 2.1 },
        ]
      : [
          { angle: 0.36, w: width * 0.34, h: height * 1.65, alpha: 0.36, freq: 0.42, phase: 0 },
          { angle: 0.60, w: width * 0.24, h: height * 1.6, alpha: 0.32, freq: 0.56, phase: 1.7 },
          { angle: 0.86, w: width * 0.30, h: height * 1.48, alpha: 0.26, freq: 0.36, phase: 3.1 },
        ]

    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (const beam of beams) {
      const sway = Math.sin(elapsed * beam.freq + beam.phase) * 0.045
      const breathe = 0.66 + 0.34 * Math.sin(elapsed * (beam.freq * 1.3) + beam.phase)
      ctx.save()
      ctx.translate(originX, originY)
      ctx.rotate(beam.angle + sway)
      ctx.globalAlpha = clamp(beam.alpha * breathe * alphaFactor, 0, 0.58)
      ctx.drawImage(raySprite, -beam.w * 0.5, 0, beam.w, beam.h)
      ctx.restore()
    }
    ctx.restore()
    ctx.globalAlpha = 1
  }

  let frame: number | undefined
  let previous = 0
  let elapsed = 0
  let nextFrame: number | undefined

  function draw(time: number) {
    frame = requestAnimationFrame(draw)
    if (nextFrame === undefined || time - nextFrame > frameMs * 2) nextFrame = time
    if (time + 1 < nextFrame) return
    nextFrame += frameMs

    const dt = previous ? Math.min((time - previous) / 1000, 0.05) : 0.016
    previous = time
    elapsed += dt

    if (!sprites) sprites = getSprites(mode, palette)
    ctx.clearRect(0, 0, width, height)

    if (mode === 'snow') {
      drawClouds(dt, elapsed, sprites.clouds)

      // Multi-frequency organic gust field (non-repeating wind shifts)
      const gustEnvelope = 0.65 + 0.35 * Math.sin(elapsed * 0.19 - 0.7)
      const gust = (
        -6
        + Math.sin(elapsed * 0.33) * 20
        + Math.sin(elapsed * 0.83 + 1.6) * 12
        + Math.sin(elapsed * 1.47 - 0.9) * 5
      ) * gustEnvelope

      for (const flake of flakes) {
        const heightShear = 0.68 + 0.52 * (1 - clamp(flake.y / height, 0, 1))
        const swayX = Math.sin(elapsed * flake.swayFreq1 + flake.swayPhase1) * flake.swayAmp1
          + Math.sin(elapsed * flake.swayFreq2 + flake.swayPhase2) * flake.swayAmp2
        const lift = 1 + 0.16 * Math.sin(elapsed * 0.9 + flake.liftPhase)

        flake.x += (gust * flake.windFactor * heightShear + swayX) * dt * speedScale
        flake.y += flake.vy * lift * dt * speedScale
        flake.angle += flake.spin * dt * speedScale

        if (flake.y > height + flake.size + 8 || flake.x < -flake.size - 28 || flake.x > width + flake.size + 28) {
          spawnFlake(flake, false, gust)
          continue
        }

        const twinkle = 0.82 + 0.18 * Math.sin(elapsed * 2.1 + flake.twinklePhase)
        const alpha = clamp(flake.alpha * twinkle, 0, 1)
        const sprite = flake.kind === 0
          ? sprites.snowCrystalA
          : flake.kind === 1
            ? sprites.snowCrystalB
            : flake.kind === 3
              ? sprites.snowBokeh
              : sprites.snowSoft

        if (sprite) {
          ctx.globalAlpha = alpha
          if (flake.kind === 0 || flake.kind === 1) {
            ctx.save()
            ctx.translate(flake.x, flake.y)
            ctx.rotate(flake.angle)
            ctx.drawImage(sprite, -flake.size * 0.5, -flake.size * 0.5, flake.size, flake.size)
            ctx.restore()
          } else {
            ctx.drawImage(sprite, flake.x - flake.size * 0.5, flake.y - flake.size * 0.5, flake.size, flake.size)
          }
        } else {
          ctx.fillStyle = `rgba(${palette.primary},${alpha})`
          ctx.beginPath()
          ctx.arc(flake.x, flake.y, flake.size * 0.3, 0, TAU)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      return
    }

    if (mode === 'rain' || mode === 'storm') {
      const isStorm = mode === 'storm'
      if (isStorm) drawClouds(dt, elapsed, sprites.clouds)

      const windTilt = (isStorm ? 0.3 : 0.18)
        + Math.sin(elapsed * 0.42) * (isStorm ? 0.08 : 0.045)
        + Math.sin(elapsed * 1.13 + 0.8) * (isStorm ? 0.04 : 0.02)
      const gustDensity = 0.88 + 0.28 * Math.sin(elapsed * 0.53) + 0.16 * Math.cos(elapsed * 1.27)

      ctx.lineCap = 'round'
      for (const drop of drops) {
        if (drop.cooldown > 0) {
          drop.cooldown -= dt
          continue
        }
        const tilt = windTilt * drop.windFactor
        const stepY = drop.speed * dt * speedScale
        drop.y += stepY
        drop.x -= stepY * tilt

        const tipY = drop.y + drop.length
        const splashY = height * drop.splashRatio
        if (drop.depth > 0 && tipY >= splashY) {
          if (Math.random() < (drop.depth === 2 ? 0.55 : 0.24)) {
            triggerSplash(drop.x - drop.length * tilt, splashY, drop.depth)
          }
          spawnDrop(drop, false, isStorm, gustDensity)
          continue
        }
        if (drop.y - drop.length > height + 8 || drop.x < -40) {
          spawnDrop(drop, false, isStorm, gustDensity)
          continue
        }

        const dx = drop.length * tilt
        const dy = drop.length
        const midX = drop.x - dx * 0.58
        const midY = drop.y + dy * 0.58
        const tipX = drop.x - dx

        // Subtle dark contrast backing on foreground/midground drops so rain reads clearly over bright clouds
        if (drop.depth > 0) {
          ctx.strokeStyle = `rgba(${particleShadow},${clamp(drop.alpha * 0.28, 0, 0.28)})`
          ctx.lineWidth = drop.width + 1.1
          ctx.beginPath()
          ctx.moveTo(midX, midY)
          ctx.lineTo(tipX, tipY)
          ctx.stroke()
        }

        // Faded tail segment
        ctx.strokeStyle = `rgba(${palette.primary},${clamp(drop.alpha * 0.58, 0, 0.92)})`
        ctx.lineWidth = drop.width * 0.82
        ctx.beginPath()
        ctx.moveTo(drop.x, drop.y)
        ctx.lineTo(midX, midY)
        ctx.stroke()

        // Bright leading streak
        ctx.strokeStyle = `rgba(${palette.highlight},${clamp(drop.alpha, 0, 0.98)})`
        ctx.lineWidth = drop.width
        ctx.beginPath()
        ctx.moveTo(midX, midY)
        ctx.lineTo(tipX, tipY)
        ctx.stroke()
      }

      // Organic micro-splashes & ripples
      for (const splash of splashes) {
        if (!splash.active) continue
        splash.age += dt * speedScale
        if (splash.age >= splash.life) {
          splash.active = false
          continue
        }
        const t = splash.age / splash.life
        const fade = (1 - t) * (1 - t) * splash.alpha
        const rx = splash.radius * (0.35 + t * 0.95)
        const ry = rx * 0.34

        ctx.strokeStyle = `rgba(${palette.highlight},${clamp(fade * 0.9, 0, 0.88)})`
        ctx.lineWidth = 1.05
        ctx.beginPath()
        ctx.ellipse(splash.x, splash.y, rx, ry, 0, 0, TAU)
        ctx.stroke()

        const gravity = 165 * splash.age * splash.age
        ctx.fillStyle = `rgba(${palette.highlight},${clamp(fade, 0, 0.95)})`
        ctx.beginPath()
        ctx.arc(splash.x + splash.vx1 * splash.age, splash.y + splash.vy1 * splash.age + gravity, 1.25, 0, TAU)
        ctx.arc(splash.x + splash.vx2 * splash.age, splash.y + splash.vy2 * splash.age + gravity, 1.05, 0, TAU)
        ctx.fill()
      }

      // Randomized double-strike lightning for storm
      if (isStorm && !reduced) {
        if (!lightning.active) {
          lightning.wait -= dt
          if (lightning.wait <= 0) {
            triggerLightning()
            lightning.wait = rand(3.6, 8.2)
          }
        } else {
          lightning.age += dt
          const p = lightning.age / lightning.duration
          if (p >= 1) {
            lightning.active = false
          } else {
            // Double-peak flash envelope (initial strike + subtle restrike)
            const pulse = p < 0.32
              ? Math.sin((p / 0.32) * Math.PI)
              : p > 0.48 && p < 0.88
                ? 0.62 * Math.sin(((p - 0.48) / 0.4) * Math.PI)
                : 0
            if (pulse > 0.02) {
              ctx.fillStyle = `rgba(${palette.glow},${pulse * 0.22 * alphaFactor})`
              ctx.fillRect(0, 0, width, height)

              const drawPoly = (pts: [number, number][], lineWidth: number, color: string) => {
                if (pts.length < 2) return
                ctx.strokeStyle = color
                ctx.lineWidth = lineWidth
                ctx.beginPath()
                ctx.moveTo(pts[0][0], pts[0][1])
                for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
                ctx.stroke()
              }
              drawPoly(lightning.mainPts, 4.2, `rgba(${palette.glow},${pulse * 0.34})`)
              drawPoly(lightning.mainPts, 1.5, `rgba(${palette.highlight},${pulse * 0.95})`)
              drawPoly(lightning.branchPts, 1.0, `rgba(${palette.highlight},${pulse * 0.72})`)
            }
          }
        }
      }
      return
    }

    if (mode === 'mist' || mode === 'cloudy') {
      if (mode === 'cloudy') drawSunBeams(elapsed, sprites.sunRay, true)
      drawClouds(dt, elapsed, sprites.clouds)
      drawMotes(dt, elapsed, sprites.mote, mode)
      return
    }

    if (mode === 'sunny') {
      drawSunBeams(elapsed, sprites.sunRay, false)
      drawMotes(dt, elapsed, sprites.mote, 'sunny')
      return
    }

    // starry
    for (const star of stars) {
      const twinkle = 0.48 + 0.52 * Math.sin(elapsed * star.freq + star.phase)
      const alpha = clamp(star.baseAlpha * twinkle, 0.08, 1)
      const sx = star.x * width
      const sy = star.y * height
      if (star.bright && sprites.starCross) {
        const s = star.size * (0.86 + 0.22 * twinkle)
        ctx.globalAlpha = alpha
        ctx.drawImage(sprites.starCross, sx - s * 0.5, sy - s * 0.5, s, s)
      } else {
        ctx.globalAlpha = 1
        ctx.fillStyle = `rgba(${star.warm ? palette.highlight : palette.primary},${alpha})`
        ctx.beginPath()
        ctx.arc(sx, sy, star.size, 0, TAU)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1

    if (!reduced) {
      if (!meteor.active) {
        meteor.wait -= dt
        if (meteor.wait <= 0) {
          meteor.active = true
          meteor.age = 0
          meteor.life = rand(0.55, 0.92)
          meteor.x = width * rand(0.42, 0.95)
          meteor.y = height * rand(0.03, 0.24)
          const angle = rand(2.38, 2.74)
          const spd = rand(220, 340) * (mini ? 0.78 : 1)
          meteor.vx = Math.cos(angle) * spd
          meteor.vy = Math.sin(angle) * spd
          meteor.length = rand(36, 62) * (mini ? 0.72 : 1)
          meteor.wait = rand(2.6, 5.8)
        }
      } else {
        meteor.age += dt
        const t = meteor.age / meteor.life
        if (t >= 1) {
          meteor.active = false
        } else {
          meteor.x += meteor.vx * dt
          meteor.y += meteor.vy * dt
          const alpha = Math.sin(t * Math.PI) * 0.92 * alphaFactor
          const norm = Math.hypot(meteor.vx, meteor.vy) || 1
          const tailX = meteor.x - (meteor.vx / norm) * meteor.length
          const tailY = meteor.y - (meteor.vy / norm) * meteor.length
          const midX = (meteor.x + tailX) * 0.5
          const midY = (meteor.y + tailY) * 0.5

          ctx.lineCap = 'round'
          ctx.strokeStyle = `rgba(${palette.secondary},${clamp(alpha * 0.42, 0, 0.8)})`
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(tailX, tailY)
          ctx.lineTo(midX, midY)
          ctx.stroke()

          ctx.strokeStyle = `rgba(${palette.highlight},${clamp(alpha, 0, 1)})`
          ctx.lineWidth = 1.8
          ctx.beginPath()
          ctx.moveTo(midX, midY)
          ctx.lineTo(meteor.x, meteor.y)
          ctx.stroke()
        }
      }
    }
  }

  resize()
  initPools()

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

  const stop = useVisual.subscribe((next, prev) => {
    if (next.visible !== prev.visible) sync(next.visible)
  })
  sync(useVisual.getState().visible)

  const onResize = () => {
    if (frame !== undefined) resize()
  }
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

export function WeatherCanvasEngine({
  scene,
  weatherText,
  mini = false,
}: {
  scene: Scene
  weatherText?: string | null
  mini?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const enabled = useVisual(state => state.weatherFxEnabled)
  const strength = useVisual(state => INTENSITY_STRENGTH[state.weatherFxIntensity])

  useEffect(() => {
    if (enabled && canvas.current) {
      return createWeatherLoop(canvas.current, scene, strength, mini, weatherText)
    }
  }, [enabled, mini, scene, strength, weatherText])

  return <canvas className="weather-canvas" ref={canvas} aria-hidden="true" />
}
