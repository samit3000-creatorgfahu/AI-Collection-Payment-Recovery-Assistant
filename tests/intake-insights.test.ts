import { expect, it } from 'vitest'
import { seed } from '../src/data'
import { enterInvoice, type InvoiceIntake } from '../src/intake'
import { checks, sampleWorkspace } from '../src/checks'
import { operationalSummary } from '../src/analytics'
import { runAutomation } from '../src/automation'
import { analyze } from '../src/engine'

const newIntake: InvoiceIntake = {
  customer: { id: 'C-TEST', name: 'Studio Input', payer: '', contact: 'billing@studio-input.example', tier: 'Tier 3', region: 'אמריקה' },
  contract: { id: 'CT-TEST' },
  invoice: { id: 'INV-NEW-TEST', issued: '2026-11-27', due: '2026-11-27', amount: 7200 },
}

it('records the first customer, contract and invoice together and enters collections', () => {
  const base = seed()
  const state = runAutomation(enterInvoice(base, newIntake))
  expect(state.customers.find(item => item.id === 'C-TEST')?.payer).toBe('Studio Input')
  expect(state.contracts.find(item => item.id === 'CT-TEST')?.customerId).toBe('C-TEST')
  expect(state.workflow!.cases['INV-NEW-TEST'].mails.some(mail => mail.address === 'billing@studio-input.example')).toBe(true)
  expect(base.invoices.some(item => item.id === 'INV-NEW-TEST')).toBe(false)
  expect(() => enterInvoice(state, { customer: { existing: 'C-TEST' }, contract: { existing: 'CT-TEST' },
    invoice: { ...newIntake.invoice, id: 'inv-new-test' } })).toThrow('מספר החשבונית כבר קיים')
})

it('does not mutate records when dates or existing contract ownership are invalid', () => {
  const base = seed()
  const snapshot = structuredClone(base)
  expect(() => enterInvoice(base, { ...newIntake, invoice: { ...newIntake.invoice, due: '2026-03-01' } })).toThrow()
  expect(() => enterInvoice(base, { ...newIntake, customer: { existing: 'C1' }, contract: { existing: 'CT-2' } })).toThrow('אינו משויך')
  expect(base).toEqual(snapshot)
})

it('builds each check using the same workflow, with evidence, messages and all five live statuses', () => {
  const sample = sampleWorkspace()
  const cases = sample.workflow!.cases
  expect(checks.every(item => !!cases[item.invoice])).toBe(true)
  expect(new Set(Object.values(cases).map(item => item.status))).toEqual(new Set(['working', 'waiting', 'bank', 'human', 'complete']))
  expect(cases['INV-2403'].task?.transfers?.length).toBe(1)
  expect(cases['INV-2409'].mails.some(mail => mail.id.startsWith('receipt-mail:'))).toBe(true)
  expect(cases['QA-2413'].mails.some(mail => mail.result === 'bounced')).toBe(true)
  expect(cases['QA-2414'].next).toBe('השלמת מסירת הקבלה')
})

it('matches analytics balances to the main ledger and reacts to manual inputs and scope', () => {
  const data = runAutomation(seed())
  expect(operationalSummary(data).total).toBe(analyze(data).balance)
  const old = operationalSummary(data, 'אמריקה', 'Tier 3')
  const current = operationalSummary(runAutomation(enterInvoice(data, newIntake)), 'אמריקה', 'Tier 3')
  expect(current.total - old.total).toBe(7200)
  expect(current.noReply).toBe(old.noReply + 1)
  expect(current.actions.reduce((sum, group) => sum + group.rows.length, 0)).toBe(current.rows.length)
  expect(operationalSummary(data, 'אירופה והמזה״ת', 'Tier 3').customers.every(item => item.region === 'אירופה והמזה״ת')).toBe(true)
})
