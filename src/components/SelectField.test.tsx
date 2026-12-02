import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SelectField } from './SelectField'

const options = [
  { value: 'soft', label: '柔和极简' },
  { value: 'normal', label: '标准氛围' },
  { value: 'rich', label: '沉浸浓郁' },
]

afterEach(cleanup)

it('previews options with the keyboard and keeps Escape inside the open dropdown', () => {
  const change = vi.fn()
  const closeDrawer = vi.fn()
  const view = render(<div onKeyDown={event => { if (event.key === 'Escape') closeDrawer() }}>
    <SelectField label="粒子视觉强度" options={options} value="normal" onChange={change} />
  </div>)
  const trigger = view.getByRole('combobox', { name: '粒子视觉强度' })
  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  fireEvent.keyDown(trigger, { key: 'End' })
  expect(trigger.getAttribute('aria-activedescendant')).toBe(view.getByRole('option', { name: '沉浸浓郁' }).id)
  expect(view.getByRole('option', { selected: true }).textContent).toBe('标准氛围')
  fireEvent.keyDown(trigger, { key: 'Escape' })
  expect(view.queryByRole('listbox')).toBeNull()
  expect(change).not.toHaveBeenCalled()
  expect(closeDrawer).not.toHaveBeenCalled()
  fireEvent.keyDown(trigger, { key: 'Escape' })
  expect(closeDrawer).toHaveBeenCalledOnce()
  fireEvent.keyDown(trigger, { key: 'Home' })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  expect(change).toHaveBeenCalledExactlyOnceWith('soft')
})

it('disables an empty dropdown and never submits a surrounding form', () => {
  const submit = vi.fn()
  const change = vi.fn()
  const view = render(<form onSubmit={submit}>
    <SelectField label="选择省份" options={options} value="soft" onChange={change} />
    <SelectField label="选择城市" options={[]} value="" onChange={change} />
  </form>)
  expect((view.getByRole('combobox', { name: '选择城市' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(view.getByRole('combobox', { name: '选择省份' }))
  fireEvent.click(view.getByRole('option', { name: '沉浸浓郁' }))
  expect(change).toHaveBeenCalledExactlyOnceWith('rich')
  expect(submit).not.toHaveBeenCalled()
})
