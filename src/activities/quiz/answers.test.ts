import { expect, it } from 'vitest'
import { pastedHtml } from './answers'

it('takes only the editor’s own formatting from a page', () => {
  const page = '<h2 style="color:red">Title</h2><p onclick="x()">A <b>bold</b> word</p>'
  expect(pastedHtml(page)).toBe('<p>Title</p><p>A <b>bold</b> word</p>')
})

it('takes code from an editor as its text, which has the lines and the indentation', () => {
  const code =
    '<div style="font-family: Consolas; white-space: pre;"><div>def f(x):</div><div>    return x</div></div>'
  expect(pastedHtml(code)).toBeNull()
  expect(pastedHtml('')).toBeNull()
  // One that comes as preformatted text keeps both by itself.
  const pre = '<pre style="white-space: pre-wrap">if x:\n    y()</pre>'
  expect(pastedHtml(pre)).toBe('<pre>if x:\n    y()</pre>')
})
