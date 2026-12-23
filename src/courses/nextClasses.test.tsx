import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { hookIn } from '../test/hook'
import type { Cls } from '../timetable/model'
import { NextClasses } from './UpNext'

const cls = (start: number, end: number, room: string) =>
  ({
    key: room,
    date: '2026-12-15',
    start,
    end,
    o: { kinds: ['lab'], room, roomLocation: null },
  }) as unknown as Cls

it('lists the classes to come, without the one on now', async () => {
  await hookIn('en', () => null) // the texts in English
  const at = (minutes: number) =>
    renderToString(
      <MemoryRouter>
        <NextClasses
          classes={[cls(600, 720, 'A204'), cls(840, 960, 'B515')]}
          campusNow={{ date: '2026-12-15', minutes }}
        />
      </MemoryRouter>,
    )
  expect(at(599)).toContain('A204')
  expect(at(600)).not.toContain('A204')
  expect(at(600)).toContain('B515')
})
