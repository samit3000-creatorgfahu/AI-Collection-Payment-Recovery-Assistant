import { it, expect } from 'vitest'
import { overnight } from '../src/overnight'
import { approvals } from '../src/approval'
import { dispatch } from '../src/cloudCommand'
it('runs unattended, records replies and independent bank events, never confirms cash', () => {
  const seed = dispatch(undefined, 'collector', { kind: 'start' })
  let s = overnight(undefined, '2026-12-24T06:10:00Z')
  for (let i = 0; i < 9; i++) s = overnight(s, new Date(Date.UTC(2026, 11, 24, 20 + i)).toISOString())
  expect(s.nights).toHaveLength(10)
  expect(s.nights?.some((n) => n.replies > 0)).toBe(true)
  expect(s.nights?.some((n) => n.deposits > 0)).toBe(true)
  expect(s.receipts).toEqual(seed.receipts)
  expect(approvals(s).some((a) => a.kind === 'bank' && !a.blocked)).toBe(true)
  expect(s.approvalHistory ?? []).toHaveLength(0)
  expect(() => dispatch(s, 'finance', { kind: 'overnight' } as never)).toThrow()
})

import { shiftKey } from '../src/NightReport'
it('separates initialization from overnight work and groups Israel night across midnight', () => {
  expect(shiftKey('2026-12-24T06:00:00Z')).not.toBe(shiftKey('2026-12-24T20:00:00Z'))
  expect(shiftKey('2026-12-24T20:00:00Z')).toBe(shiftKey('2026-12-25T04:00:00Z'))
})
