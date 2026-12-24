import { describe, expect, it } from 'vitest'
import { openOutside, outsideAddress, videoAddress, webAddress } from './addresses'

const OTHERS = [
  'javascript:void(0)',
  ' JavaScript:void(0)',
  'java\nscript:void(0)',
  '\u0001javascript:void(0)',
  'data:text/html,hello',
  'blob:https://campuspulse.example/1',
  'file:///C:/notes.txt',
  'vbscript:x',
  '//cv.upt.ro/a',
  '/courses/3',
  '',
  null,
  undefined,
]

describe('an address from data', () => {
  it('is a link when it is a web address, and a mail address where those are meant', () => {
    expect(webAddress('https://cv.upt.ro/mod/page/view.php?id=3#top')).toBe(
      'https://cv.upt.ro/mod/page/view.php?id=3#top',
    )
    expect(webAddress('http://example.org')).toBe('http://example.org/')
    expect(webAddress('mailto:ana@example.org')).toBeUndefined()
    expect(outsideAddress('mailto:ana@example.org')).toBe('mailto:ana@example.org')
    for (const other of OTHERS) {
      expect(webAddress(other)).toBeUndefined()
      expect(outsideAddress(other)).toBeUndefined()
    }
  })

  it('opens a tab only then', () => {
    const opened: unknown[] = []
    const { open } = window
    window.open = (url) => {
      opened.push(url)
      return null
    }
    for (const other of OTHERS) openOutside(other)
    openOutside('https://example.org/a')
    window.open = open
    expect(opened).toEqual(['https://example.org/a'])
  })

  it('plays a video only from YouTube’s player', () => {
    const video = 'https://www.youtube-nocookie.com/embed/abc123?rel=0'
    expect(videoAddress(video)).toBe(video)
    for (const other of [
      ...OTHERS,
      'https://example.org/embed/abc',
      'https://www.youtube.com/redirect?q=x',
      'http://www.youtube.com/embed/abc',
      'https://www.youtube.com.example.org/embed/abc',
    ])
      expect(videoAddress(other)).toBeUndefined()
  })
})

/** The app's own source, by file. */
const all = Object.entries(
  import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
).filter(([path]) => !/\.test\.|schema\.d\.ts$|^\.\/addresses\.ts$/.test(path))

describe('the app’s source', () => {
  it('opens tabs nowhere else', () => {
    expect(all.length).toBeGreaterThan(100)
    expect(all.filter(([, text]) => /window\.open\(/.test(text)).map(([path]) => path)).toEqual([])
  })

  it('gives a link or a frame an address of ours, or one that went through here', () => {
    const OURS =
      /^(webAddress\(|outsideAddress\(|directionsUrl\(|logoutUrl\(\)|`mailto:\$\{|`#|video$)/
    const others = all.flatMap(([path, text]) =>
      [...text.matchAll(/<(?:a|iframe)\s[^<]*?\b(?:href|src)=\{([^}]*)/g)]
        .map(([, value]) => value.trim())
        .filter((value) => !OURS.test(value))
        .map((value) => `${path}: ${value}`),
    )
    expect(others).toEqual([])
  })
  it('puts HTML on the page only where it was cleaned', () => {
    const others = all
      .filter(([, text]) =>
        /dangerouslySetInnerHTML|\.(?:inner|outer)HTML = |insertAdjacentHTML|srcDoc=/.test(text),
      )
      .map(([path]) => path)
    expect(others.sort()).toEqual([
      // Others' HTML, cleaned (`cleanHtml`).
      './activities/OtherHtml.tsx',
      // The essay editor's own (`cleanEssayHtml`).
      './activities/quiz/RichText.tsx',
      // A frame of its own, without our origin.
      './files/viewers/DocxView.tsx',
      './files/viewers/HtmlFileView.tsx',
      // Code, escaped and coloured by highlight.js.
      './files/viewers/TextView.tsx',
    ])
  })
})
