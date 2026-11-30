import { expect, it } from 'vitest'
import { buildCalendarForecast, buildReceiptsCalendar, calendarSpan, moveCalendar } from '../src/cashCalendar'
import { seed } from '../src/data'
import type { State } from '../src/types'

function data(): State {
  const state = seed()
  const base = state.invoices[0]
  return { ...state, invoices: [
    { ...base, id: 'FUTURE-Q1', issued: '2027-01-10', due: '2027-01-25', amount: 1600 },
    { ...base, id: 'FUTURE-Q3', issued: '2027-07-01', due: '2027-07-10', amount: 1800 },
  ], cashPlan: { opening: 1000, uses: [
    { id: 'prior', label: 'Prior', date: '2026-12-30', amount: 200 },
    { id: 'same', label: 'Quarter one', date: '2027-02-01', amount: 300 },
    { id: 'gap', label: 'Quarter three', date: '2027-07-04', amount: 2300 },
  ] } }
}

it('shows four quarter totals and twelve months from the proper calendar year', () => {
  const result = buildCalendarForecast(data(), 'year', '2027-01-01', 'schedule')
  expect(result.buckets).toHaveLength(12)
  expect(result.quarters).toHaveLength(4)
  expect(result.opening).toBe(800)
  expect(result.quarters[0]).toMatchObject({ incoming: 1600, outgoing: 300, closing: 2100 })
  expect(result.quarters[2]).toMatchObject({ incoming: 1800, outgoing: 2300, closing: 1600 })
  expect(result.end).toBe(1600)
  expect(result.shortfall).toMatchObject({ date: '2027-07-04', end: -200 })
})

it('carries the forecast through prior periods and never counts them again in the selected total', () => {
  const result = buildCalendarForecast(data(), 'quarter', '2027-08-18', 'schedule')
  expect(result.buckets).toHaveLength(3)
  expect(result.quarters).toHaveLength(0)
  expect(result.opening).toBe(2100)
  expect(result.inflow).toBe(1800)
  expect(result.outflow).toBe(2300)
  expect(result.inflows.map(item => item.invoiceId)).toEqual(['FUTURE-Q3'])
})

it('splits every day of a month into disjoint weeks, including leap day', () => {
  const result = buildCalendarForecast(data(), 'month', '2028-02-22', 'schedule')
  expect(calendarSpan('month', '2028-02-22')).toEqual({ start: '2028-02-01', end: '2028-02-29' })
  expect(result.buckets[0].start).toBe('2028-02-01')
  expect(result.buckets.at(-1)?.end).toBe('2028-02-29')
  expect(moveCalendar('quarter', '2026-12-30', 1)).toBe('2027-01-01')
  expect(moveCalendar('month', '2028-01-31', 1)).toBe('2028-02-01')
})

it('separates verified payments and open forecast without using the manual cash plan', () => {
  const fixture = data()
  const invoice = { ...fixture.invoices[0], issued: '2026-11-01', due: '2026-12-20' }
  const verified = { id: 'one', contractId: invoice.contractId, invoiceId: invoice.id,
    date: '2026-11-02', amount: 500, refunded: 50, verified: true }
  const state = { ...fixture, invoices: [invoice], receipts: [
    verified, { ...verified, id: 'two', verified: false }, { ...verified, id: 'three', contractId: 'different' },
  ] }
  const year = buildReceiptsCalendar(state, 'year', '2026-11-01')
  expect(year).toMatchObject({ received: 450, expected: 1150 })
  expect(year.buckets[10]).toMatchObject({ received: 450, incoming: 0 })
  expect(year.buckets[11]).toMatchObject({ received: 0, incoming: 1150 })
  expect(buildReceiptsCalendar(state, 'month', '2026-11-01').days).toEqual([
    { date: '2026-11-02', received: 450, expected: 0 },
  ])
})
