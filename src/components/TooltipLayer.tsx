import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useVisual } from '../stores/runtime'

const SHOW_DELAY_MS = 240
const WARM_DELAY_MS = 60
const WARM_WINDOW_MS = 360
const VIEWPORT_MARGIN = 8
const OFFSET_Y = 8

type TipState = {
  target: HTMLElement
  text: string
  sub?: string
  preferPos?: 'top' | 'bottom'
}

type LayoutPos = {
  left: number
  top: number
  placement: 'top' | 'bottom'
  arrowX: number
  ready: boolean
}

function isTruncated(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1
}

function readTip(target: HTMLElement): TipState | null {
  const text = target.dataset.tip?.trim()
  if (!text) return null
  if (target.dataset.tipTruncated === 'true' && !isTruncated(target)) return null
  const sub = target.dataset.tipSub?.trim() || undefined
  const preferPos = target.dataset.tipPos === 'bottom' ? 'bottom' : target.dataset.tipPos === 'top' ? 'top' : undefined
  return { target, text, sub, preferPos }
}

export function TooltipLayer() {
  const visible = useVisual(s => s.visible)
  const [tip, setTip] = useState<TipState | null>(null)
  const [pos, setPos] = useState<LayoutPos>({ left: 0, top: 0, placement: 'top', arrowX: 16, ready: false })
  const tipRef = useRef<HTMLDivElement>(null)
  const activeTarget = useRef<HTMLElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const isOpenRef = useRef(false)
  const lastShownAt = useRef(0)

  const clearTimer = () => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current)
      timerRef.current = undefined
    }
  }

  const dismiss = (recordWarm = true) => {
    clearTimer()
    activeTarget.current = null
    if (isOpenRef.current && recordWarm) lastShownAt.current = Date.now()
    isOpenRef.current = false
    setTip(null)
  }

  useEffect(() => {
    if (!visible) dismiss(false)
  }, [visible])

  useEffect(() => {
    const schedule = (target: HTMLElement, immediate = false) => {
      const next = readTip(target)
      if (!next) {
        dismiss(false)
        return
      }
      clearTimer()
      activeTarget.current = target
      const warm = isOpenRef.current || Date.now() - lastShownAt.current < WARM_WINDOW_MS
      const delay = immediate ? 0 : warm ? WARM_DELAY_MS : SHOW_DELAY_MS
      timerRef.current = setTimeout(() => {
        timerRef.current = undefined
        if (activeTarget.current !== target || !target.isConnected) return
        const fresh = readTip(target)
        if (!fresh) {
          isOpenRef.current = false
          setTip(null)
          return
        }
        isOpenRef.current = true
        lastShownAt.current = Date.now()
        setPos(prev => ({ ...prev, ready: false }))
        setTip(fresh)
      }, delay)
    }

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const el = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (!el) {
        if (activeTarget.current) dismiss(true)
        return
      }
      if (el === activeTarget.current) return
      schedule(el)
    }

    const onPointerOut = (event: PointerEvent) => {
      const current = activeTarget.current
      if (!current) return
      const related = event.relatedTarget instanceof Element ? event.relatedTarget.closest<HTMLElement>('[data-tip]') : null
      if (related === current) return
      if (related) {
        schedule(related)
      } else {
        dismiss(true)
      }
    }

    const onPointerDown = () => dismiss(false)
    const onScroll = () => dismiss(false)
    const onBlur = () => dismiss(false)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss(false)
    }

    const onFocusIn = (event: FocusEvent) => {
      const el = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (!el) return
      try {
        if (!el.matches(':focus-visible')) return
      } catch {
        return
      }
      schedule(el, true)
    }

    const onFocusOut = () => dismiss(false)

    document.addEventListener('pointerover', onPointerOver)
    document.addEventListener('pointerout', onPointerOut)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('scroll', onScroll, true)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    window.addEventListener('blur', onBlur)
    return () => {
      clearTimer()
      document.removeEventListener('pointerover', onPointerOver)
      document.removeEventListener('pointerout', onPointerOut)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useLayoutEffect(() => {
    if (!tip || !tipRef.current) return
    if (!tip.target.isConnected) {
      setTip(null)
      return
    }
    const targetRect = tip.target.getBoundingClientRect()
    const tipRect = tipRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const centerX = targetRect.left + targetRect.width / 2

    const canTop = targetRect.top - tipRect.height - OFFSET_Y >= VIEWPORT_MARGIN
    const canBottom = targetRect.bottom + OFFSET_Y + tipRect.height <= vh - VIEWPORT_MARGIN
    let placement: 'top' | 'bottom' = tip.preferPos ?? 'top'
    if (placement === 'top' && !canTop && canBottom) placement = 'bottom'
    else if (placement === 'bottom' && !canBottom && canTop) placement = 'top'

    const rawTop = placement === 'top'
      ? targetRect.top - tipRect.height - OFFSET_Y
      : targetRect.bottom + OFFSET_Y
    const top = Math.max(VIEWPORT_MARGIN, Math.min(vh - tipRect.height - VIEWPORT_MARGIN, rawTop))

    const rawLeft = centerX - tipRect.width / 2
    const left = Math.max(VIEWPORT_MARGIN, Math.min(vw - tipRect.width - VIEWPORT_MARGIN, rawLeft))
    const arrowX = Math.max(12, Math.min(tipRect.width - 12, centerX - left))

    setPos({ left: Math.round(left), top: Math.round(top), placement, arrowX: Math.round(arrowX), ready: true })
  }, [tip])

  if (!tip) return null

  return <div
    ref={tipRef}
    role="tooltip"
    className={`lumi-tooltip${pos.ready ? ' is-ready' : ''}`}
    data-placement={pos.placement}
    style={{
      left: `${pos.left}px`,
      top: `${pos.top}px`,
      '--tip-arrow-x': `${pos.arrowX}px`,
    } as CSSProperties}
  >
    <span className="lumi-tooltip-title">{tip.text}</span>
    {tip.sub && <span className="lumi-tooltip-sub">{tip.sub}</span>}
  </div>
}
