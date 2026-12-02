import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { FieldPopup, revealOption } from './FieldPopup'

export function SelectField<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef({ text: '', at: -Infinity })
  const [active, setActive] = useState<number | null>(null)
  const open = active !== null
  const selected = options.findIndex(option => option.value === value)
  const close = useCallback(() => {
    setActive(null)
    search.current.text = ''
  }, [])
  const choose = (index: number) => {
    const option = options[index]
    if (option && option.value !== value) onChange(option.value)
    close()
    trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (active === null) return
    const list = document.getElementById(id)?.querySelector<HTMLElement>('.field-popup-scroll')
    const option = document.getElementById(`${id}-${active}`)
    if (list && option) revealOption(list, option)
  }, [active, id])

  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return
    const start = Math.max(0, selected)
    switch (event.key) {
      case 'Escape':
        if (!open) return
        event.stopPropagation()
        close()
        trigger.current?.focus({ preventScroll: true })
        break
      case 'Enter':
      case ' ':
        if (open) choose(active)
        else setActive(start)
        break
      case 'ArrowDown':
        setActive(open ? Math.min(options.length - 1, active + 1) : start)
        break
      case 'ArrowUp':
        setActive(open ? Math.max(0, active - 1) : start)
        break
      case 'Home':
        setActive(0)
        break
      case 'End':
        setActive(options.length - 1)
        break
      default: {
        if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return
        const now = performance.now()
        const key = event.key.toLocaleLowerCase()
        const text = now - search.current.at < 700 ? search.current.text + key : key
        search.current = { text, at: now }
        const startIndex = text.length === 1 ? (active ?? selected) + 1 : (active ?? start)
        for (let step = 0; step < options.length; step++) {
          const index = (startIndex + step) % options.length
          if (options[index].label.toLocaleLowerCase().startsWith(text)) {
            setActive(index)
            break
          }
        }
      }
    }
    event.preventDefault()
  }

  return <>
    <button ref={trigger} type="button" className="select-field" role="combobox" aria-label={label}
      aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={open ? `${id}-${active}` : undefined} disabled={!options.length}
      onClick={() => open ? close() : setActive(Math.max(0, selected))} onKeyDown={handleKey}>
      <span>{options[selected]?.label ?? '请选择'}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <FieldPopup id={id} label={label} role="listbox" anchor={trigger} onClose={close} onKeyDown={handleKey}>
      {options.map((option, index) => <div key={option.value} id={`${id}-${index}`} role="option"
        className="popup-option" aria-selected={index === selected} data-active={index === active}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span>{option.label}</span>{index === selected && <Check size={13} aria-hidden="true" />}
      </div>)}
    </FieldPopup>}
  </>
}
