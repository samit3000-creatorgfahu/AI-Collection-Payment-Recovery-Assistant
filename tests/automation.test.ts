import { describe, expect, it } from 'vitest'
import { addBankEntry, classify, confirmBank, receiveMail, resolveTask, runAutomation, setSupportStatus, simulateBounce } from '../src/automation'
import { seed } from '../src/data'
import { invoiceView, shift } from '../src/engine'
import type { State } from '../src/types'

const invoice = (state: State, id = 'INV-2401') => state.invoices.find(invoice => invoice.id === id)!
const item = (state: State, id = 'INV-2401') => state.workflow!.cases[id]
const docs = (state: State) => Object.values(state.workflow!.documents).filter(doc => doc.kind === 'קבלה')
const prepare = () => runAutomation(seed())
const tick = (state: State, days: number) => runAutomation({ ...state, today: shift(state.today, days) })
function mail(state: State, body: string, id = 'in-1', invoiceId = 'INV-2401', attachment = false) {
  const customer = state.customers.find(customer => customer.id === item(state, invoiceId).customerId)!
  return runAutomation(receiveMail(state, invoiceId, { id, body, address: customer.contact, subject: 'Re: ' + invoiceId,
    attachment: attachment ? { name: 'wire.txt', blob: new Blob(['wire test']) } : undefined }))
}
function bank(state: State, amount: number, extras = {}) {
  return runAutomation(addBankEntry(state, { id: 'entry', payer: 'Northstar Systems', currency: 'USD',
    reference: 'WIRE-829', date: state.today, amount, allocations: [], ...extras }))
}
function assertBalance(state: State, balance: number, invoiceId = 'INV-2401') {
  expect(invoiceView(invoice(state, invoiceId), state).balance).toBe(balance)
}

