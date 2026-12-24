import { beforeEach, expect, test } from 'vitest'
import { giveFocus } from './focusOnClick'

const at = (id: string) => document.getElementById(id)!
const click = (id: string, detail = 1) => giveFocus({ target: at(id), detail })
const focused = () => document.activeElement?.id

beforeEach(() => {
  document.body.innerHTML = `
    <textarea id="text"></textarea>
    <button id="row"><span id="label">Lab 4 report</span></button>
    <div id="dialog" tabindex="-1"><button id="close"></button></div>
    <p id="words">Nothing to press</p>`
})

test('what was clicked has the focus when nothing had it', () => {
  click('label')
  expect(focused()).toBe('row')
})

test('in a dialog too, which has it until then', () => {
  at('dialog').focus()
  click('close')
  expect(focused()).toBe('close')
})

test('a text field that kept the focus keeps it', () => {
  at('text').focus()
  click('row')
  expect(focused()).toBe('text')
})

test('nothing moves for a click by script, or on something that is no control', () => {
  click('row', 0)
  click('words')
  expect(document.activeElement).toBe(document.body)
})
