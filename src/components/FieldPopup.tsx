import { useLayoutEffect, useRef, type KeyboardEventHandler, type ReactNode, type RefObject } from 'react'

export function FieldPopup({ id, label, role, anchor, onClose, onKeyDown, children }: {
  id: string; label: string; role: 'listbox' | 'dialog'
  anchor: RefObject<HTMLElement | null>; onClose: () => void
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>; children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const popup = ref.current
    const content = scroll.current
    const trigger = anchor.current
    const container = popup?.offsetParent
    const scrollBody = trigger?.closest('.drawer-scroll')
    if (!popup || !content || !trigger || !(container instanceof HTMLElement)) return
    const style = getComputedStyle(popup)
    const gap = parseFloat(style.getPropertyValue('--popup-gap'))
    const inset = parseFloat(style.getPropertyValue('--popup-viewport-inset'))
    const heightLimit = parseFloat(style.getPropertyValue('--popup-height-limit')) || Infinity

    const place = () => {
      const bounds = container.getBoundingClientRect()
      const viewport = scrollBody?.getBoundingClientRect() ?? bounds
      const button = trigger.getBoundingClientRect()
      if (button.bottom <= viewport.top || button.top >= viewport.bottom) {
        onClose()
        return
      }
      const viewportTop = viewport.top + inset
      const viewportBottom = viewport.bottom - inset
      popup.style.minWidth = `${button.width}px`
      popup.style.maxWidth = `${bounds.width - inset * 2}px`
      const width = popup.offsetWidth
      const below = Math.max(0, viewportBottom - button.bottom - gap)
      const above = Math.max(0, button.top - viewportTop - gap)
      const height = Math.min(heightLimit, content.scrollHeight + popup.offsetHeight - content.clientHeight)
      const opensAbove = below < height && above > below
      popup.style.setProperty('--popup-available-height', `${opensAbove ? above : below}px`)
      const nearRight = button.left - bounds.left > bounds.right - button.right
      const alignedLeft = nearRight ? button.right - width : button.left
      const left = Math.max(bounds.left + inset, Math.min(alignedLeft, bounds.right - inset - width))
      popup.style.left = `${left - bounds.left}px`
      popup.style.top = `${(opensAbove ? button.top - gap - popup.offsetHeight : button.bottom + gap) - bounds.top}px`
    }
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !trigger.contains(event.target) && !popup.contains(event.target)) onClose()
    }
    place()
    popup.querySelector<HTMLElement>('[data-popup-focus]')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(place)
    observer.observe(popup)
    scrollBody?.addEventListener('scroll', place)
    window.addEventListener('resize', place)
    window.addEventListener('blur', onClose)
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      observer.disconnect()
      scrollBody?.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
      window.removeEventListener('blur', onClose)
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [anchor, onClose])

  return <div ref={ref} id={id} role={role} aria-label={label} onKeyDown={onKeyDown}
    className={`field-popup ${role === 'listbox' ? 'field-popup-list' : 'field-popup-detail'}`}>
    <div ref={scroll} className="field-popup-scroll" tabIndex={role === 'listbox' ? -1 : undefined}>{children}</div>
  </div>
}

export function revealOption(list: HTMLElement, option: HTMLElement) {
  const bounds = list.getBoundingClientRect()
  const row = option.getBoundingClientRect()
  const padding = parseFloat(getComputedStyle(list).scrollPaddingBlockStart) || 0
  if (row.top < bounds.top + padding) list.scrollTop += row.top - bounds.top - padding
  if (row.bottom > bounds.bottom - padding) list.scrollTop += row.bottom - bounds.bottom + padding
}
