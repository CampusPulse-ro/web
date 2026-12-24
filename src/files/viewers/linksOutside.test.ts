import { describe, expect, it } from 'vitest'
import { withLinksOutside } from './linksOutside'

describe('an HTML file in its frame', () => {
  it('opens its links in a new tab', () => {
    expect(withLinksOutside('<p>x</p>')).toBe('<base target="_blank"><p>x</p>')
  })

  it('keeps its doctype first, which says how it is laid out', () => {
    expect(withLinksOutside('\n<!-- a --><!-- b -->\n<!DOCTYPE html>\n<p>x</p>')).toBe(
      '\n<!-- a --><!-- b -->\n<!DOCTYPE html><base target="_blank">\n<p>x</p>',
    )
  })

  it('takes no time over a file of comments', () => {
    const began = performance.now()
    withLinksOutside('<!-- a -->'.repeat(20_000))
    expect(performance.now() - began).toBeLessThan(1000)
  })
})
