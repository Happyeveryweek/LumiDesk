import { useEffect } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { create } from 'zustand'
import {
  blockWallpaper,
  fetchBingWallpapers,
  fetchOnlineQuote,
  listFavoriteQuotes,
  listFavoriteWallpapers,
  loadWallpaperData,
  toggleFavoriteQuote,
  toggleFavoriteWallpaper,
  type BingWallpaperMeta,
  type FavoriteQuote,
  type FavoriteWallpaper,
  type OnlineQuote,
} from '../services/ambientService'
import type { AmbientRotation, QuoteSource, WallpaperSource } from '../services/configService'
import { builtinPhotos, builtinPhotosByScene, findBuiltinPhoto } from '../theme/weatherPhotos'
import { weatherQuotes, type Scene } from '../theme/weatherQuotes'
import { useVisual } from './runtime'

export interface DisplayedPhoto {
  id: string
  source: 'builtin' | 'bing'
  title: string
  credit?: string | null
  scene?: Scene | null
  assetKey?: string | null
  src: string
}

export interface DisplayedQuote {
  text: string
  author?: string | null
  source: 'builtin' | 'hitokoto' | 'jinrishici' | 'favorites'
  scene?: Scene | null
}

const photoDataCache = new Map<string, string>()

function defaultPhotoFor(scene: Scene): DisplayedPhoto {
  const first = builtinPhotosByScene[scene][0] ?? builtinPhotos[0]
  return {
    id: first.id,
    source: 'builtin',
    title: first.title,
    scene: first.scene,
    assetKey: first.assetKey,
    src: first.src,
  }
}

function defaultQuoteFor(scene: Scene): DisplayedQuote {
  return {
    text: weatherQuotes[scene][0],
    author: null,
    source: 'builtin',
    scene,
  }
}

function orderedBuiltinPhotos(scene: Scene) {
  const primary = builtinPhotosByScene[scene]
  const others = builtinPhotos.filter(item => item.scene !== scene)
  return [...primary, ...others]
}

export function dayPeriodKey(date: Date): string {
  const hour = date.getHours()
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const period = hour >= 5 && hour < 11
    ? 'morning'
    : hour >= 11 && hour < 17
      ? 'afternoon'
      : hour >= 17 && hour < 22
        ? 'evening'
        : 'night'
  return `${day}:${period}`
}

export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function rotationIntervalMs(rotation: AmbientRotation): number | null {
  if (rotation === '15m') return 15 * 60_000
  if (rotation === '30m') return 30 * 60_000
  if (rotation === '1h') return 60 * 60_000
  return null
}

export function shouldRotateAmbient(rotation: AmbientRotation, lastAt: number, nowMs: number): boolean {
  if (rotation === 'off') return false
  const fixed = rotationIntervalMs(rotation)
  if (fixed !== null) return nowMs - lastAt >= fixed
  if (rotation === 'period') return dayPeriodKey(new Date(lastAt)) !== dayPeriodKey(new Date(nowMs))
  if (rotation === 'daily') return localDayKey(new Date(lastAt)) !== localDayKey(new Date(nowMs))
  return false
}

export function nextRotationDelayMs(rotation: AmbientRotation, lastAt: number, nowMs: number): number | null {
  if (rotation === 'off') return null
  const fixed = rotationIntervalMs(rotation)
  if (fixed !== null) {
    return Math.max(1000, fixed - Math.max(0, nowMs - lastAt))
  }
  const now = new Date(nowMs)
  if (rotation === 'period') {
    const boundaries = [5, 11, 17, 22]
    const nextHour = boundaries.find(hour => hour > now.getHours())
    const target = new Date(now)
    if (nextHour !== undefined) {
      target.setHours(nextHour, 0, 1, 0)
    } else {
      target.setDate(target.getDate() + 1)
      target.setHours(5, 0, 1, 0)
    }
    return Math.max(1000, target.getTime() - nowMs)
  }
  if (rotation === 'daily') {
    const tomorrow = new Date(now)
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(0, 0, 1, 0)
    return Math.max(1000, tomorrow.getTime() - nowMs)
  }
  return null
}

