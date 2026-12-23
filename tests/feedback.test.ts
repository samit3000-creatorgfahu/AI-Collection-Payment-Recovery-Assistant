import { expect, it } from 'vitest'
import { approvals, executeApproval } from '../src/approval'
import { invoiceView, shift } from '../src/engine'
import { collectOperationalMemory, chooseOutreach } from '../src/feedback'
import { createSimulation, simulate } from '../src/simulation'

it('requires matured repeated failures, adapts the next message, and separates its delivery from recovered cash', () => {
  const initial = simulate(createSimulation('small', 'learning'))
  const caseId = 'SIM-INV-001-6'
  const oneFailure = simulate(initial, shift(initial.today, 7))
  expect(oneFailure.workflow!.cases[caseId].mails.filter(mail => mail.strategy?.kind === 'clarify')).toHaveLength(0)
  const changed = simulate(oneFailure, shift(oneFailure.today, 7))
  const message = changed.workflow!.cases[caseId].mails.find(mail => mail.strategy?.kind === 'clarify')!
  expect(message.strategy?.evidence).toHaveLength(2)
  expect(message.body).toContain('מעכבת את התשלום')
  const memory = changed.operationalMemory!['SIM-C-001']
  const awaiting = memory.attempts.find(attempt => attempt.strategy === 'clarify')
  expect(awaiting).toMatchObject({ delivery: 'sent', recovered: 0, mature: false })
  expect(memory).toEqual(collectOperationalMemory(changed)['SIM-C-001'])
  const ready = simulate(changed, shift(changed.today, 3))
  const payment = approvals(ready).find(item => item.caseId === caseId)!
  expect(payment.kind).toBe('bank')
  expect(ready.operationalMemory!['SIM-C-001'].attempts.find(attempt => attempt.strategy === 'clarify')).toMatchObject({
    response: caseId + ':after-clarification', recovered: 0,
  })
  const verified = simulate(executeApproval(ready, payment, 'finance', { action: 'approve', note: 'Matched evidence and bank', proposal: '' }))
  expect(verified.operationalMemory!['SIM-C-001'].attempts.find(attempt => attempt.strategy === 'clarify')?.recovered).toBe(payment.amount)
  expect(simulate(verified).operationalMemory).toEqual(verified.operationalMemory)
  expect(verified.workflow!.cases[caseId].status).toBe('complete')
})

it('routes a mismatched payment and requires manager authority for a material rejected proposal', () => {
  const initial = simulate(createSimulation('small', 'learning'))
  const review = simulate(initial, shift(initial.today, 5))
  const requests = approvals(review)
  const ambiguous = requests.find(item => item.caseId === 'SIM-INV-002-6')!
  expect(ambiguous.blocked).toContain('שם המשלם')
  expect(() => executeApproval(review, ambiguous, 'finance', { action: 'approve', note: 'Reviewed', proposal: '' })).toThrow(/שם המשלם/)
  const plan = requests.find(item => item.kind === 'plan')!
  expect(plan.authority).toBe('material')
  const rejection = { action: 'reject', note: 'Material exception denied', proposal: '' } as const
  expect(() => executeApproval(review, plan, 'finance', rejection)).toThrow(/אינו מורשה/)
  const denied = simulate(executeApproval(review, plan, 'manager', rejection))
  expect(denied.workflow!.cases[plan.caseId].paymentPlan).toBeUndefined()
  expect(denied.workflow!.cases[plan.caseId].mails.some(mail => mail.id.startsWith('plan-result:'))).toBe(true)
  expect(denied.approvalHistory?.at(-1)?.action).toBe('reject')
  expect(() => executeApproval(denied, plan, 'manager', rejection)).toThrow(/השתנו/)
  const invoice = review.invoices.find(row => row.id === plan.caseId)!
  expect(invoiceView(invoice, denied).balance).toBe(invoiceView(invoice, review).balance)
})

it('uses only a corroborated approved alternate route and falls back after delivery failure', () => {
  const state = simulate(createSimulation('small', 'learning'))
  const customer = state.customers[0]
  const item = state.workflow!.cases['SIM-INV-001-6']
  const memory = state.operationalMemory![customer.id]
  const base = memory.attempts[0]
  memory.attempts = [
    { ...base, key: 'a', mature: true, date: '2026-11-02' },
    { ...base, key: 'b', mature: true, date: '2026-11-10' },
    { ...base, key: 'c', address: customer.alternateContact!, caseId: 'prior-one', response: 'reply-1' },
  ]
  expect(chooseOutreach(memory, item, customer).address).toBeUndefined()
  memory.attempts.push({ ...memory.attempts[2], key: 'd', caseId: 'prior-two', response: 'reply-2' })
  expect(chooseOutreach(memory, item, customer)).toMatchObject({ kind: 'alternate', address: customer.alternateContact })
  expect(chooseOutreach(memory, { ...item, bounced: [customer.alternateContact!] }, customer).address).toBeUndefined()
})
