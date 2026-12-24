import { cloneLedger } from './cloneLedger'
import { applyControl, resolvePermission, taskDeadline } from './agent'
import { bankAllocationIssue, confirmBank, proofsForBank, resolveTask } from './automation'
import { canAct, collectionPolicy, requireRole, roleLabels, type Role } from './collectionPolicy'
import { cents, invoiceView, shift, validDate } from './engine'
import type { State } from './types'

export type Approval = {
  id: string; kind: 'bank' | 'plan' | 'deferral'; caseId: string; caseIds: string[];
  title: string; reason: string; customer: string; amount: number; deadline: string; assignee: string;
  evidence: string[]; proposal: string; fingerprint: string;
  authority: Parameters<typeof canAct>[1]; blocked?: string;
}
export type ApprovalCommand =
  | { action: 'approve' | 'reject'; note: string; proposal: string }
  | { action: 'request' | 'reassign'; note: string }
export type ApprovalRecord = {
  id: string; requestId: string; cases: string[]; date: string; actor: string; role: Role;
  action: ApprovalCommand['action']; note: string; effect: string; proposal?: string; fingerprint: string;
}

export function approvals(state: State): Approval[] {
  const workflow = state.workflow
  if (!workflow) return []
  const requests: Approval[] = []
  const invoices = new Map(state.invoices.map(invoice => [invoice.id, invoice]))
  const names = new Map(state.customers.map(customer => [customer.id, customer.name]))
  const finance = state.simulation?.fixture.employees.find(person => person.role === 'finance')?.name ?? 'כספים'
  const manager = state.simulation?.fixture.employees.find(person => person.role === 'manager')?.name ?? 'מנהל פיננסים'
  const facts = (id: string) => {
    const invoice = invoices.get(id)
    if (!invoice) return null
    const { balance, due, net } = invoiceView(invoice, state)
    return [invoice.amount, invoice.credit, invoice.reviewed, invoice.billingName, invoice.contractId, balance, due, net]
  }
  for (const item of Object.values(workflow.cases)) {
    const task = item.task
    if (!task || (task.kind !== 'plan' && task.kind !== 'deferral')) continue
    const invoice = invoices.get(item.invoiceId)
    if (!invoice) continue
    const view = invoiceView(invoice, state)
    if (!view.balance) continue
    const kind = task.kind
    const first = Math.floor(cents(view.balance) / 2) / 100
    const authority = resolvePermission(task, view.balance, collectionPolicy(state).materialApprovalAmount)
    const evidence = [item.invoiceId, ...item.mails.filter(mail => mail.direction === 'in').slice(-3).map(mail => mail.id)]
    const deadline = taskDeadline(item)
    const proposal = kind === 'deferral' ? task.date ?? '' :
      shift(item.issues.find(issue => issue.id === task.issueId)?.date ?? state.today, 14) + ' ' + first + '\n' +
      shift(item.issues.find(issue => issue.id === task.issueId)?.date ?? state.today, 44) + ' ' + ((cents(view.balance) - cents(first)) / 100)
    requests.push({
      id: task.id, kind, caseId: item.id, caseIds: [item.id], title: kind === 'plan' ? 'פריסת תשלום' : 'דחיית מועד תשלום',
      authority, reason: task.reason, customer: names.get(item.customerId) ?? item.customerId,
      amount: view.balance, deadline, assignee: authority === 'material' ? manager : task.assignee || finance, evidence, proposal,
      fingerprint: JSON.stringify([task, deadline, facts(item.invoiceId), evidence, authority, item.outreachPaused]),
    })
  }
  for (const bank of workflow.bank) {
    if (bank.status !== 'seen') continue
    const proof = proofsForBank(state, bank)
    const caseIds = [...new Set([...bank.allocations.map(part => part.invoiceId), ...proof.flatMap(document => document.caseIds)])]
    const items = caseIds.flatMap(id => workflow.cases[id] ? [workflow.cases[id]] : [])
    const first = items.find(item => item.status === 'bank' && item.task?.transfers?.includes(bank.id)) ??
      items.find(item => item.task?.kind === 'bankMatch' && item.task.transfers?.includes(bank.id))
    if (!first || !proof.length) continue
    const evidence = [bank.reference, ...proof.map(document => document.title)]
    requests.push({
      id: bank.id, kind: 'bank', caseId: first.id, caseIds,
      title: first.task?.kind === 'bankMatch' ? 'בירור התאמת בנק' : 'אימות קבלת כסף בבנק',
      blocked: bankAllocationIssue(state, bank) || undefined,
      reason: first.task?.reason ?? 'נמצאו תנועת בנק ואסמכתת תשלום תואמת.', customer: names.get(first.customerId) ?? bank.payer,
      amount: bank.amount, deadline: taskDeadline(first), assignee: first.task?.assignee ?? finance, evidence, proposal: '',
      authority: 'finance',
      fingerprint: JSON.stringify([bank, first.task, taskDeadline(first), caseIds.map(facts), proof.map(({ id, amount, reference, caseIds, file }) =>
        [id, amount, reference, caseIds, file?.name, file?.blob.size])]),
    })
  }
  return requests.sort((a, b) => a.deadline.localeCompare(b.deadline) || b.amount - a.amount || a.id.localeCompare(b.id))
}

