import { describe, expect, it } from 'vitest'
import { inTab } from './inTab'

const typeOf = (name: string, type: string) => inTab(new File(['x'], name, { type }))?.type ?? null

describe('a file opened in a tab', () => {
  it.each([
    ['notes.pdf', 'application/pdf'],
    ['board.jpg', 'image/jpeg'],
    ['demo.mp4', 'video/mp4'],
  ])('is shown as it is: %s', (name, type) => {
    expect(typeOf(name, type)).toBe(type)
  })

  it.each([
    ['index.html', 'text/html'],
    ['index.html', 'text/html;charset=utf-8'],
    ['page.xhtml', 'application/xhtml+xml'],
    ['drawing.svg', 'image/svg+xml'],
    ['data.xml', 'application/xml'],
    ['main.js', 'text/javascript'],
    ['main.c', ''],
    ['main.ts', 'video/mp2t'],
    ['page.html', ''],
    ['notes.txt', 'text/plain'],
  ])('is shown as plain text: %s (%s)', (name, type) => {
    expect(typeOf(name, type)).toBe('text/plain;charset=utf-8')
  })

  it.each([
    ['report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['lab.zip', 'application/zip'],
    ['drawing.svg', ''],
    ['unknown', ''],
  ])('is only saved: %s (%s)', (name, type) => {
    expect(typeOf(name, type)).toBeNull()
  })
})
