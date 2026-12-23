import { cents, daysBetween, shift, validDate, invoiceView } from './engine'
import { buildForecast } from './forecast'
import type { State } from './types'

export type Assumptions = {
  opening?: number
  floor: number
  entries: { date: string; label: string; amount: number }[]
}
export const modes = {
  contract: 'לפי לוח התשלומים',
  expected: 'לפי הרגלי תשלום',
  early: 'הקדמה בשבוע',
  stress: 'דחייה בשבועיים לעשרת הגדולים',
  loss: 'לקוח לא משלם',
  custom: 'הזזת תאריך ללקוח',
  split: 'שני תשלומים בהפרש חודש',
  improve: 'גביית חלק מהחוב באיחור',
}
export type Mode = keyof typeof modes
export function cashStudy(
  state: State,
  end: string,
  plan: Assumptions,
  customer: string,
  offset: number,
  percent: number,
) {
  const horizon = daysBetween(state.today, end)
  if (
    !validDate(end) ||
    horizon < 0 ||
    horizon > 365 ||
    !Number.isInteger(offset) ||
    Math.abs(offset) > 90 ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw Error('יש לבחור טווח תקין עד שנה, שינוי עד 90 יום ושיעור בין 0 ל־100')
  if (
    [plan.floor, plan.opening ?? 0, ...plan.entries.map((e) => e.amount)].some(
      (n) => !Number.isFinite(n) || Math.abs(n) > 1e10,
    ) ||
    plan.entries.some((e) => !validDate(e.date))
  )
    throw Error('יש לבדוק סכומים ותאריכים')
  const source = buildForecast(state, horizon + 90, 'schedule')
  const totals = new Map<string, number>()
  const eligible = source.excluded.filter((e) => {
    const inv = state.invoices.find((i) => i.id === e.invoiceId)!
    const item = state.workflow?.cases[inv.id]
    return (
      invoiceView(inv, state).overdue > 0 &&
      e.source === 'uncertain' &&
      !item?.paymentReported &&
      !item?.hold &&
      !item?.task &&
      !item?.paymentPlan &&
      !item?.issues.some((i) => !i.resolved && i.kind !== 'silence')
    )
  })
  for (const e of source.inflows)
    if (e.date <= end) totals.set(e.customerId, (totals.get(e.customerId) ?? 0) + cents(e.amount))
  const top = [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k]) => k)
  const run = (mode: Mode) => {
    const flows = source.inflows.flatMap((e) => {
      const history = state.operationalMemory?.[e.customerId]?.payments ?? []
      const samples = history.map((p) => p.delay).sort((a, b) => a - b)
      const learn = e.source !== 'promise' && samples.length >= 3 && mode !== 'contract'
      const delay = learn ? Math.min(90, Math.max(0, samples[Math.floor(samples.length / 2)])) : 0
      const selected = e.customerId === customer
      if (mode === 'loss' && selected) return []
      const move =
        mode === 'early'
          ? -7
          : mode === 'stress' && top.includes(e.customerId)
            ? 14
            : mode === 'custom' && selected
              ? offset
              : 0
      const date = shift(e.date, delay + move)
      const row = {
        ...e,
        date: date < state.today ? state.today : date,
        original: e.date,
        detail:
          e.detail + (learn ? ' · חציון איחור ' + delay + ' ימים מתוך ' + samples.length + ' תשלומים' : ''),
      }
      if (mode === 'split' && selected) {
        const half = Math.floor(cents(e.amount) / 2)
        return [
          { ...row, amount: half / 100 },
          { ...row, date: shift(row.date, 30), amount: (cents(e.amount) - half) / 100 },
        ]
      }
      return [row]
    })
    if (mode === 'improve')
      for (const e of eligible)
        flows.push({
          ...e,
          date: end,
          original: '',
          amount: Math.round((cents(e.amount) * percent) / 100) / 100,
          detail: 'הנחת גבייה עד סוף התקופה',
        })
    const within = flows
      .filter((e) => e.date <= end && e.amount > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
    const entries = plan.entries.filter((e) => e.date >= state.today && e.date <= end)
    let running = cents(plan.opening ?? 0)
    const timeline = [
      ...new Set([state.today, ...within.map((e) => e.date), ...entries.map((e) => e.date), end]),
    ]
      .sort()
      .map((date) => {
        const incoming = within.filter((e) => e.date === date).reduce((n, e) => n + cents(e.amount), 0)
        const extra = entries.filter((e) => e.date === date).reduce((n, e) => n + cents(e.amount), 0)
        running += incoming + extra
        return {
          date,
          incoming: incoming / 100,
          extra: extra / 100,
          cash: plan.opening === undefined ? undefined : running / 100,
        }
      })
    return {
      mode,
      within,
      timeline,
      total: within.reduce((n, e) => n + cents(e.amount), 0) / 100,
      short: timeline.find((d) => d.cash !== undefined && d.cash < plan.floor),
    }
  }
  return { rows: (Object.keys(modes) as Mode[]).map(run), excluded: source.excluded }
}
