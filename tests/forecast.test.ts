import { expect, it } from 'vitest'
import { addBankEntry, receiveMail, runAutomation } from '../src/automation'
import { seed } from '../src/data'
import { buildForecast } from '../src/forecast'

it('keeps overdue, blocked and reported payments outside the dated forecast', () => {
  const state = runAutomation(seed())
  const result = buildForecast(state, 30, 'schedule')
  expect(result.excluded).toEqual(expect.arrayContaining([
    expect.objectContaining({ invoiceId: 'INV-2406', source: 'uncertain', detail: 'ממתין לאסמכתת תשלום מהלקוח' }),
    expect.objectContaining({ invoiceId: 'INV-2402', source: 'uncertain' }),
    expect.objectContaining({ invoiceId: 'INV-2401', source: 'uncertain' }),
  ]))
  expect(result.inflows.every(row => row.date >= state.today && row.date <= result.through)).toBe(true)
  expect(buildForecast(state, 30, 'promise').inflow).toBe(0)
})

it('uses a customer promise once and computes the date-specific cash shortfall', () => {
  const base = runAutomation(seed())
  const reported = receiveMail(base, 'INV-2401', {
    id: 'promise', subject: 'Re:', address: 'finance@ns.example', body: 'We will pay on 2026-12-10.',
  })
  const state = runAutomation({ ...reported, cashPlan: { opening: 1000, uses: [
    { id: '1', label: 'ספק', date: '2026-12-01', amount: 1500 },
    { id: '2', label: 'הוצאה מאוחרת', date: '2027-03-03', amount: 200000 },
  ] } })
  const result = buildForecast(state, 30, 'promise')
  expect(result.inflows).toEqual([expect.objectContaining({ invoiceId: 'INV-2401', date: '2026-12-10', amount: 48500 })])
  expect(result.shortfall).toMatchObject({ date: '2026-12-01', end: -500 })
  expect(result.end).toBe(48000)
  expect(result.outflow).toBe(1500)
})

it('shows the bank verification label only when the proof and bank movement are matched', () => {
  const base = runAutomation(seed())
  const proof = runAutomation(receiveMail(base, 'INV-2401', {
    id: 'proof', subject: 'Re:', address: 'finance@ns.example', body: 'מצורפת אסמכתה: WIRE-901',
    attachment: { name: 'wire.pdf', blob: new Blob(['wire confirmation']) },
  }))
  expect(buildForecast(proof, 30, 'schedule').excluded).toContainEqual(expect.objectContaining({ invoiceId: 'INV-2401', source: 'uncertain' }))
  const matched = runAutomation(addBankEntry(proof, { id: 'movement', reference: 'WIRE-901', amount: 48500,
    currency: 'USD', payer: 'Northstar Systems', date: proof.today, allocations: [] }))
  expect(buildForecast(matched, 30, 'schedule').excluded).toContainEqual(expect.objectContaining({ invoiceId: 'INV-2401', source: 'verification' }))
})

it('forecasts a future-dated invoice from its due date only in the schedule mode', () => {
  const base = seed()
  const invoice = { ...base.invoices[0], id: 'FUTURE-ONE', issued: '2027-02-02', due: '2027-02-15', amount: 750 }
  const state = { ...base, invoices: [invoice] }
  expect(buildForecast(state, 365, 'schedule').inflows).toContainEqual(expect.objectContaining({
    invoiceId: 'FUTURE-ONE', source: 'future', date: '2027-02-15', amount: 750,
  }))
  expect(buildForecast(state, 365, 'promise').inflows).toHaveLength(0)
  expect(buildForecast({ ...state, invoices: [{ ...invoice, billingName: 'Wrong entity' }] }, 365, 'schedule').excluded)
    .toContainEqual(expect.objectContaining({ invoiceId: 'FUTURE-ONE', source: 'uncertain' }))
})
