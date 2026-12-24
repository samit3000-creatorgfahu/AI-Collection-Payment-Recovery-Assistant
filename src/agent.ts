import { cloneLedger } from './cloneLedger'
import { collectOperationalMemory } from './feedback'
import { runAutomation } from './automation'
import { buildForecast } from './forecast'
import { analyze, cents, daysBetween, invoiceView, shift, validDate } from './engine'
import type { CollectionCase, Task, TaskRoute } from './automationTypes'
import { canAct, requireRole, roleLabels, type Role } from './collectionPolicy'
import { owners, type State } from './types'

export type CaseDecision = {
  id: string; date: string; action: 'close' | 'pause' | 'verify' | 'human' | 'monitor' | 'follow-up';
  next: string; evidence: string[]; amount: number; due: string; owner?: string;
}
export const decisionLabels: Record<CaseDecision['action'], string> = {
  close: 'סגירת טיפול', pause: 'השהיית פניות', verify: 'אימות בבנק', human: 'טיפול של הצוות',
  monitor: 'מעקב', 'follow-up': 'פנייה מתוזמנת',
}
export const taskDeadline = (item: CollectionCase) => item.taskRoute?.issueId === item.task?.issueId && item.taskRoute ?
  item.taskRoute.deadline : shift(item.issues.find(issue => issue.id === item.task?.issueId)?.date ?? item.created, 2)

export function operationalCases(state: State) {
  const customers = new Map(state.customers.map(customer => [customer.id, customer]))
  const invoices = new Map(state.invoices.map(invoice => [invoice.id, invoice]))
  return Object.values(state.workflow?.cases ?? {}).map(item => {
    const invoice = invoices.get(item.invoiceId)
    const view = invoice ? invoiceView(invoice, state) : undefined
    const base = view?.balance ?? 0
    const amount = invoice?.reviewed === 'invalid' ? 0 : base
    const customer = customers.get(item.customerId)
    const overdue = view?.overdue ?? 0
    const missed = item.steps.filter(step => step.id.startsWith('promise-broken:') && step.id.endsWith(':decision')).length
    const blockers = item.issues.filter(issue => !issue.resolved)
    const deadline = item.task ? taskDeadline(item) : item.nextAt
    const due = !!deadline && deadline <= state.today
    const priority = (item.status === 'bank' ? 35 : item.task ? 25 : 0) + (due ? 15 : 0) +
      (customer?.tier === 'Tier 1' ? 10 : customer?.tier === 'Tier 2' ? 4 : 0) +
      Math.min(30, overdue) + Math.min(24, missed * 12) + Math.min(30, Math.log10(amount + 1) * 5)
    return { item, invoice, view, amount, customer, overdue, missed, blockers, deadline, priority }
  }).sort((a, b) => b.priority - a.priority || b.amount - a.amount || a.item.id.localeCompare(b.item.id))
}
export type OperationalCase = ReturnType<typeof operationalCases>[number]

function decide(row: OperationalCase): Omit<CaseDecision, 'id' | 'date'> {
  const { item, amount, deadline, blockers } = row
  const action = item.status === 'complete' ? 'close' : item.status === 'bank' ? 'verify' : item.task ? 'human' :
    item.outreachPaused ? 'pause' : item.nextContact ? 'follow-up' : 'monitor'
  const latestMail = item.mails.findLast(mail => mail.direction === 'in')
  const evidence = [item.invoiceId || item.contractId, ...blockers.map(issue => issue.id),
    ...item.task?.transfers ?? [], ...(latestMail ? [latestMail.id] : [])]
  return { action, next: item.outreachPaused && action === 'pause' ? 'פניות שגרתיות מושהות עד חידוש' : item.next,
    evidence, amount, due: deadline, owner: item.task?.owner }
}

