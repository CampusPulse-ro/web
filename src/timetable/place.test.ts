import { expect, it } from 'vitest'
import { hookIn } from '../test/hook'
import { useTimetableText } from './hooks'

it('says where a class is, and never "in Online"', async () => {
  const en = await hookIn('en', useTimetableText)
  expect(`Project${en.place('A204')}`).toBe('Project in A204')
  expect(`Project${en.place('Online')}`).toBe('Project, online')
  expect(`Project${en.place(null)}`).toBe('Project')
  expect([en.room('A204'), en.room('Online')]).toEqual(['room A204', 'online'])
  const ro = await hookIn('ro', useTimetableText)
  expect(`Proiect${ro.place('A204')}`).toBe('Proiect în A204')
  expect(`Proiect${ro.place('Online')}`).toBe('Proiect, online')
})