describe('Automation First collections', () => {
  it('begins outreach on startup and preserves the same outbox across repeated runs', () => {
    const state = prepare()
    const record = item(state)
    expect(record.status).toBe('waiting')
    expect(record.mails.filter(mail => mail.result === 'sent')).toHaveLength(1)
    expect(record.mails.some(mail => mail.direction === 'in')).toBe(false)
    const same = runAutomation(state)
    expect(item(same).mails).toEqual(record.mails)
    expect(item(same).steps).toEqual(record.steps)
  })
  it('waits until the promised date, then follows up if no verified payment exists', () => {
    const state = mail(prepare(), 'We will pay on 2026-12-01.')
    expect(item(state).nextAt).toBe('2026-12-02')
    expect(item(tick(state, 4)).mails).toEqual(item(state).mails)
    const overdue = tick(state, 5)
    expect(item(overdue).mails.some(mail => mail.id.startsWith('promise-broken:'))).toBe(true)
  })
  it('requests clarification instead of collecting when an incoming message is ambiguous', () => {
    const state = mail(prepare(), 'We paid, but there is a service issue.')
    expect(item(state).next).toContain('בקשת הבהרה')
    expect(item(state).mails.at(-1)?.body).toContain('clarify')
    const next = tick(state, 7)
    expect(item(next).mails.at(-1)?.subject).toBe('השלמת מידע לתיק הגבייה')
    expect(item(tick(next, 7)).task?.kind).toBe('clarify')
    expect(classify("We haven't paid.").kind).toBe('unknown')
  })
  it('tracks no response and escalates only after the allowed number of followups', () => {
    const first = tick(prepare(), 7)
    const second = tick(first, 7)
    const blocked = tick(second, 7)
    const record = item(blocked)
    expect(record.task?.kind).toBe('silence')
    expect(record.mails.filter(mail => mail.direction === 'out' && mail.result === 'sent')).toHaveLength(3)
    expect(record.mails.every(mail => mail.issueId === record.task?.issueId)).toBe(true)
    const resumed = runAutomation(resolveTask(blocked, record.id, record.task!.id, 'השיחה תועדה'))
    expect(item(tick(resumed, 7)).mails.some(mail => mail.id === 'followup:1:1')).toBe(true)
  })
  it('preserves the formal due date until approval and automatically informs the customer', () => {
    const first = prepare()
    const record = item(runAutomation(first), 'INV-2408')
    expect(record.task?.date).toBe('2026-12-07')
    expect(invoice(first, record.invoiceId).revisedDue).toBe('')
    const accepted = runAutomation(resolveTask(first, record.id, record.task!.id, 'הדחייה אושרה'))
    expect(invoice(accepted, record.invoiceId).revisedDue).toBe('2026-12-07')
    expect(item(accepted, record.id).mails.at(-1)?.subject).toBe('החלטה בבקשת דחייה')
  })
  it('links service issue-specific correspondence and resumes after the source is updated', () => {
    const first = mail(prepare(), 'There is a service issue with log in.')
    const record = item(first)
    const issueId = record.task?.issueId
    expect(record.task?.owner).toBe('הצלחת לקוח')
    expect(record.mails.filter(mail => mail.issueId === issueId)).toHaveLength(2)
    const next = runAutomation(setSupportStatus(first, record.id, true))
    expect(item(next).issues.find(issue => issue.id === issueId)?.resolved).toBeTruthy()
    expect(item(next).mails.at(-1)?.issueId).toBe(issueId)
    expect(item(next).status).toBe('waiting')
  })
  it('tries the approved invoice copy and resolves a customer billing question on confirmation', () => {
    const first = mail(prepare(), 'This is an incorrect invoice.')
    expect(item(first).mails.at(-1)?.documents).toEqual(['invoice:INV-2401'])
    expect(item(first).status).toBe('waiting')
    const next = mail(first, 'The invoice is correct.', 'in-2')
    expect(item(next).issues.find(issue => issue.kind === 'billing')?.resolved).toContain('הלקוח אישר')
    const blocked = item(first, 'INV-2402')
    expect(blocked.task?.kind).toBe('billing')
    expect(blocked.mails.some(mail => mail.direction === 'out')).toBe(false)
  })
  it('blocks duplicate scheduled invoices before a payment demand', () => {
    const state = seed()
    state.invoices.push({ ...invoice(state), id: 'DUP-2401' })
    const processed = runAutomation(state)
    expect(item(processed).task?.reason).toContain('חשבונית נוספת')
    expect(item(processed, 'DUP-2401').mails).toHaveLength(0)
  })
  it('redelivers using only an approved fallback and records the failed attempt', () => {
    const state = runAutomation(simulateBounce(prepare(), 'INV-2401'))
    expect(item(state).mails[0].result).toBe('bounced')
    expect(item(state).mails.at(-1)?.address).toBe('ap@ns.example')
    expect(item(state).mails.at(-1)?.result).toBe('sent')
  })
})