// The existing engine is the execution and validation authority. This cycle records an
// evidence snapshot only when a case's decision changes; rereading a workspace is idempotent.
export function runAgentCycle(prior: State) {
  const prepared = collectOperationalMemory(prior)
  const state = runAutomation({ ...prior, operationalMemory: prepared })
  state.operationalMemory = collectOperationalMemory(state)
  for (const row of operationalCases(state)) {
    const next = decide(row)
    const history = row.item.decisions ?? []
    const last = history.at(-1)
    if (last && last.action === next.action && last.next === next.next && last.due === next.due &&
      last.amount === next.amount && last.owner === next.owner && last.evidence.join('|') === next.evidence.join('|')) continue
    row.item.decisions = [...history, { ...next, id: row.item.id + ':decision:' + (history.length + 1), date: state.today }]
  }
  const estimatedByDay: Record<string, number> = {}
  for (const inflow of buildForecast(state, 90, 'schedule').inflows) {
    estimatedByDay[inflow.date] = (estimatedByDay[inflow.date] ?? 0) + cents(inflow.amount)
  }
  state.forecastSnapshots = [...(state.forecastSnapshots ?? []).filter(snapshot => snapshot.date !== state.today),
    { date: state.today, estimatedByDay }].slice(-16)
  return state
}

export type ControlCommand =
  | { kind: 'pause' | 'resume'; caseId: string }
  | { kind: 'route'; caseId: string; taskId: string; route: Omit<TaskRoute, 'issueId'> }

export function applyControl(prior: State, role: Role, command: ControlCommand): State {
  const state = cloneLedger(prior)
  const item = state.workflow?.cases[command.caseId]
  if (!item || item.status === 'complete') throw new Error('התיק כבר נסגר או שאינו קיים.')
  let detail: string
  if (command.kind === 'route') {
    requireRole(role, 'route')
    const task = item.task
    if (!task || task.id !== command.taskId) throw new Error('המשימה כבר השתנתה.')
    const route = command.route
    if (!owners.includes(route.owner) || !validDate(route.deadline) || route.deadline < state.today ||
      (route.assignee?.length ?? 0) > 80) throw new Error('יש לבחור מחלקה ומועד תקינים.')
    if (['payment', 'bankMatch', 'plan', 'deferral', 'billing'].includes(task.kind) && route.owner !== 'כספים') {
      throw new Error('משימה כספית נשארת באחריות צוות הכספים.')
    }
    item.taskRoute = { ...route, issueId: task.issueId }
    Object.assign(task, { owner: route.owner, assignee: route.assignee })
    detail = (route.escalation ? 'המשימה הוסלמה' : 'האחריות עודכנה') + ' · ' + route.owner + ' · ' + route.deadline
  } else {
    requireRole(role, 'outreach')
    const paused = command.kind === 'pause'
    if (!!item.outreachPaused === paused) return prior
    item.outreachPaused = paused
    detail = paused ? 'פניות שגרתיות הושהו' : 'פניות שגרתיות חודשו'
  }
  item.steps.push({ id: 'control:' + crypto.randomUUID(), date: state.today, actor: 'עובד', title: detail, detail: 'תפקיד בסימולציה: ' + roleLabels[role], issueId: item.task?.issueId })
  return state
}

export function mayResolve(role: Role, row: OperationalCase | undefined, material: number) {
  const task = row?.item.task
  if (!task) return false
  return canAct(role, resolvePermission(task, row.amount, material), task)
}
export function resolvePermission(task: Task, amount: number, material: number) {
  const financial = ['plan', 'deferral', 'billing', 'bankMatch'].includes(task.kind)
  return financial ? (['plan', 'deferral'].includes(task.kind) && amount >= material ? 'material' : 'finance') : 'task'
}