interface AmbientState {
  currentPhoto: DisplayedPhoto
  currentQuote: DisplayedQuote
  bingItems: BingWallpaperMeta[]
  favoriteWallpapers: FavoriteWallpaper[]
  favoriteQuotes: FavoriteQuote[]
  onlineQuoteBuffer: OnlineQuote[]
  builtinPhotoIndex: number
  bingIndex: number
  favoritePhotoIndex: number
  builtinQuoteIndex: number
  favoriteQuoteIndex: number
  mixedTurn: number
  photoLoading: boolean
  quoteLoading: boolean
  hydrated: boolean
  lastRotatedAt: number
}

const initialScene: Scene = 'sunny'

export const useAmbient = create<AmbientState>(() => ({
  currentPhoto: defaultPhotoFor(initialScene),
  currentQuote: defaultQuoteFor(initialScene),
  bingItems: [],
  favoriteWallpapers: [],
  favoriteQuotes: [],
  onlineQuoteBuffer: [],
  builtinPhotoIndex: 0,
  bingIndex: 0,
  favoritePhotoIndex: 0,
  builtinQuoteIndex: 0,
  favoriteQuoteIndex: 0,
  mixedTurn: 0,
  photoLoading: false,
  quoteLoading: false,
  hydrated: false,
  lastRotatedAt: Date.now(),
}))

let photoLoadSeq = 0
let quoteLoadSeq = 0

async function resolveWallpaperData(id: string): Promise<string> {
  const cached = photoDataCache.get(id)
  if (cached) return cached
  const dataUrl = await loadWallpaperData(id)
  photoDataCache.set(id, dataUrl)
  return dataUrl
}

type BingPoolEntry =
  | { kind: 'bing'; item: BingWallpaperMeta }
  | { kind: 'builtin'; assetKey: string }

export function buildBingScenePool(bingItems: BingWallpaperMeta[], scene: Scene): BingPoolEntry[] {
  const matched = bingItems.filter(item => item.scene === scene).map(item => ({ kind: 'bing' as const, item }))
  const others = bingItems.filter(item => item.scene !== scene).map(item => ({ kind: 'bing' as const, item }))
  const localScene = builtinPhotosByScene[scene].map(item => ({ kind: 'builtin' as const, assetKey: item.assetKey }))
  // 有匹配当前天气的必应纯风景时优先展示必应；缺失对应天气时优先展示对应天气的内置实景，再接必应纯风景轮播
  return matched.length > 0
    ? [...matched, ...localScene, ...others]
    : [...localScene, ...others]
}

async function showBingPoolAt(scene: Scene, index: number) {
  const pool = buildBingScenePool(useAmbient.getState().bingItems, scene)
  if (!pool.length) return false
  const safeIndex = ((index % pool.length) + pool.length) % pool.length
  const entry = pool[safeIndex]
  if (entry.kind === 'builtin') {
    const found = findBuiltinPhoto(entry.assetKey)
    if (!found) return false
    useAmbient.setState({
      bingIndex: safeIndex,
      photoLoading: false,
      currentPhoto: {
        id: found.id,
        source: 'builtin',
        title: found.title,
        scene: found.scene,
        assetKey: found.assetKey,
        src: found.src,
      },
    })
    return true
  }
  const item = entry.item
  const seq = ++photoLoadSeq
  useAmbient.setState({ photoLoading: true, bingIndex: safeIndex })
  try {
    const src = await resolveWallpaperData(item.id)
    if (seq !== photoLoadSeq) return false
    useAmbient.setState({
      currentPhoto: {
        id: item.id,
        source: 'bing',
        title: item.title,
        credit: item.credit,
        scene: (item.scene as Scene | null) ?? null,
        assetKey: null,
        src,
      },
      photoLoading: false,
    })
    return true
  } catch {
    if (seq === photoLoadSeq) useAmbient.setState({ photoLoading: false })
    return false
  }
}

