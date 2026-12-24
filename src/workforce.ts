import config from '../simulation/workforce.json' with { type: 'json' }
import { cents, invoiceView, shift } from './engine'
import { operationalCases } from './agent'
import type { State } from './types'
import { setSupportStatus } from './automation'

export const staff = config.staff
export type Workforce = {
  hour: number
  speed: number
  manual: string
  disabled: string[]
  portfolio: Record<string, string>
  wallets: Record<string, { cash: number; phone: boolean; delay: number }>
  log: {
    id: string
    date: string
    hour: number
    from: string
    to: string
    caseId: string
    text: string
    channel: string
  }[]
}
export function team(state: State): Workforce {
  const wallets: Workforce['wallets'] = {}
  for (const [i, c] of state.customers.entries()) {
    const inv = state.invoices.filter(
      (x) => x.contractId === state.contracts.find((t) => t.customerId === c.id)?.id,
    )
    const debt = inv.reduce((n, x) => n + cents(invoiceView(x, state).balance), 0)
    wallets[c.id] = {
      cash: Math.floor((debt * (i % 6 === 2 ? config.reservePercent : 100)) / 100) / 100,
      phone: i % config.phoneEvery === 1,
      delay: 1 + ((state.simulation!.fixture.seed + i) % 3),
    }
  }
  return { hour: 9, speed: 2500, manual: '', disabled: [], portfolio: {}, wallets, log: [] }
}
export function nextBusinessDay(today: string) {
  let d = shift(today, 1)
  while ([0, 6].includes(new Date(d).getUTCDay())) d = shift(d, 1)
  return d
}
export function runShift(state: State) {
  const sim = state.simulation!,
    w = sim.team
  if (
    !w ||
    [0, 6].includes(new Date(state.today).getUTCDay()) ||
    w.hour < config.shiftStart ||
    w.hour >= config.shiftEnd
  )
    return state
  const rows = operationalCases(state).filter((r) => r.amount && r.item.status !== 'complete')
  const seen = new Map(w.log.map((m) => [m.id, m]))
  const counts = new Map<string, number>()
  for (const m of w.log) if (m.date === state.today) counts.set(m.from, 1 + (counts.get(m.from) ?? 0))
  const active = (name: string) => !w.disabled.includes(name) && name !== w.manual
  const emit = (
    id: string,
    from: string,
    to: string,
    caseId: string,
    text: string,
    channel = 'פנייה פנימית',
  ) => {
    const agent = staff.find((a) => a.name === from)
    if (!agent || !active(from) || seen.has(id) || (counts.get(from) ?? 0) >= agent.quota) return false
    const record = { id, from, to, caseId, text, channel, date: state.today, hour: w.hour }
    w.log.push(record)
    seen.set(id, record)
    counts.set(from, (counts.get(from) ?? 0) + 1)
    state.workflow!.cases[caseId].steps.push({
      id: 'team:' + id,
      actor: 'מערכת',
      title: channel + ' · ' + from + ' ← ' + to,
      detail: text,
      date: state.today,
    })
    return true
  }
  const wait = (id: string) => {
    const m = seen.get(id)
    return m && (m.date < state.today || w.hour >= m.hour + config.responseHours)
  }
  const who = (job: string) => staff.find((a) => a.job === job)!.name
  const manager = who('manager')
  const collectors = staff.filter((a) => a.job === 'collector' && active(a.name))
  const resolve: string[] = []
  for (const { item, customer, amount, overdue, invoice } of rows) {
    if (!customer || !invoice) continue
    const id = item.id
    let owner = w.portfolio[id]
    if (!owner && collectors.length) {
      const loads = Object.values(w.portfolio)
      const load = (a: (typeof staff)[number]) => loads.filter((x) => x === a.name).length / a.quota
      const agent = collectors.sort((a, b) => load(a) - load(b))[0]
      if (
        emit(
          'assign:' + id,
          manager,
          agent.name,
          id,
          'הוקצה תיק לפי עומס ויכולת טיפול. יתרה $' + amount + ' · ' + overdue + ' ימים באיחור',
        )
      )
        w.portfolio[id] = owner = agent.name
    }
    if (!owner || !wait('assign:' + id)) continue
    const task = item.task
    if (task || item.hold) {
      const kind = task?.kind ?? item.hold
      const job =
        kind === 'service' ? 'success' : kind === 'personal' || kind === 'entity' ? 'sales' : 'finance'
      const target = who(job),
        key = 'review:' + id + ':' + (task?.id ?? kind)
      emit(key, owner, target, id, task?.request ?? item.next)
      if (wait(key)) {
        const contract = state.contracts.find((c) => c.id === invoice.contractId)!
        const duplicate = state.invoices.find(
          (x) =>
            x.id !== invoice.id &&
            x.contractId === invoice.contractId &&
            x.amount === invoice.amount &&
            x.issued === invoice.issued,
        )
        const detail =
          job === 'success'
            ? 'קריאת השירות נבדקה ונסגרה. יש לוודא מול הלקוח שהתקלה נפתרה.'
            : job === 'sales'
              ? 'תנאי ההסכם הם ' + contract.terms + ' ימים. יש לבדוק הסכמה חריגה מול מנהל הלקוח.'
              : kind === 'payment' || kind === 'bankMatch'
                ? 'נבדקו ' +
                  (task?.transfers?.length ?? 0) +
                  ' תנועות מועמדות. אישור הבנק נשאר בידי עובד כספים.'
                : duplicate
                  ? 'נמצאה חשבונית דומה ' + duplicate.id + '. יש לבדוק כפל חיוב לפני זיכוי.'
                  : 'נבדקו סכום ומועד מול ' + contract.id + '. נדרשת הכרעה של גורם מוסמך.'
        if (emit('result:' + key, target, owner, id, detail) && job === 'success') resolve.push(id)
      }
    } else if (
      w.wallets[customer.id]?.phone &&
      overdue &&
      !item.paymentReported &&
      !item.promise &&
      !item.outreachPaused &&
      item.mails.some((m) => m.result === 'sent') &&
      !item.mails.some((m) => m.direction === 'in') &&
      w.manual !== customer.id
    ) {
      if (
        emit(
          'call:' + id,
          owner,
          customer.name,
          id,
          'גבייה — האם החשבונית הגיעה?\nלקוח — אבדוק עם הנהלת החשבונות ואחזור במייל.',
          'שיחת טלפון',
        )
      ) {
        w.wallets[customer.id].delay = 1
      }
    }
  }
  const largest = rows.filter((r) => r.overdue > 0).sort((a, b) => b.amount - a.amount)[0]
  if (largest)
    emit(
      'risk:' + largest.item.id + ':' + Math.floor(largest.overdue / 7),
      who('executive'),
      manager,
      largest.item.id,
      'החוב הגדול באיחור הוא $' + largest.amount + '. יש לבדוק את מועד התקבול לפני הסתמכות עליו.',
    )
  for (const id of resolve) state = setSupportStatus(state, id, true)
  return state
}
