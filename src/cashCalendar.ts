import { buildForecast, emptyPlan, type ForecastMode } from './forecast'
import { cents, daysBetween, shift } from './engine'
import type { State } from './types'

export type CalendarView = 'year' | 'quarter' | 'month'
export const calendarLabels: Record<CalendarView, string> = { year: 'שנה', quarter: 'רבעון', month: 'חודש' }
type Span = { start: string; end: string }
type Bucket = Span & { title: string; past: boolean; incoming: number; outgoing: number; closing: number | null }

const date = (year: number, month: number, day = 1) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
const monthFormatter = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const weekFormatter = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const periodMonths: Record<CalendarView, number> = { year: 12, quarter: 3, month: 1 }

export function calendarSpan(view: CalendarView, anchor: string): Span {
  const [year, month] = anchor.split('-').map(Number)
  const size = periodMonths[view]
  const firstMonth = Math.floor((month - 1) / size) * size
  return { start: date(year, firstMonth), end: date(year, firstMonth + size, 0) }
}

export function moveCalendar(view: CalendarView, anchor: string, direction: -1 | 1) {
  const [year, month] = calendarSpan(view, anchor).start.split('-').map(Number)
  return date(year, month - 1 + periodMonths[view] * direction)
}

export function calendarTitle(view: CalendarView, anchor: string) {
  const [year, month] = anchor.split('-').map(Number)
  if (view === 'year') return String(year)
  if (view === 'quarter') return `רבעון ${Math.ceil(month / 3)} · ${year}`
  return monthFormatter.format(new Date(anchor))
}

function monthParts(range: Span, view: 'month' | 'quarter') {
  const [year, month] = range.start.split('-').map(Number)
  const count = periodMonths[view]
  const parts: (Span & { title: string })[] = []
  for (let cursor = month - 1; date(year, cursor) <= range.end; cursor += count) {
    const start = date(year, cursor)
    parts.push({ start, end: date(year, cursor + count, 0), title: calendarTitle(view, start) })
  }
  return parts
}

function weekParts(range: Span) {
  const parts: (Span & { title: string })[] = []
  for (let start = range.start; start <= range.end;) {
    const day = new Date(start).getUTCDay()
    const weekEnd = shift(start, 6 - day)
    const end = weekEnd > range.end ? range.end : weekEnd
    parts.push({ start, end, title: `${weekFormatter.format(new Date(start))} – ${weekFormatter.format(new Date(end))}` })
    start = shift(end, 1)
  }
  return parts
}

export function buildCalendarForecast(state: State, view: CalendarView, anchor: string, mode: ForecastMode) {
  const range = calendarSpan(view, anchor)
  const full = buildForecast(state, daysBetween(state.today, range.end), mode)
  const visible = (entry: { date: string }) => entry.date >= range.start && entry.date <= range.end
  const timeline = full.timeline.filter(visible)
  const from = range.start < state.today ? state.today : range.start
  const opening = full.timeline.findLast(row => row.date < from)?.end ?? (state.cashPlan ?? emptyPlan).opening
  const initial = cents(opening)
  const inflowCents = timeline.reduce((total, row) => total + cents(row.incoming), 0)
  const outflowCents = timeline.reduce((total, row) => total + cents(row.outgoing), 0)
  const summarize = (parts: (Span & { title: string })[]): Bucket[] => {
    let balance = initial
    return parts.map(part => {
      const rows = timeline.filter(row => row.date >= part.start && row.date <= part.end)
      const incoming = rows.reduce((total, row) => total + cents(row.incoming), 0)
      const outgoing = rows.reduce((total, row) => total + cents(row.outgoing), 0)
      balance += incoming - outgoing
      const past = part.end < state.today
      return { ...part, past, incoming: incoming / 100, outgoing: outgoing / 100, closing: past ? null : balance / 100 }
    })
  }
  return {
    ...range, from, opening, inflow: inflowCents / 100, outflow: outflowCents / 100,
    end: (initial + inflowCents - outflowCents) / 100, through: range.end,
    inflows: full.inflows.filter(visible), excluded: full.excluded, uses: full.uses.filter(visible), timeline,
    shortfall: timeline.find(row => row.end < 0),
    buckets: summarize(view === 'month' ? weekParts(range) : monthParts(range, 'month')),
    quarters: view === 'year' ? summarize(monthParts(range, 'quarter')) : [],
  }
}

export function buildReceiptsCalendar(state: State, view: CalendarView, anchor: string) {
  const projection = buildCalendarForecast({ ...state, cashPlan: undefined }, view, anchor, 'schedule')
  const validInvoices = new Map(state.invoices.filter(invoice => invoice.reviewed !== 'invalid').map(invoice => [invoice.id, invoice.contractId]))
  const actualByDay = new Map<string, number>()
  for (const receipt of state.receipts) {
    if (!receipt.verified || validInvoices.get(receipt.invoiceId) !== receipt.contractId || receipt.date > state.today ||
      receipt.date < projection.start || receipt.date > projection.through) continue
    const net = cents(receipt.amount) - cents(receipt.refunded)
    actualByDay.set(receipt.date, (actualByDay.get(receipt.date) ?? 0) + net)
  }
  const expectedByDay = new Map(projection.timeline.map(row => [row.date, row.incoming]))
  const days = [...new Set([...actualByDay.keys(), ...expectedByDay.keys()])].sort().map(date => ({
    date, expected: expectedByDay.get(date) ?? 0, received: (actualByDay.get(date) ?? 0) / 100,
  }))
  const breakdown = (parts: Bucket[]) => parts.map(({ start, end, title, incoming }) => ({
    start, end, title, incoming,
    received: days.filter(day => day.date >= start && day.date <= end).reduce((sum, day) => sum + cents(day.received), 0) / 100,
  }))
  return {
    start: projection.start, through: projection.through, expected: projection.inflow,
    received: [...actualByDay.values()].reduce((sum, value) => sum + value, 0) / 100,
    inflows: projection.inflows, excluded: projection.excluded, days,
    buckets: breakdown(projection.buckets), quarters: breakdown(projection.quarters),
  }
}