async function showFavoriteWallpaperAt(index: number): Promise<boolean> {
  const items = useAmbient.getState().favoriteWallpapers
  if (!items.length) return false
  const safeIndex = ((index % items.length) + items.length) % items.length
  const item = items[safeIndex]
  if (item.source === 'builtin') {
    const found = findBuiltinPhoto(item.assetKey ?? item.id)
    if (!found) return false
    useAmbient.setState({
      favoritePhotoIndex: safeIndex,
      currentPhoto: {
        id: found.id,
        source: 'builtin',
        title: found.title,
        scene: found.scene,
        assetKey: found.assetKey,
        src: found.src,
      },
    })
    return true
  }
  const seq = ++photoLoadSeq
  useAmbient.setState({ photoLoading: true, favoritePhotoIndex: safeIndex })
  try {
    const src = await resolveWallpaperData(item.id)
    if (seq !== photoLoadSeq) return false
    useAmbient.setState({
      currentPhoto: {
        id: item.id,
        source: 'bing',
        title: item.title,
        credit: item.credit,
        scene: null,
        assetKey: null,
        src,
      },
      photoLoading: false,
    })
    return true
  } catch {
    if (seq === photoLoadSeq) useAmbient.setState({ photoLoading: false })
    return false
  }
}

function showBuiltinPhotoAt(scene: Scene, index: number) {
  const pool = orderedBuiltinPhotos(scene)
  const safeIndex = ((index % pool.length) + pool.length) % pool.length
  const chosen = pool[safeIndex]
  useAmbient.setState({
    builtinPhotoIndex: safeIndex,
    currentPhoto: {
      id: chosen.id,
      source: 'builtin',
      title: chosen.title,
      scene: chosen.scene,
      assetKey: chosen.assetKey,
      src: chosen.src,
    },
  })
}

export async function refreshAmbientFavorites() {
  if (!isTauri()) return
  try {
    const [wallpapers, quotes] = await Promise.all([
      listFavoriteWallpapers(),
      listFavoriteQuotes(),
    ])
    useAmbient.setState({
      favoriteWallpapers: Array.isArray(wallpapers) ? wallpapers : [],
      favoriteQuotes: Array.isArray(quotes) ? quotes : [],
      hydrated: true,
    })
  } catch {
    useAmbient.setState({ hydrated: true })
  }
}

export async function ensureBingPool(force = false): Promise<BingWallpaperMeta[]> {
  if (!isTauri()) return []
  const existing = useAmbient.getState().bingItems
  if (!force && existing.length > 0) return existing
  try {
    const fetched = await fetchBingWallpapers(force)
    const bingItems = Array.isArray(fetched) ? fetched : []
    useAmbient.setState({ bingItems })
    return bingItems
  } catch {
    return useAmbient.getState().bingItems
  }
}

export async function syncPhotoForSource(source: WallpaperSource, scene: Scene) {
  if (source === 'builtin' || !isTauri()) {
    showBuiltinPhotoAt(scene, 0)
    return
  }
  if (source === 'favorites') {
    const ok = await showFavoriteWallpaperAt(0)
    if (!ok) showBuiltinPhotoAt(scene, 0)
    return
  }
  if (source === 'bing') {
    const items = await ensureBingPool(false)
    if (items.length > 0) {
      const ok = await showBingPoolAt(scene, 0)
      if (ok) return
    }
    showBuiltinPhotoAt(scene, 0)
  }
}

export async function nextAmbientPhoto(scene = useVisual.getState().scene, source = useVisual.getState().wallpaperSource) {
  useAmbient.setState({ lastRotatedAt: Date.now() })
  if (source === 'favorites') {
    const favs = useAmbient.getState().favoriteWallpapers
    if (favs.length > 0) {
      const ok = await showFavoriteWallpaperAt(useAmbient.getState().favoritePhotoIndex + 1)
      if (ok) return
    }
  }
  if (source === 'bing' && isTauri()) {
    const items = await ensureBingPool(false)
    if (items.length > 0) {
      const ok = await showBingPoolAt(scene, useAmbient.getState().bingIndex + 1)
      if (ok) return
    }
  }
  showBuiltinPhotoAt(scene, useAmbient.getState().builtinPhotoIndex + 1)
}

