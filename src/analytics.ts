import type { CollectionCase } from './automationTypes'
import { cents, invoiceView } from './engine'
import type { Customer, Invoice, State } from './types'

export const regions: Customer['region'][] = ['אמריקה', 'אירופה והמזה״ת', 'אסיה־פסיפיק']
export const tiers: Customer['tier'][] = ['Tier 1', 'Tier 2', 'Tier 3']

const ageGroups = [
  { key: 'age-1', label: '1–14 ימים', minimum: 1, maximum: 14 },
  { key: 'age-2', label: '15–30 ימים', minimum: 15, maximum: 30 },
  { key: 'age-3', label: '31–60 ימים', minimum: 31, maximum: 60 },
  { key: 'age-4', label: 'מעל 60 ימים', minimum: 61, maximum: Infinity },
] as const
export const actionGroups = [
  { key: 'bank', label: 'מוכן לאימות בבנק', action: 'לאמת תנועות בנק',
    detail: 'פתחו את התיקים והשוו בין תנועת הבנק לאסמכתה המצורפת.' },
  { key: 'human', label: 'נדרש טיפול מהצוות', action: 'להשלים בדיקות והחלטות',
    detail: 'פתחו את התיקים לפי גובה היתרה. בכל תיק מופיעים האחראי והפעולה שהתבקשה.' },
  { key: 'proof', label: 'חסרה אסמכתת תשלום', action: 'לעקוב אחר אסמכתאות חסרות',
    detail: 'בדקו למי כבר נשלחה בקשה לאסמכתה ומה מועד המעקב הבא.' },
  { key: 'reply', label: 'בפיגור, ללא מענה', action: 'לעקוב אחר חשבוניות ללא מענה',
    detail: 'בדקו את הפנייה האחרונה ואת מועד המעקב שקבעה המערכת.' },
  { key: 'monitor', label: 'במעקב שוטף', action: 'מעקב שוטף', detail: 'יתרות בטיפול רגיל או לפני מועד הפירעון.' },
] as const
type Action = (typeof actionGroups)[number]['key']
export type Exposure = { customer: Customer; invoice: Invoice; item?: CollectionCase; balance: number; overdue: number; action: Action; noReply: boolean }
const totalFor = (rows: Exposure[]) => rows.reduce((total, row) => total + cents(row.balance), 0) / 100

export function operationalSummary(state: State, region = '', tier = '') {
  const customers = state.customers.filter(customer => (!region || customer.region === region) && (!tier || customer.tier === tier))
  const scoped = new Map(customers.map(customer => [customer.id, customer]))
  const contracts = new Map(state.contracts.map(contract => [contract.id, contract]))
  const workflow = state.workflow?.cases ?? {}
  const rows = state.invoices.flatMap<Exposure>(invoice => {
    if (invoice.issued > state.today || invoice.reviewed === 'invalid') return []
    const contract = contracts.get(invoice.contractId)
    const customer = contract && scoped.get(contract.customerId)
    if (!customer) return []
    const { balance, overdue } = invoiceView(invoice, state)
    if (balance <= 0) return []
    const item = workflow[invoice.id]
    const noReply = !!item?.mails.some(mail => mail.direction === 'out' && mail.result === 'sent') &&
      !item.mails.some(mail => mail.direction === 'in')
    const action: Action = item?.status === 'bank' ? 'bank' : item?.status === 'human' ? 'human' :
      item?.status === 'waiting' && item.issues.some(issue => !issue.resolved && issue.kind === 'payment') ? 'proof' :
        overdue && noReply ? 'reply' : 'monitor'
    return [{ customer, invoice, item, balance, overdue, action, noReply }]
  }).sort((a, b) => b.balance - a.balance || b.overdue - a.overdue || a.invoice.id.localeCompare(b.invoice.id))

  const aged = ageGroups.map(group => {
    const details = rows.filter(row => row.overdue >= group.minimum && row.overdue <= group.maximum)
    return { ...group, rows: details, amount: totalFor(details) }
  })
  const actions = actionGroups.map(group => {
    const details = rows.filter(row => row.action === group.key)
    return { ...group, rows: details, amount: totalFor(details) }
  })
  const ranking = customers.flatMap(customer => {
    const amount = totalFor(rows.filter(row => row.customer.id === customer.id))
    return amount ? [{ customer, amount }] : []
  }).sort((a, b) => b.amount - a.amount || a.customer.name.localeCompare(b.customer.name))
  const followup = rows.filter(row => row.item?.nextAt && row.item.nextAt >= state.today &&
    ['waiting', 'working'].includes(row.item.status)).sort((a, b) => a.item!.nextAt.localeCompare(b.item!.nextAt))[0]
  const late = rows.filter(row => row.overdue > 0)
  return {
    customers, rows, total: totalFor(rows), overdue: totalFor(late), lateCount: late.length, ranking, aged, actions, followup,
    noReply: rows.filter(row => row.noReply).length,
  }
}
