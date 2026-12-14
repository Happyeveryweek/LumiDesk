import { invoke } from '@tauri-apps/api/core'

export interface BingWallpaperMeta {
  id: string
  title: string
  credit: string
  startDate: string
  fileName: string
  scene?: string | null
  imageUrl: string
}

export interface FavoriteWallpaper {
  id: string
  source: 'builtin' | 'bing'
  title: string
  credit: string | null
  scene: string | null
  fileName: string | null
  assetKey: string | null
  createdAt: number
}

export interface FavoriteWallpaperInput {
  id: string
  source: 'builtin' | 'bing'
  title: string
  credit?: string | null
  scene?: string | null
  assetKey?: string | null
}

export interface ToggleFavoriteWallpaperResult {
  favorited: boolean
  items: FavoriteWallpaper[]
}

export interface OnlineQuote {
  text: string
  author: string | null
  source: 'hitokoto' | 'jinrishici'
}

export interface FavoriteQuote {
  id: string
  text: string
  author: string | null
  source: string
  scene: string | null
  createdAt: number
}

export interface FavoriteQuoteInput {
  text: string
  author?: string | null
  source: string
  scene?: string | null
}

export interface ToggleFavoriteQuoteResult {
  favorited: boolean
  items: FavoriteQuote[]
}

export const fetchBingWallpapers = (force = false) =>
  invoke<BingWallpaperMeta[]>('fetch_bing_wallpapers', { force })

export const loadWallpaperData = (id: string) =>
  invoke<string>('load_wallpaper_data', { id })

export const listFavoriteWallpapers = () =>
  invoke<FavoriteWallpaper[]>('list_favorite_wallpapers')

export const toggleFavoriteWallpaper = (input: FavoriteWallpaperInput) =>
  invoke<ToggleFavoriteWallpaperResult>('toggle_favorite_wallpaper', { input })

export const blockWallpaper = (id: string) =>
  invoke<FavoriteWallpaper[]>('block_wallpaper', { id })

export const fetchOnlineQuote = (source: 'hitokoto' | 'jinrishici') =>
  invoke<OnlineQuote>('fetch_online_quote', { source })

export const listFavoriteQuotes = () =>
  invoke<FavoriteQuote[]>('list_favorite_quotes')

export const toggleFavoriteQuote = (input: FavoriteQuoteInput) =>
  invoke<ToggleFavoriteQuoteResult>('toggle_favorite_quote', { input })
