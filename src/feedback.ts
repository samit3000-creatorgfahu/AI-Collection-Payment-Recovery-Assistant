import { collectionPolicy } from './collectionPolicy'
import { cents, daysBetween, invoiceView, shift } from './engine'
import type { CollectionCase, Mail } from './automationTypes'
import type { Customer, State } from './types'

export type Strategy = 'standard' | 'clarify' | 'alternate'
export type Attempt = {
  key: string; caseId: string; date: string; address: string; strategy: Strategy; deadline: string;
  delivery: 'sent' | 'bounced'; response?: string; receipts: string[]; recovered: number; mature: boolean;
}
export type CustomerMemory = {
  asOf: string; attempts: Attempt[];
  payments: { invoiceId: string; delay: number }[];
  promises: { caseId: string; id: string; state: 'kept' | 'missed' | 'pending' }[];
  disputes: { caseId: string; id: string; resolved: boolean }[];
  channels: { address: string; sent: number; distinctResponses: number; matureSilence: number }[];
}
const observedMail = /^(?:returned:)?(?:redeliver:)?(?:first$|followup:|promise-broken:)/
export const strategyLabels: Record<Strategy, string> = {
  standard: 'תזכורת רגילה', clarify: 'בירור ממוקד בעקבות חוסר מענה', alternate: 'פנייה לכתובת חלופית מאושרת',
}

export function collectOperationalMemory(state: State): Record<string, CustomerMemory> {
  const output: Record<string, CustomerMemory> = Object.fromEntries(state.customers.map(customer =>
    [customer.id, { asOf: state.today, attempts: [], payments: [], promises: [], disputes: [], channels: [] }]))
  const contacts = new Map(state.customers.map(customer => [customer.id, [customer.contact, customer.alternateContact].filter(Boolean).map(address => address!.trim().toLowerCase())]))
  const customers = new Map(state.contracts.map(contract => [contract.id, contract.customerId]))
  const invoices = new Map(state.invoices.map(invoice => [invoice.id, invoice]))
  const verified = new Map<string, State['receipts']>()
  for (const receipt of state.receipts) {
    if (!receipt.verified || receipt.date > state.today || invoices.get(receipt.invoiceId)?.contractId !== receipt.contractId) continue
    const list = verified.get(receipt.invoiceId) ?? []
    list.push(receipt)
    verified.set(receipt.invoiceId, list)
  }
  for (const invoice of invoices.values()) {
    const customer = customers.get(invoice.contractId)
    if (!customer || !output[customer] || invoice.reviewed === 'invalid' || invoice.issued > state.today || !verified.has(invoice.id)) continue
    const view = invoiceView(invoice, { ...state, receipts: verified.get(invoice.id)! })
    if (view.paidOn && view.paidOn >= shift(state.today, -365)) {
      output[customer].payments.push({ invoiceId: invoice.id, delay: daysBetween(view.due, view.paidOn) })
    }
  }
  for (const item of Object.values(state.workflow?.cases ?? {})) {
    const memory = output[item.customerId]
    const invoice = invoices.get(item.invoiceId)
    if (!memory) continue
    for (const promise of item.commitments ?? []) {
      const due = invoiceViewIfAvailable(promise.date)
      memory.promises.push({ caseId: item.id, id: promise.messageId, state: promise.date > state.today ? 'pending' :
        due - cents(promise.paidAtStart) >= cents(promise.amount) ? 'kept' : 'missed' })
    }
    function invoiceViewIfAvailable(date: string) {
      return (verified.get(item.invoiceId) ?? []).filter(receipt => receipt.date <= date)
        .reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0)
    }
    memory.disputes.push(...item.issues.filter(issue => ['billing', 'service', 'entity', 'refusal'].includes(issue.kind))
      .map(issue => ({ caseId: item.id, id: issue.id, resolved: !!issue.resolved })))
    const attempts: { mail: Mail; index: number; result: Attempt }[] = []
    for (const [index, mail] of item.mails.entries()) {
      if (mail.direction !== 'out' || !observedMail.test(mail.id) || mail.date < shift(state.today, -90)) continue
      const deadline = mail.strategy?.evaluateOn ?? shift(mail.date, collectionPolicy(state).reminderDays)
      attempts.push({ index, mail, result: {
        key: item.id + ':' + mail.id, caseId: item.id, date: mail.date, address: mail.address,
        strategy: mail.strategy?.kind ?? 'standard', deadline, delivery: mail.result === 'bounced' ? 'bounced' : 'sent',
        mature: state.today >= deadline, receipts: [], recovered: 0,
      } })
    }
    const owner = (date: string, before = Infinity) => attempts.findLast(entry =>
      entry.index < before && entry.mail.result === 'sent' && entry.mail.date <= date && date <= entry.result.deadline)
    const approved = new Set(contacts.get(item.customerId) ?? [])
    for (const [index, mail] of item.mails.entries()) {
      if (mail.direction !== 'in' || mail.date > state.today || !approved.has(mail.address.trim().toLowerCase())) continue
      const entry = owner(mail.date, index)
      if (entry && entry.mail.address === mail.address.trim().toLowerCase()) entry.result.response ??= mail.id
    }
    if (invoice?.reviewed !== 'invalid') {
      for (const receipt of verified.get(item.invoiceId) ?? []) {
        if (receipt.date <= (attempts[0]?.mail.date ?? state.today)) continue
        const entry = owner(receipt.date)
        if (!entry) continue
        entry.result.receipts.push(receipt.id)
        entry.result.recovered += (cents(receipt.amount) - cents(receipt.refunded)) / 100
      }
    }
    memory.attempts.push(...attempts.map(entry => entry.result))
  }
  for (const memory of Object.values(output)) {
    const byAddress = new Map<string, Attempt[]>()
    for (const attempt of memory.attempts) {
      if (attempt.delivery !== 'sent') continue
      const group = byAddress.get(attempt.address) ?? []
      group.push(attempt)
      byAddress.set(attempt.address, group)
    }
    memory.channels = [...byAddress].map(([address, attempts]) => ({
      address, sent: attempts.length,
      distinctResponses: new Set(attempts.filter(attempt => attempt.response).map(attempt => attempt.caseId)).size,
      matureSilence: attempts.filter(attempt => attempt.mature && !attempt.response && !attempt.recovered).length,
    }))
  }
  return output
}