export async function blockCurrentPhoto(scene = useVisual.getState().scene) {
  const current = useAmbient.getState().currentPhoto
  if (current.source !== 'bing') return
  if (isTauri()) {
    const nextFavs = await blockWallpaper(current.id)
    useAmbient.setState(state => ({
      bingItems: state.bingItems.filter(item => item.id !== current.id),
      favoriteWallpapers: Array.isArray(nextFavs) ? nextFavs : state.favoriteWallpapers,
    }))
  } else {
    useAmbient.setState(state => ({
      bingItems: state.bingItems.filter(item => item.id !== current.id),
      favoriteWallpapers: state.favoriteWallpapers.filter(item => item.id !== current.id),
    }))
  }
  photoDataCache.delete(current.id)
  await nextAmbientPhoto(scene, useVisual.getState().wallpaperSource)
}

export async function selectFavoriteWallpaper(item: FavoriteWallpaper) {
  const index = useAmbient.getState().favoriteWallpapers.findIndex(fav => fav.id === item.id)
  if (index >= 0) {
    await showFavoriteWallpaperAt(index)
    useAmbient.setState({ lastRotatedAt: Date.now() })
  }
}

export async function toggleFavoriteCurrentPhoto(): Promise<boolean> {
  const { currentPhoto, favoriteWallpapers } = useAmbient.getState()
  if (!isTauri()) {
    const exists = favoriteWallpapers.some(item => item.id === currentPhoto.id)
    const next = exists
      ? favoriteWallpapers.filter(item => item.id !== currentPhoto.id)
      : [
          {
            id: currentPhoto.id,
            source: currentPhoto.source,
            title: currentPhoto.title,
            credit: currentPhoto.credit ?? null,
            scene: currentPhoto.scene ?? null,
            fileName: null,
            assetKey: currentPhoto.assetKey ?? null,
            createdAt: Math.floor(Date.now() / 1000),
          },
          ...favoriteWallpapers,
        ]
    useAmbient.setState({ favoriteWallpapers: next })
    return !exists
  }
  const result = await toggleFavoriteWallpaper({
    id: currentPhoto.id,
    source: currentPhoto.source,
    title: currentPhoto.title,
    credit: currentPhoto.credit ?? null,
    scene: currentPhoto.scene ?? null,
    assetKey: currentPhoto.assetKey ?? null,
  })
  useAmbient.setState({ favoriteWallpapers: result.items })
  return result.favorited
}

export async function removeFavoriteWallpaper(item: FavoriteWallpaper) {
  if (!isTauri()) {
    useAmbient.setState(state => ({
      favoriteWallpapers: state.favoriteWallpapers.filter(entry => entry.id !== item.id),
    }))
    return
  }
  const result = await toggleFavoriteWallpaper({
    id: item.id,
    source: item.source,
    title: item.title,
    credit: item.credit,
    scene: item.scene,
    assetKey: item.assetKey,
  })
  useAmbient.setState({ favoriteWallpapers: result.items })
}

function showBuiltinQuoteNext(scene: Scene) {
  const list = weatherQuotes[scene]
  const nextIndex = (useAmbient.getState().builtinQuoteIndex + 1) % list.length
  useAmbient.setState({
    builtinQuoteIndex: nextIndex,
    currentQuote: {
      text: list[nextIndex],
      author: null,
      source: 'builtin',
      scene,
    },
  })
}

async function pullOnlineQuote(provider: 'hitokoto' | 'jinrishici'): Promise<OnlineQuote | null> {
  if (!isTauri()) return null
  const buffer = useAmbient.getState().onlineQuoteBuffer
  const bufferedIndex = buffer.findIndex(item => item.source === provider)
  if (bufferedIndex >= 0) {
    const picked = buffer[bufferedIndex]
    const remaining = [...buffer.slice(0, bufferedIndex), ...buffer.slice(bufferedIndex + 1)]
    useAmbient.setState({ onlineQuoteBuffer: remaining })
    void fetchOnlineQuote(provider)
      .then(fresh => {
        if (!fresh?.text) return
        useAmbient.setState(state => ({
          onlineQuoteBuffer: [...state.onlineQuoteBuffer.slice(-5), fresh],
        }))
      })
      .catch(() => undefined)
    return picked
  }
  try {
    const fresh = await fetchOnlineQuote(provider)
    return fresh?.text ? fresh : null
  } catch {
    return null
  }
}