describe('bank verification and completion', () => {
  it('keeps a bank movement waiting for evidence when a payer supplies only a transfer reference', () => {
    const textOnly = mail(prepare(), 'שילמנו. אסמכתה: WIRE-829')
    expect(item(textOnly).mails.some(mail => mail.body.includes('קובץ אסמכתת העברה'))).toBe(true)
    const seen = bank(textOnly, 48500)
    expect(item(seen).status).toBe('waiting')
    expect(() => confirmBank(seen, 'entry', true)).toThrow('יש לצרף קובץ אסמכתת תשלום')
    const withWrongFile = mail(seen, 'מצורפת אסמכתה: WIRE-999', 'new-file', 'INV-2401', true)
    expect(item(withWrongFile).status).toBe('working')
    expect(() => confirmBank(withWrongFile, 'entry', true)).toThrow()
  })
  it('separates attachment, bank movement and verification, closes, and cannot duplicate a receipt', () => {
    const reported = mail(prepare(), 'שילמנו. אסמכתה: WIRE-829', 'in-1', 'INV-2401', true)
    assertBalance(reported, 48500)
    expect(docs(reported)).toHaveLength(0)
    expect(reported.workflow!.documents['attachment:in-1'].file?.name).toBe('wire.txt')
    const seen = bank(reported, 48500)
    assertBalance(seen, 48500)
    expect(docs(seen)).toHaveLength(0)
    expect(item(seen).status).toBe('bank')
    const verified = runAutomation(confirmBank(seen, 'entry', true))
    assertBalance(verified, 0)
    expect(item(verified).status).toBe('complete')
    expect(docs(verified)).toHaveLength(1)
    expect(item(verified).mails.filter(mail => mail.id === 'receipt-mail:entry')).toHaveLength(1)
    expect(item(runAutomation(verified)).mails).toEqual(item(verified).mails)
    expect(() => confirmBank(verified, 'entry', true)).toThrow('כבר טופלה')
  })
  it('does not reduce the balance on a rejected bank result', () => {
    const reported = mail(prepare(), 'We paid, reference WIRE-829', 'in-1', 'INV-2401', true)
    const seen = bank(reported, 48500)
    const rejected = runAutomation(confirmBank(seen, 'entry', false, 'לא נמצא בבנק'))
    assertBalance(rejected, 48500)
    expect(docs(rejected)).toHaveLength(0)
    expect(item(rejected).mails.at(-1)?.subject).toContain('Updated transfer details requested')
    expect(item(rejected).mails.at(-1)?.body).toContain('Please reply with updated proof of payment')
    expect(item(rejected).status).toBe('waiting')
    expect(item(rejected).next).toContain('ממתין לפרטי העברה מעודכנים')
  })
  it('creates one receipt for a verified partial payment and resumes collection on the remainder', () => {
    const seen = bank(mail(prepare(), 'מצורפת אסמכתא: WIRE-829', 'in-1', 'INV-2401', true), 12500, { allocations: [{ invoiceId: 'INV-2401', amount: 12500 }] })
    const partial = runAutomation(confirmBank(seen, 'entry', true))
    assertBalance(partial, 36000)
    expect(partial.workflow!.finance['INV-2401'].status).toBe('שולם חלקית')
    expect(item(partial).status).toBe('waiting')
    expect(docs(partial)).toHaveLength(1)
  })
  it('allocates one verified movement to different invoices of the same payer and produces one shared receipt', () => {
    const state = seed()
    state.invoices.push({ ...invoice(state), id: 'BACK-1', issued: '2026-10-23', amount: 500 })
    const seen = bank(mail(prepareWith(state), 'We paid, reference WIRE-829', 'in-1', 'INV-2401', true), 1000, { allocations: [{ invoiceId: 'INV-2401', amount: 500 }, { invoiceId: 'BACK-1', amount: 500 }] })
    const verified = runAutomation(confirmBank(seen, 'entry', true))
    expect(docs(verified)).toHaveLength(1)
    expect(docs(verified)[0].caseIds).toEqual(['INV-2401', 'BACK-1'])
    expect(item(verified, 'BACK-1').status).toBe('complete')
    assertBalance(verified, 48000)
  })
  it('stops collection while a verified payment waits for receipt delivery retry', () => {
    const seen = bank(mail(prepare(), 'We paid, reference WIRE-829', 'in-1', 'INV-2401', true), 48500, { allocations: [{ invoiceId: 'INV-2401', amount: 48500 }], failNext: true })
    const pending = runAutomation(confirmBank(seen, 'entry', true))
    assertBalance(pending, 0)
    expect(item(pending).status).toBe('working')
    expect(docs(pending)).toHaveLength(1)
    expect(item(runAutomation(pending)).status).toBe('working')
    const done = tick(pending, 1)
    expect(item(done).status).toBe('complete')
    expect(item(done).mails.filter(mail => mail.id === 'receipt-mail:entry')).toHaveLength(1)
  })
  it('blocks incorrect payer or currency and retains the already-handled inbound message', () => {
    const base = prepare()
    const reported = mail(base, 'We paid, reference WIRE-829', 'in-1', 'INV-2401', true)
    const duplicated = mail(reported, 'We paid, reference WIRE-829')
    expect(item(duplicated).mails).toEqual(item(reported).mails)
    const wrong = bank(duplicated, 48500, { payer: 'Another Company' })
    expect(item(wrong).task?.kind).toBe('bankMatch')
    expect(() => confirmBank(wrong, 'entry', true)).toThrow('שם המשלם')
  })
})

function prepareWith(state: State) { return runAutomation(state) }