export function executeApproval(prior: State, shown: Approval, role: Role, command: ApprovalCommand): State {
  const request = approvals(prior).find(item => item.id === shown.id && item.kind === shown.kind)
  if (!request || request.fingerprint !== shown.fingerprint) throw new Error('הראיות או פרטי הפעולה השתנו. פתחו את הבקשה המעודכנת.')
  const action = command.action
  requireRole(role, action === 'reassign' ? 'route' : request.authority, prior.workflow?.cases[request.caseId]?.task)
  const expected = command.note.trim()
  if (!expected || expected.length > 500) throw new Error('יש להזין הסבר או שם של עד 500 תווים.')
  const actor = prior.simulation?.fixture.employees.find(person => person.role === role)?.name ?? roleLabels[role]
  const accepted = action === 'approve'
  const item = prior.workflow!.cases[request.caseId]
  let next: State
  let effect: string
  if (action === 'reassign') {
    if (!item.task) throw new Error('לא נמצאה משימה לשיוך.')
    next = applyControl(prior, role, { kind: 'route', caseId: item.id, taskId: item.task.id,
      route: { owner: item.task.owner, assignee: expected, deadline: request.deadline < prior.today ? prior.today : request.deadline } })
    effect = 'האחריות שויכה אל ' + expected
  } else if (action === 'request') {
    next = cloneLedger(prior)
    effect = 'נרשמה בקשה להשלמת מידע בתיק'
  } else {
    if (accepted && request.blocked) throw new Error(request.blocked)
    if (!('proposal' in command)) throw new Error('חסרים פרטי הפעולה שאושרה.')
    let input = prior
    if (request.kind === 'deferral' && accepted) {
      if (!validDate(command.proposal)) throw new Error('יש להזין מועד תקין.')
      input = cloneLedger(prior)
      input.workflow!.cases[request.caseId].task!.date = command.proposal
    }
    next = request.kind === 'bank' ? confirmBank(input, request.id, accepted, expected, actor) :
      resolveTask(input, request.caseId, request.id, request.kind === 'plan' && accepted ? command.proposal : expected, accepted, actor)
    effect = accepted ? 'הפעולה בוצעה לפי הפרטים שאושרו' : 'הבקשה נדחתה והטיפול עודכן'
    if (request.kind === 'bank' && !accepted) {
      const addresses = [...new Set(request.caseIds.flatMap(id => next.workflow?.cases[id]?.mails
        .filter(mail => mail.id === 'bank-rejected-mail:' + request.id && mail.result === 'sent').map(mail => mail.address) ?? []))]
      effect = addresses.length ? 'התאמת הבנק נדחתה. נשלח מייל לבקשת פרטי העברה מעודכנים אל ' + addresses.join(', ') + '.' :
        'התאמת הבנק נדחתה. אין מייל יוצא מתועד עבור הדחייה. ראו בתיק את הפעולה הנדרשת.'
    }
  }
  const event = {
    id: crypto.randomUUID(), requestId: request.id, cases: request.caseIds, date: prior.today, actor, role, action,
    note: expected, effect, fingerprint: request.fingerprint,
    proposal: action === 'approve' && 'proposal' in command && request.kind !== 'bank' ? command.proposal : undefined,
  }
  next.approvalHistory = [...(next.approvalHistory ?? []), event]
  for (const id of request.caseIds) {
    const row = next.workflow?.cases[id]
    row?.steps.push({ id: event.id, date: prior.today, actor: 'עובד', title: effect,
      detail: expected, authorizedBy: actor, issueId: item.task?.issueId })
  }
  return next
}
