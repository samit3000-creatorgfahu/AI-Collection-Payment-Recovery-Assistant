import { cents, invoiceView, normalized, shift, validDate } from './engine'
import { remainingPlan } from './paymentPlans'
import type { CashPlan, State } from './types'

export type ForecastMode = 'promise' | 'schedule'
export const emptyPlan: CashPlan = { opening: 0, uses: [] }
export type Inflow = {
  invoiceId: string; customerId: string; name: string; date: string; amount: number;
  source: 'promise' | 'due' | 'future' | 'verification' | 'uncertain'; detail: string
}

export function buildForecast(state: State, horizon: number, mode: ForecastMode) {
  const through = shift(state.today, horizon)
  const plan = state.cashPlan ?? emptyPlan
  const all = state.invoices.flatMap<Inflow>(invoice => {
    if (invoice.reviewed === 'invalid') return []
    const { balance, due, net } = invoiceView(invoice, state)
    if (balance <= 0) return []
    const contract = state.contracts.find(record => record.id === invoice.contractId)
    const customer = contract && state.customers.find(record => record.id === contract.customerId)
    if (!contract || !customer) return []
    const base = { invoiceId: invoice.id, customerId: customer.id, name: customer.name, amount: balance }
    if (invoice.issued > state.today) {
      if (!validDate(due) || due < invoice.issued) return []
      const duplicate = invoice.issued === contract.expectedOn && contract.expected > 0 && state.invoices.some(other =>
        other.id !== invoice.id && other.contractId === invoice.contractId && other.issued === invoice.issued &&
        cents(other.amount) === cents(invoice.amount) && other.reviewed !== 'invalid')
      const conflicts = duplicate || !normalized(contract.billingName) || normalized(invoice.billingName) !== normalized(contract.billingName) ||
        (invoice.issued === contract.expectedOn && contract.expected > 0 && cents(contract.expected) !== cents(invoice.amount)) ||
        (invoice.reportedBalance !== null && Math.abs(cents(invoice.reportedBalance) - cents(balance)) > 1)
      return conflicts ? [{ ...base, source: 'uncertain', date: '', detail: 'פרטי החשבונית העתידית דורשים בדיקה מול החוזה.' }] :
        [{ ...base, source: 'future', date: due, detail: 'לפי מועד הפירעון של החשבונית המתוזמנת' }]
    }
    const item = state.workflow?.cases[invoice.id]
    const openIssues = item?.issues.filter(issue => !issue.resolved) ?? []
    if (item?.status === 'bank') {
      return [{ ...base, source: 'verification', date: '', detail: 'נמצאה תנועה תואמת לאסמכתה. נדרש אימות קבלת הכסף.' }]
    }
    if (item?.paymentReported || openIssues.some(issue => ['payment', 'bankMatch'].includes(issue.kind))) {
      return [{ ...base, source: 'uncertain', date: '', detail: item?.next || 'התשלום נמצא בבירור.' }]
    }
    if (openIssues.some(issue => ['billing', 'entity', 'service', 'deferral', 'plan', 'refusal'].includes(issue.kind))) {
      return [{ ...base, source: 'uncertain', date: '', detail: openIssues.find(issue => ['billing', 'entity', 'service', 'deferral', 'plan', 'refusal'].includes(issue.kind))!.title }]
    }
    if (item?.paymentPlan) {
      const remaining = remainingPlan(item.paymentPlan, net, balance)
      const scheduled = remaining.filter(part => part.date >= state.today)
      const uncertain = Math.max(0, cents(balance) - scheduled.reduce((total, part) => total + cents(part.amount), 0)) / 100
      return [
        ...scheduled.map(part => ({ ...base, source: 'promise' as const, date: part.date, amount: part.amount, detail: 'לפי פריסת תשלומים שאושרה' })),
        ...(uncertain ? [{ ...base, source: 'uncertain' as const, date: '', amount: uncertain, detail: 'טרם נמצא מועד תקף ליתרת הפריסה' }] : []),
      ]
    }
    if (item?.promise && validDate(item.promise) && item.promise >= state.today) {
      const promise = item.commitments?.at(-1)
      const remaining = promise ? Math.max(0, cents(promise.amount) - Math.max(0, cents(net) - cents(promise.paidAtStart))) / 100 : balance
      const expected = Math.min(balance, remaining)
      return [
        ...(expected ? [{ ...base, amount: expected, source: 'promise' as const, date: item.promise, detail: 'מועד שהלקוח מסר' }] : []),
        ...(cents(balance) > cents(expected) ? [{ ...base, source: 'uncertain' as const, date: '', amount: (cents(balance) - cents(expected)) / 100,
          detail: 'יתרה מעבר לסכום שהלקוח התחייב לשלם' }] : []),
      ]
    }
    if (validDate(due) && due >= state.today) {
      return [{ ...base, source: 'due', date: due, detail: 'מועד פירעון בחשבונית' }]
    }
    return [{ ...base, source: 'uncertain', date: '', detail: 'הפירעון עבר וחסר מועד תשלום עדכני.' }]
  })
  const inflows = all.filter(item => item.date && item.date <= through && (mode === 'schedule' || item.source === 'promise'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
  const excluded = all.filter(item => item.source === 'verification' || item.source === 'uncertain').sort((a, b) => b.amount - a.amount)
  const uses = plan.uses.filter(use => use.date >= state.today && use.date <= through)
  const days = [...new Set([...inflows.map(item => item.date), ...uses.map(use => use.date)])].sort()
  const forecastCents = inflows.reduce((sum, item) => sum + cents(item.amount), 0)
  const useCents = uses.reduce((sum, item) => sum + cents(item.amount), 0)
  let running = cents(plan.opening)
  const timeline = days.map(date => {
    const incoming = inflows.filter(item => item.date === date).reduce((sum, item) => sum + cents(item.amount), 0)
    const outgoing = uses.filter(item => item.date === date).reduce((sum, item) => sum + cents(item.amount), 0)
    running += incoming - outgoing
    return { date, incoming: incoming / 100, outgoing: outgoing / 100, end: running / 100 }
  })
  return { through, inflows, excluded, uses, timeline, inflow: forecastCents / 100, outflow: useCents / 100,
    end: running / 100, shortfall: timeline.find(day => day.end < 0) }
}
