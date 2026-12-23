import { describe, expect, it } from 'vitest'
import { approvals, executeApproval } from '../src/approval'
import { analyze, cents, invoiceView, shift } from '../src/engine'
import { createSimulation, defaultFixture, simulate, validateFixture } from '../src/simulation'
import { portfolio, primaryStatus } from '../src/portfolio'

const start = (scenario = 'portfolio') => simulate(createSimulation('small', scenario))
const advance = (state: ReturnType<typeof start>, days: number) => simulate(state, shift(state.today, days))

describe('synthetic company and reactive agent', () => {
  it('builds reproducible, related company records with matching bank and ledger history', () => {
    const first = createSimulation('standard', 'portfolio')
    expect(first).toEqual(createSimulation('standard', 'portfolio'))
    expect(first.customers).toHaveLength(100)
    expect(first.invoices).toHaveLength(600)
    expect(createSimulation('stress', 'portfolio').invoices).toHaveLength(1440)
    expect(new Set(first.invoices.map(row => row.id)).size).toBe(600)
    expect(first.invoices.every(invoice => invoice.reportedBalance === invoiceView(invoice, first).balance)).toBe(true)
    expect(first.receipts.every(receipt => first.workflow!.bank.some(bank => bank.legacyReceiptId === receipt.id && bank.amount === receipt.amount))).toBe(true)
    expect(first.customers.every(customer => customer.contact.endsWith('.example'))).toBe(true)
    const total = first.invoices.reduce((sum, invoice) => sum + cents(invoice.reportedBalance!), 0)
    expect(cents(analyze(first).balance)).toBe(total)
    expect(() => validateFixture({ ...defaultFixture(), currency: 'EUR' })).toThrow()
    expect(() => validateFixture({ ...defaultFixture(), seed: -1 })).toThrow()
    expect(validateFixture({ ...defaultFixture(), bankAccount: 'should not be imported' })).not.toHaveProperty('bankAccount')
  })

  it('waits for proof and a separate bank movement, authorizes once, sends receipt, and retains unpaid partial balances', () => {
    const initial = start('payments')
    expect(initial.simulation!.journal).toHaveLength(0)
    for (const id of Object.keys(initial.simulation!.roster)) expect(initial.workflow!.cases[id].mails.some(mail => mail.direction === 'out')).toBe(true)
    const proof = advance(initial, 1)
    expect(approvals(proof).filter(item => item.kind === 'bank')).toHaveLength(0)
    expect(Object.values(proof.workflow!.documents).some(document => document.paymentProof)).toBe(true)
    const deposited = advance(proof, 4)
    const bankRequests = approvals(deposited).filter(item => item.kind === 'bank')
    expect(bankRequests).toHaveLength(4)
    const full = bankRequests.find(item => deposited.simulation!.roster[item.caseId] === 'pay')!
    const partial = bankRequests.find(item => deposited.simulation!.roster[item.caseId] === 'partial')!
    expect(deposited.workflow!.bank.find(bank => bank.id === full.id)?.sent).toBeUndefined()
    const decision = { action: 'approve', note: 'Verified in the synthetic bank', proposal: '' } as const
    expect(() => executeApproval(deposited, full, 'collector', decision)).toThrow()
    const stale = structuredClone(deposited)
    stale.workflow!.bank.find(row => row.id === full.id)!.payer = 'Changed payer'
    expect(() => executeApproval(stale, full, 'finance', decision)).toThrow(/השתנו/)
    const verified = simulate(executeApproval(deposited, full, 'finance', decision))
    expect(verified.workflow!.cases[full.caseId].status).toBe('complete')
    expect(verified.workflow!.bank.find(bank => bank.id === full.id)?.sent).toBe(true)
    expect(() => executeApproval(verified, full, 'finance', decision)).toThrow()
    expect(verified.receipts.filter(row => row.id.startsWith(full.id + ':'))).toHaveLength(1)
    const recoveredPart = simulate(executeApproval(verified, partial, 'finance', decision))
    expect(recoveredPart.workflow!.cases[partial.caseId].status).not.toBe('complete')
    expect(invoiceView(recoveredPart.invoices.find(invoice => invoice.id === partial.caseId)!, recoveredPart).balance).toBeGreaterThan(0)
    expect(recoveredPart.approvalHistory?.map(row => row.role)).toEqual(['finance', 'finance'])
  })

  it('records broken promises, resolves a service blocker, and escalates an overdue dispute only once', () => {
    const current = advance(start(), 20)
    const byBehavior = (behavior: string) => current.workflow!.cases[
      Object.keys(current.simulation!.roster).find(id => current.simulation!.roster[id] === behavior)!]
    expect(byBehavior('missed').steps.some(step => step.id.startsWith('promise-broken:'))).toBe(true)
    expect(byBehavior('service').issues.some(issue => issue.kind === 'service' && issue.resolved)).toBe(true)
    expect(byBehavior('billing').task?.owner).toBe('כספים')
    expect(byBehavior('billing').taskRoute?.escalation).toBe(true)
    expect(current.simulation!.journal.filter(event => event.caseId === byBehavior('billing').id && event.kind === 'escalation')).toHaveLength(1)
    expect(byBehavior('bounce').mails.some(mail => mail.result === 'bounced')).toBe(true)
    expect(byBehavior('bounce').mails.some(mail => mail.address.startsWith('billing@') && mail.result === 'sent')).toBe(true)
    expect(byBehavior('plan').paymentPlan).toBeUndefined()
    expect(approvals(current).some(item => item.kind === 'plan')).toBe(true)
    expect(approvals(current).some(item => item.kind === 'deferral')).toBe(true)
  })

  it('validates modified installment terms and maintains mutually exclusive groups', () => {
    const prior = advance(start('terms'), 2)
    const plan = approvals(prior).find(item => item.kind === 'plan')!
    const date = shift(prior.today, 10)
    const second = shift(prior.today, 20)
    const approval = { action: 'approve', note: 'Agreed with customer', proposal: date + ' 1\n' + second + ' ' + (plan.amount - 1) } as const
    const approved = simulate(executeApproval(prior, plan, 'admin', approval))
    expect(approved.workflow!.cases[plan.caseId].paymentPlan?.payments).toEqual([{ date, amount: 1 }, { date: second, amount: plan.amount - 1 }])
    expect(approvals(approved).some(item => item.id === plan.id)).toBe(false)
    const before = portfolio(prior).slice(0, 6)
    const cases = Object.values(prior.workflow!.cases)
    expect(before.reduce((sum, group) => sum + group.count, 0)).toBe(cases.length)
    expect(before.find(group => group.id === 'portfolio-approval')?.count).toBe(cases.filter(item => primaryStatus(item) === 'portfolio-approval').length)
    expect(advance(start('terms'), 2)).toEqual(prior)
  })
})
