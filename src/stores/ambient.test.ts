import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildBingScenePool,
  dayPeriodKey,
  nextAmbientPhoto,
  nextAmbientQuote,
  nextRotationDelayMs,
  resetAmbientForTest,
  shouldRotateAmbient,
  toggleFavoriteCurrentPhoto,
  toggleFavoriteCurrentQuote,
  useAmbient,
} from './ambient'
import { weatherQuotes } from '../theme/weatherQuotes'
import { useVisual } from './runtime'

beforeEach(() => {
  useVisual.setState({
    scene: 'sunny',
    wallpaperSource: 'builtin',
    quoteSource: 'builtin',
    ambientRotation: '1h',
  })
  resetAmbientForTest('sunny')
})

afterEach(() => {
  resetAmbientForTest('sunny')
})

describe('ambient store and rotation timing', () => {
  it('provides 18 unique built-in quotes per weather scene', () => {
    for (const quotes of Object.values(weatherQuotes)) {
      expect(quotes.length).toBeGreaterThanOrEqual(18)
      expect(new Set(quotes).size).toBe(quotes.length)
    }
  })

  it('evaluates fixed interval, day-period, and daily rotation rules accurately', () => {
    const t0 = new Date(2026, 11, 14, 10, 30, 0).getTime()
    expect(shouldRotateAmbient('off', t0, t0 + 86_400_000)).toBe(false)
    expect(shouldRotateAmbient('15m', t0, t0 + 14 * 60_000)).toBe(false)
    expect(shouldRotateAmbient('15m', t0, t0 + 15 * 60_000)).toBe(true)
    expect(shouldRotateAmbient('30m', t0, t0 + 30 * 60_000)).toBe(true)
    expect(shouldRotateAmbient('1h', t0, t0 + 60 * 60_000)).toBe(true)

    // 10:30 (morning) -> 11:05 (afternoon) crosses period boundary
    const tAfternoon = new Date(2026, 11, 14, 11, 5, 0).getTime()
    expect(dayPeriodKey(new Date(t0))).not.toBe(dayPeriodKey(new Date(tAfternoon)))
    expect(shouldRotateAmbient('period', t0, tAfternoon)).toBe(true)
    expect(shouldRotateAmbient('daily', t0, tAfternoon)).toBe(false)

    // Next day crosses daily boundary
    const tNextDay = new Date(2026, 11, 15, 0, 1, 0).getTime()
    expect(shouldRotateAmbient('daily', t0, tNextDay)).toBe(true)

    expect(nextRotationDelayMs('off', t0, t0)).toBeNull()
    expect(nextRotationDelayMs('15m', t0, t0 + 5 * 60_000)).toBe(10 * 60_000)
    expect(nextRotationDelayMs('period', t0, t0)).toBe(30 * 60_000 + 1000)
  })

  it('cycles built-in photos and quotes and toggles favorites locally', async () => {
    const firstPhoto = useAmbient.getState().currentPhoto
    await nextAmbientPhoto('sunny', 'builtin')
    const secondPhoto = useAmbient.getState().currentPhoto
    expect(secondPhoto.id).not.toBe(firstPhoto.id)

    const favPhotoAdded = await toggleFavoriteCurrentPhoto()
    expect(favPhotoAdded).toBe(true)
    expect(useAmbient.getState().favoriteWallpapers.some(item => item.id === secondPhoto.id)).toBe(true)
    const favPhotoRemoved = await toggleFavoriteCurrentPhoto()
    expect(favPhotoRemoved).toBe(false)
    expect(useAmbient.getState().favoriteWallpapers).toHaveLength(0)

    const firstQuote = useAmbient.getState().currentQuote.text
    await nextAmbientQuote('sunny', 'builtin')
    const secondQuote = useAmbient.getState().currentQuote.text
    expect(secondQuote).not.toBe(firstQuote)

    const favQuoteAdded = await toggleFavoriteCurrentQuote()
    expect(favQuoteAdded).toBe(true)
    expect(useAmbient.getState().favoriteQuotes.some(item => item.text === secondQuote)).toBe(true)
    const favQuoteRemoved = await toggleFavoriteCurrentQuote()
    expect(favQuoteRemoved).toBe(false)
    expect(useAmbient.getState().favoriteQuotes).toHaveLength(0)
  })

  it('prioritizes weather-matched Bing scenic photos and falls back to matching built-in scene first when absent', () => {
    const bingItems = [
      { id: 'bing-snow', title: '喀纳斯冬雪', credit: '', startDate: '20261206', fileName: 'a.jpg', scene: 'snow', imageUrl: '' },
      { id: 'bing-sunny', title: '喜马拉雅晴峰', credit: '', startDate: '20261210', fileName: 'b.jpg', scene: 'sunny', imageUrl: '' },
    ]
    const snowPool = buildBingScenePool(bingItems, 'snow')
    expect(snowPool[0]).toEqual({ kind: 'bing', item: bingItems[0] })

    // No rainy Bing photo -> built-in rain photo takes slot 0 before other Bing landscapes
    const rainPool = buildBingScenePool(bingItems, 'rain')
    expect(rainPool[0]).toEqual({ kind: 'builtin', assetKey: 'rain-1' })
    expect(rainPool.some(entry => entry.kind === 'bing' && entry.item.id === 'bing-sunny')).toBe(true)
  })
})
