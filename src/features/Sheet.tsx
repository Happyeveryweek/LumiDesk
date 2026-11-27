import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react'
import { X } from 'lucide-react'

export function Sheet({ title, onClose, children, bodyRef }: {
  title: ReactNode; onClose: () => void; children: ReactNode; bodyRef?: Ref<HTMLDivElement>
}) {
  const heading = useId()
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    sheet.current?.focus({ preventScroll: true })
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }) }
  }, [])
  return <section ref={sheet} className="drawer-panel" role="dialog" aria-labelledby={heading} tabIndex={-1}>
    <header className="drawer-header">
      <h2 className="drawer-title" id={heading}>{title}</h2>
      <button className="icon-btn" type="button" data-tip="关闭" data-tip-pos="bottom" aria-label="关闭抽屉" onClick={onClose}><X size={15} /></button>
    </header>
    <div ref={bodyRef} className="drawer-scroll sheet-body">{children}</div>
  </section>
}