export function managementFacts(state: State, from: string, to: string) {
  const reportEnd = to < state.today ? to : state.today
  const snapshot = { ...state, today: reportEnd }
  const report = analyze(snapshot)
  const included = (date: string) => date >= from && date <= reportEnd
  const rows = operationalCases(state)
  const verified = state.receipts.filter(receipt => {
    const invoice = state.invoices.find(invoice => invoice.id === receipt.invoiceId)
    return receipt.verified && included(receipt.date) && invoice?.reviewed !== 'invalid' &&
      invoice?.contractId === receipt.contractId
  })
  const ages = [
    { label: 'טרם באיחור', start: 0, end: 0 }, { label: '1–30 ימים', start: 1, end: 30 },
    { label: '31–60 ימים', start: 31, end: 60 }, { label: '61–90 ימים', start: 61, end: 90 },
    { label: 'מעל 90 ימים', start: 91, end: Infinity },
  ].map(bucket => {
    const records = report.invoices.filter(row => row.invoice.reviewed !== 'invalid' && row.balance > 0 &&
      row.overdue >= bucket.start && row.overdue <= bucket.end)
    return { ...bucket, records, value: records.reduce((total, row) => total + cents(row.balance), 0) / 100 }
  })
  const commitments = rows.flatMap(row => (row.item.commitments ?? []).filter(promise => included(promise.date) && row.invoice).map(promise => {
    const verifiedByDue = invoiceView(row.invoice!, { ...state, today: promise.date }).net
    return { ...promise, item: row.item, kept: cents(verifiedByDue) - cents(promise.paidAtStart) >= cents(promise.amount) }
  }))
  const currentDisputes = rows.filter(row => row.item.status !== 'complete' &&
    row.blockers.some(issue => ['billing', 'service', 'entity'].includes(issue.kind)))
  const closedDisputes = rows.flatMap(row => row.item.issues.filter(issue => !!issue.resolved && ['billing', 'service', 'entity'].includes(issue.kind))
    .map(issue => {
      const closed = row.item.steps.find(step => step.id === 'resolved:' + issue.id)?.date
      return closed && included(closed) ? daysBetween(issue.date, closed) : undefined
    })).filter((days): days is number => days !== undefined && days >= 0)
  const allSteps = rows.flatMap(row => row.item.steps.filter(step => included(step.date)))
  const completedCases = rows.filter(row => row.item.status === 'complete' &&
    row.item.steps.some(step => step.id === 'financial-close' && included(step.date)))
  const withoutHuman = completedCases.filter(row => !row.item.steps.some(step => step.actor === 'עובד'))
  const concentration = report.cards.filter(row => row.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 5)
  const estimate = (state.forecastSnapshots ?? []).findLast(entry => entry.date >= from && entry.date < reportEnd)
  const forecastCheck = estimate ? {
    date: estimate.date,
    expected: Object.entries(estimate.estimatedByDay).reduce((sum, [date, amount]) =>
      date > estimate.date && date <= reportEnd ? sum + amount : sum, 0) / 100,
    verified: verified.filter(receipt => receipt.date > estimate.date)
      .reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0) / 100,
  } : undefined
  const deterioration = report.cards.flatMap(card => {
    const paid = card.entries.filter(row => row.paidOn && row.invoice.reviewed !== 'invalid')
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn)).slice(0, 4)
    if (paid.length < 4) return []
    const delay = paid.map(row => Math.max(0, daysBetween(row.due, row.paidOn)))
    const change = (delay[0] + delay[1] - delay[2] - delay[3]) / 2
    return change >= 5 ? [{ customer: card.customer, evidence: paid, change }] : []
  })
  const openingDate = shift(from, -1)
  const opening = state.invoices.filter(invoice => invoice.issued <= openingDate && invoice.reviewed !== 'invalid')
    .map(invoice => ({ invoice, view: invoiceView(invoice, { ...state, today: openingDate }) }))
    .filter(row => row.view.balance > 0 && row.view.overdue > 0)
  const recovery = opening.reduce((totals, row) => {
    const periodNet = verified.filter(receipt => receipt.invoiceId === row.invoice.id)
      .reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0)
    totals.opening += cents(row.view.balance)
    totals.verified += Math.min(cents(row.view.balance), Math.max(0, periodNet))
    return totals
  }, { opening: 0, verified: 0 })
  return { recovery: { opening: recovery.opening / 100, verified: recovery.verified / 100 }, ages, commitments, rows, concentration, report, forecastCheck, deterioration,
    verified: verified.reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0) / 100,
    disputes: currentDisputes, disputed: currentDisputes.reduce((sum, row) => sum + cents(row.amount), 0) / 100,
    resolvedDays: closedDisputes.length ? closedDisputes.reduce((sum, day) => sum + day, 0) / closedDisputes.length : undefined,
    verifiedCount: verified.length, automated: allSteps.filter(step => step.id.startsWith('out:')).length,
    human: allSteps.filter(step => step.actor === 'עובד').length,
    failures: rows.flatMap(row => row.item.mails).filter(mail => mail.result === 'bounced' && included(mail.date)).length,
    completed: completedCases.length, automatic: withoutHuman.length,
  }
}