export function chooseOutreach(memory: CustomerMemory | undefined, item: CollectionCase, customer: Customer) {
  const unanswered = memory?.attempts.filter(attempt => attempt.delivery === 'sent' && attempt.mature && !attempt.response && !attempt.recovered) ?? []
  const sameCase = unanswered.filter(attempt => item.id === attempt.caseId && attempt.strategy === 'standard')
  const primary = customer.contact.trim().toLowerCase()
  const alternate = customer.alternateContact?.trim().toLowerCase()
  const primaryEvidence = unanswered.filter(attempt => attempt.address === primary)
  const altEvidence = memory?.attempts.filter(attempt => attempt.address === alternate && attempt.response) ?? []
  if (alternate && alternate !== primary && !item.bounced?.includes(alternate) && primaryEvidence.length >= 2 &&
      new Set(altEvidence.map(attempt => attempt.caseId)).size >= 2) {
    return { kind: 'alternate' as const, address: alternate, confidence: 'corroborated' as const,
      evidence: [...primaryEvidence.slice(-2), ...altEvidence.slice(-3)].map(attempt => attempt.key) }
  }
  if (new Set(sameCase.map(attempt => attempt.date)).size >= 2) {
    return { kind: 'clarify' as const, address: undefined, confidence: 'limited' as const,
      evidence: sameCase.slice(-2).map(attempt => attempt.key) }
  }
  return { kind: 'standard' as const, address: undefined, confidence: 'baseline' as const, evidence: [] as string[] }
}
