import { expect, it } from 'vitest'
import { simulate, createSimulation, intervene } from '../src/simulation'
import { shift, invoiceView } from '../src/engine'
import { cashStudy } from '../src/planning'
import { approvals, executeApproval } from '../src/approval'
it('compares liquidity without mutating obligations and excludes unconfirmed deposits', () => {
  const s = simulate(createSimulation('standard', 'portfolio')),
    before = structuredClone(s)
  const assumptions = {
    opening: 1000,
    floor: 500,
    entries: [{ date: s.today, amount: -10000000, label: 'payroll' }],
  }
  const a = cashStudy(s, shift(s.today, 29), assumptions, s.customers[0].id, 30, 15)
  expect(a.rows[1].short?.date).toBe(s.today)
  expect(a.rows[3].total).toBeLessThan(a.rows[1].total)
  expect(s).toEqual(before)
  const review = simulate(s, shift(s.today, 4))
  const req = approvals(review).find((a) => a.caseId === 'SIM-INV-001-6')!
  const study = (s: typeof review) =>
    cashStudy(s, shift(s.today, 60), assumptions, '', 0, 15).excluded.some((e) => e.invoiceId === req.caseId)
  expect(study(review)).toBe(true)
  expect(
    study(
      simulate(executeApproval(review, req, 'finance', { action: 'approve', note: 'checked', proposal: '' })),
    ),
  ).toBe(false)
})
it('delegates shifts, handles promises, internal requests, calls and matched deposits', () => {
  const s = simulate(createSimulation('small', 'company'))
  const later = simulate(s, shift(s.today, 12)),
    team = later.simulation!.team!
  expect(new Set(Object.values(team.portfolio)).size).toBe(3)
  expect(team.log.some((m) => m.channel === 'שיחת טלפון')).toBe(true)
  expect(team.log.some((m) => m.id.startsWith('result:'))).toBe(true)
  const id = 'SIM-INV-001-6'
  expect(later.workflow!.cases[id].commitments?.length).toBeGreaterThan(0)
  expect(approvals(later).some((r) => r.caseId === id)).toBe(true)
  expect(simulate(later).simulation!.team!.log).toEqual(team.log)
})
it('takes one customer out of automation and records their payment only after verification', () => {
  const s = simulate(createSimulation('small', 'company')),
    id = 'SIM-INV-001-6'
  s.simulation!.team!.manual = s.customers[0].id
  const later = simulate(s, shift(s.today, 4))
  expect(later.simulation!.journal.some((e) => e.caseId === id)).toBe(false)
  expect(later.simulation!.journal.length).toBeGreaterThan(0)
  expect(() => intervene(later, 'SIM-INV-002-6', 'payment', '')).toThrow()
  const sent = simulate(intervene(later, id, 'partial', ''))
  expect(() => intervene(sent, id, 'partial', '')).toThrow()
  const next = simulate(sent, shift(sent.today, 2))
  const inv = s.invoices.find((i) => i.id === id)!
  expect(invoiceView(inv, next).balance).toEqual(invoiceView(inv, s).balance)
  expect(approvals(next).find((a) => a.caseId === id)?.amount).toBe(inv.amount / 2)
})
import { dispatch } from '../src/cloudCommand'
it('server dispatcher rejects client state, roles, stale requests and unbounded time', () => {
  const start = dispatch(undefined, 'admin', { kind: 'start' })
  expect(() => dispatch(start, 'admin', { kind: 'advance', days: 500 })).toThrow()
  const next = dispatch(start, 'collector', { kind: 'advance', days: 7 })
  const req = approvals(next).find((a) => a.kind === 'bank' && !a.blocked)!
  const cmd = {
    kind: 'decide',
    id: req.id,
    fingerprint: req.fingerprint,
    role: 'admin',
    command: { action: 'approve', note: 'matched transfer', proposal: '' },
  } as const
  expect(() => dispatch(next, 'collector', cmd)).toThrow()
  const paid = dispatch(next, 'finance', cmd)
  expect(() => dispatch(paid, 'finance', cmd)).toThrow()
  expect(() => dispatch(next, 'admin', { kind: 'start' })).toThrow()
})
