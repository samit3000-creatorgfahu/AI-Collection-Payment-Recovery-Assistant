import { operationalCases, taskDeadline } from './agent'
import type { CollectionCase } from './automationTypes'
import { cents, shift } from './engine'
import type { State } from './types'

export const portfolioLabels = {
  'portfolio-auto': 'בטיפול אוטומטי', 'portfolio-customer': 'ממתין ללקוח', 'portfolio-approval': 'ממתין לאישור',
  'portfolio-internal': 'טיפול צוות', 'portfolio-bank': 'ממתין לאימות בבנק', 'portfolio-closed': 'הושלמו לאחרונה',
  'portfolio-failed': 'פעולות שנכשלו', 'portfolio-overdue': 'משימות באיחור',
} as const
export type PortfolioFilter = keyof typeof portfolioLabels

export function primaryStatus(item: CollectionCase): PortfolioFilter {
  if (item.status === 'complete') return 'portfolio-closed'
  if (item.status === 'bank') return 'portfolio-bank'
  if (item.task?.kind === 'plan' || item.task?.kind === 'deferral') return 'portfolio-approval'
  if (item.task || item.status === 'human') return 'portfolio-internal'
  return item.status === 'waiting' ? 'portfolio-customer' : 'portfolio-auto'
}
export function matchesPortfolio(state: State, item: CollectionCase, filter: PortfolioFilter) {
  if (filter === 'portfolio-overdue') return !!item.task && item.status !== 'complete' && taskDeadline(item) < state.today
  if (filter === 'portfolio-failed') return item.status !== 'complete' &&
    (item.mails.some(mail => mail.result === 'bounced') || state.workflow?.bank.some(bank => bank.failedOnce && !bank.sent &&
      bank.allocations.some(part => part.invoiceId === item.invoiceId)))
  if (filter === 'portfolio-closed') return item.status === 'complete' && (item.steps.at(-1)?.date ?? item.created) >= shift(state.today, -30)
  return primaryStatus(item) === filter
}
export function portfolio(state: State) {
  const rows = operationalCases(state)
  return (Object.keys(portfolioLabels) as PortfolioFilter[]).map(id => {
    const matching = rows.filter(row => matchesPortfolio(state, row.item, id))
    return {
      id, count: matching.length, label: portfolioLabels[id],
      amount: matching.reduce((sum, row) => sum + cents(id === 'portfolio-closed' ? row.view?.net ?? 0 : row.amount), 0) / 100,
    }
  })
}
