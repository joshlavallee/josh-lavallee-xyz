import type { Control } from '../core/experience'
import { create } from './dom'

export function renderControl(control: Control): HTMLElement {
  if (control.kind === 'action') {
    return create('button', { class: 'button wide', type: 'button', onclick: () => control.onPress() }, control.label)
  }
  if (control.kind === 'range') {
    const digits = control.step < 0.1 ? 2 : 1
    const output = create('output', {}, control.value.toFixed(digits))
    const input = create('input', {
      type: 'range', 'aria-label': control.label, min: control.min, max: control.max, step: control.step, value: control.value,
      oninput: () => {
        control.onChange(input.valueAsNumber)
        output.textContent = input.valueAsNumber.toFixed(digits)
      },
    })
    return create('label', { class: 'range' }, create('span', {}, control.label, output), input)
  }

  const buttons = control.options.map((option) => {
    const swatches = option.swatches
      ? [create('span', { class: 'swatches', 'aria-hidden': 'true' }, ...option.swatches.map((color) => create('i', { style: `background:${color}` })))]
      : []
    const button = create('button', {
      class: 'button', type: 'button', 'aria-pressed': String(option.value === control.value),
      onclick: () => {
        buttons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)))
        control.onChange(option.value)
      },
    }, ...swatches, option.label)
    return button
  })
  return create('div', { class: 'choice', role: 'group', 'aria-label': control.label },
    create('span', { class: 'heading' }, control.label), create('div', { class: 'choice-options' }, ...buttons))
}