export async function nextAmbientQuote(scene = useVisual.getState().scene, source = useVisual.getState().quoteSource) {
  useAmbient.setState({ lastRotatedAt: Date.now() })
  if (source === 'favorites') {
    const favs = useAmbient.getState().favoriteQuotes
    if (favs.length > 0) {
      const nextIndex = (useAmbient.getState().favoriteQuoteIndex + 1) % favs.length
      const chosen = favs[nextIndex]
      useAmbient.setState({
        favoriteQuoteIndex: nextIndex,
        currentQuote: {
          text: chosen.text,
          author: chosen.author,
          source: 'favorites',
          scene: (chosen.scene as Scene | null) ?? scene,
        },
      })
      return
    }
    showBuiltinQuoteNext(scene)
    return
  }

  if (source === 'builtin' || !isTauri()) {
    showBuiltinQuoteNext(scene)
    return
  }

  let onlineProvider: 'hitokoto' | 'jinrishici' | null = null
  if (source === 'hitokoto' || source === 'jinrishici') {
    onlineProvider = source
  } else if (source === 'mixed') {
    const turn = useAmbient.getState().mixedTurn + 1
    useAmbient.setState({ mixedTurn: turn })
    if (turn % 3 === 1) onlineProvider = 'hitokoto'
    else if (turn % 3 === 2) onlineProvider = 'jinrishici'
  }

  if (!onlineProvider) {
    showBuiltinQuoteNext(scene)
    return
  }

  const seq = ++quoteLoadSeq
  useAmbient.setState({ quoteLoading: true })
  let online = await pullOnlineQuote(onlineProvider)
  if (!online && source === 'mixed') {
    online = await pullOnlineQuote(onlineProvider === 'hitokoto' ? 'jinrishici' : 'hitokoto')
  }
  if (seq !== quoteLoadSeq) return
  if (online) {
    useAmbient.setState({
      quoteLoading: false,
      currentQuote: {
        text: online.text,
        author: online.author,
        source: online.source,
        scene,
      },
    })
  } else {
    useAmbient.setState({ quoteLoading: false })
    showBuiltinQuoteNext(scene)
  }
}

export function selectFavoriteQuote(item: FavoriteQuote) {
  useAmbient.setState({
    currentQuote: {
      text: item.text,
      author: item.author,
      source: 'favorites',
      scene: (item.scene as Scene | null) ?? null,
    },
    lastRotatedAt: Date.now(),
  })
}

export async function toggleFavoriteCurrentQuote(): Promise<boolean> {
  const { currentQuote, favoriteQuotes } = useAmbient.getState()
  if (!isTauri()) {
    const exists = favoriteQuotes.some(item => item.text === currentQuote.text)
    const next = exists
      ? favoriteQuotes.filter(item => item.text !== currentQuote.text)
      : [
          {
            id: `local-${Date.now()}`,
            text: currentQuote.text,
            author: currentQuote.author ?? null,
            source: currentQuote.source,
            scene: currentQuote.scene ?? null,
            createdAt: Math.floor(Date.now() / 1000),
          },
          ...favoriteQuotes,
        ]
    useAmbient.setState({ favoriteQuotes: next })
    return !exists
  }
  const result = await toggleFavoriteQuote({
    text: currentQuote.text,
    author: currentQuote.author ?? null,
    source: currentQuote.source,
    scene: currentQuote.scene ?? null,
  })
  useAmbient.setState({ favoriteQuotes: result.items })
  return result.favorited
}

export async function removeFavoriteQuote(item: FavoriteQuote) {
  if (!isTauri()) {
    useAmbient.setState(state => ({
      favoriteQuotes: state.favoriteQuotes.filter(entry => entry.id !== item.id),
    }))
    return
  }
  const result = await toggleFavoriteQuote({
    text: item.text,
    author: item.author,
    source: item.source,
    scene: item.scene,
  })
  useAmbient.setState({ favoriteQuotes: result.items })
}

