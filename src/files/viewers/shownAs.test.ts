import { describe, expect, it } from 'vitest'
import { shownAs } from './shownAs'

const as = (type: string, kind: 'image' | 'video' | 'audio', name: string) =>
  shownAs(new Blob(['x'], { type }), kind, name).type

describe('a picture, sound or film that the page holds', () => {
  it('has its type from our own list, by its name', () => {
    for (const said of ['text/html; charset=utf-8', 'application/xhtml+xml', 'text/xml', '']) {
      expect(as(said, 'image', 'poza.PNG')).toBe('image/png')
      expect(as(said, 'image', 'poza.svg')).toBe('image/svg+xml')
      expect(as(said, 'video', 'film.mov')).toBe('video/mp4')
      expect(as(said, 'audio', 'curs.opus')).toBe('audio/ogg')
    }
  })

  it('takes what the server says only when the name says nothing and the list has it', () => {
    expect(as('image/webp', 'image', 'poza')).toBe('image/webp')
    expect(as('image/svg+xml;charset=utf-8', 'image', 'poza')).toBe('image/svg+xml')
    expect(as('video/webm', 'video', 'film')).toBe('video/webm')
    expect(as('text/html', 'image', 'poza')).toBe('image/png')
    expect(as('image/x-page', 'image', 'poza')).toBe('image/png')
    expect(as('text/html', 'audio', 'curs')).toBe('audio/mpeg')
  })
})
