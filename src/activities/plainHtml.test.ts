import { describe, expect, it } from 'vitest'
import { editableText, isEditMade, isPlainHtml, textToHtml } from './plainHtml'

describe('a post that can be edited as plain text', () => {
  it.each([
    ['<div class="text_to_html">Hello<br />again</div>'],
    ['<p dir="ltr" style="text-align: left;">One</p><p>Two</p>'],
    ['<p>See <a href="https://cv.upt.ro/">https://cv.upt.ro</a></p>'],
  ])('%s', (html) => expect(isPlainHtml(html)).toBe(true))

  it.each([
    ['<p>With <strong>weight</strong></p>'],
    ['<p><img src="a.png" alt="" /></p>'],
    ['<p>See <a href="https://cv.upt.ro/">the page</a></p>'],
    ['<ul><li>one</li></ul>'],
    ['<p style="color: red">Red</p>'],
  ])('but not one that would lose something: %s', (html) => expect(isPlainHtml(html)).toBe(false))
})

describe('text on its way to a post and back', () => {
  const there = (typed: string) => editableText(textToHtml(typed))

  it('stays as it was typed, with what looks like tags', () => {
    const typed = 'if (a <b && c> d) return\nvector<i> x; // use <br>'
    expect(there(typed)).toBe(typed)
  })

  it('keeps the indentation of code, also when it is edited again', () => {
    const python = 'def f(x):\n    if x > 0:\n        return x   # positive\n    return -x'
    const html = textToHtml(python)
    expect(html).toContain('<p>&nbsp;&nbsp;&nbsp;&nbsp;if x &gt; 0:</p>')
    expect(isPlainHtml(html)).toBe(true)
    expect(there(python)).toBe(python)
    expect(textToHtml(there(python))).toBe(html)
    expect(there('\tone tab')).toBe('    one tab')
  })
})

describe('whether an edit was made', () => {
  it.each([
    ['the new text', 'a == b', 'a = b', 'a == b', true],
    ['the new text, spaced by Moodle', 'x  is\n\ngood ', 'x is bad', 'x is\ngood', true],
    ['still the old text, with the same words', 'a = b', 'a = b', 'a == b', false],
    ['the new words, with a smiley of Moodle’s', 'better now', 'worse', 'better now :)', true],
    ['something else', 'other', 'old', 'new', false],
  ])('%s', (_which, now, before, wanted, made) =>
    expect(isEditMade(now, before, wanted)).toBe(made),
  )

  it('can’t be told when only symbols changed and Moodle changed some too', () => {
    expect(isEditMade('a − b', 'a + b', 'a - b')).toBeNull()
  })
})