export function resetAmbientForTest(scene: Scene = 'sunny') {
  photoDataCache.clear()
  useAmbient.setState({
    currentPhoto: defaultPhotoFor(scene),
    currentQuote: defaultQuoteFor(scene),
    bingItems: [],
    favoriteWallpapers: [],
    favoriteQuotes: [],
    onlineQuoteBuffer: [],
    builtinPhotoIndex: 0,
    bingIndex: 0,
    favoritePhotoIndex: 0,
    builtinQuoteIndex: 0,
    favoriteQuoteIndex: 0,
    mixedTurn: 0,
    photoLoading: false,
    quoteLoading: false,
    hydrated: false,
    lastRotatedAt: Date.now(),
  })
}

export function useAmbientLifecycle() {
  const scene = useVisual(state => state.scene)
  const visible = useVisual(state => state.visible)
  const ready = useVisual(state => state.configReady)
  const wallpaperSource = useVisual(state => state.wallpaperSource)
  const quoteSource = useVisual(state => state.quoteSource)
  const ambientRotation = useVisual(state => state.ambientRotation)

  useEffect(() => {
    if (!ready) return
    void refreshAmbientFavorites()
  }, [ready])

  useEffect(() => {
    if (!ready) return
    void syncPhotoForSource(wallpaperSource, scene)
  }, [ready, wallpaperSource, scene])

  useEffect(() => {
    if (!ready) return
    const state = useAmbient.getState()
    if (quoteSource === 'favorites') {
      if (state.favoriteQuotes.length > 0) {
        const first = state.favoriteQuotes[0]
        useAmbient.setState({
          favoriteQuoteIndex: 0,
          currentQuote: { text: first.text, author: first.author, source: 'favorites', scene },
        })
      } else {
        useAmbient.setState({ builtinQuoteIndex: 0, currentQuote: defaultQuoteFor(scene) })
      }
      return
    }
    if (quoteSource === 'builtin' || !isTauri()) {
      useAmbient.setState({ builtinQuoteIndex: 0, currentQuote: defaultQuoteFor(scene) })
      return
    }
    // 预热在线缓冲池，同时保持初始展示为内置应景句，避免首屏空白
    if (quoteSource === 'hitokoto' || quoteSource === 'jinrishici') {
      void nextAmbientQuote(scene, quoteSource)
    } else if (quoteSource === 'mixed') {
      useAmbient.setState({ builtinQuoteIndex: 0, currentQuote: defaultQuoteFor(scene) })
      if (state.onlineQuoteBuffer.length === 0) {
        void fetchOnlineQuote('hitokoto')
          .then(quote => {
            if (!quote?.text) return
            useAmbient.setState(s => ({ onlineQuoteBuffer: [...s.onlineQuoteBuffer, quote] }))
          })
          .catch(() => undefined)
      }
    }
  }, [ready, quoteSource, scene])

  // 严格遵循 0% 后台 CPU：仅窗口可见时检查时间差与安排单次延时
  useEffect(() => {
    if (!visible || !ready || ambientRotation === 'off') return
    let timer: ReturnType<typeof setTimeout> | undefined
    let disposed = false

    const schedule = () => {
      if (disposed) return
      const now = Date.now()
      const lastAt = useAmbient.getState().lastRotatedAt
      if (shouldRotateAmbient(ambientRotation, lastAt, now)) {
        const { scene: activeScene, wallpaperSource: photoSrc, quoteSource: qSrc } = useVisual.getState()
        useAmbient.setState({ lastRotatedAt: now })
        void nextAmbientPhoto(activeScene, photoSrc)
        void nextAmbientQuote(activeScene, qSrc)
      }
      const delay = nextRotationDelayMs(ambientRotation, useAmbient.getState().lastRotatedAt, Date.now())
      if (delay !== null) {
        timer = setTimeout(schedule, delay)
      }
    }

    schedule()
    return () => {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [visible, ready, ambientRotation])
}

export function resolvePhotoSourceLabel(source: 'builtin' | 'bing'): string {
  return source === 'bing' ? '必应风景精选' : '内置天气实景'
}

export function resolveQuoteSourceLabel(source: string): string {
  if (source === 'hitokoto') return 'Hitokoto 一言'
  if (source === 'jinrishici') return '今日诗词'
  if (source === 'favorites') return '我的收藏'
  return '内置治愈句'
}
