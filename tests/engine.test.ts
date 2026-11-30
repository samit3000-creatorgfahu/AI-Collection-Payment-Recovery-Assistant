import { describe, expect, it } from 'vitest'
import { seed, scenarios } from '../src/data'
import { addEvent, advance, analyze, detectReply, invoiceView, recordDecision, resolveDeferral, saveReceipt, shift, threeMonthsAfter, validDate } from '../src/engine'
import { reviewCsv } from '../src/import'
import type { ActionType, State } from '../src/types'

const action = (state: State, customerId: string, type: ActionType) =>
  analyze(state).cases.find(item => item.recommendation.customerId === customerId && item.recommendation.type === type)!
const invoice = (state: State, id: string) => state.invoices.find(item => item.id === id)!

describe('workspaces and dates', () => {
  it('loads all scenarios with referential integrity', () => {
    for (const scenario of scenarios) {
      const state = seed(scenario.id)
      expect(state.scenario).toBe(scenario.id)
      expect(state.invoices.every(row => state.contracts.some(contract => contract.id === row.contractId))).toBe(true)
      expect(state.receipts.every(row => !row.invoiceId || invoice(state, row.invoiceId).contractId === row.contractId)).toBe(true)
      expect(analyze(state).balance).toBeGreaterThan(0)
      if ('focus' in scenario) expect(analyze(state).cards.some(card => card.customer.id === scenario.focus)).toBe(true)
    }
  })
  it('handles invalid dates, tomorrow and the three-calendar-month window', () => {
    expect(validDate('2026-02-30')).toBe(false)
    expect(threeMonthsAfter('2026-11-30')).toBe('2027-02-28')
    expect(shift('2026-12-31', 1)).toBe('2027-01-01')
    expect(() => advance(seed(), '2026-11-26')).toThrow('אינו מוקדם')
  })
})

describe('collection calculations and case routing', () => {
  it('matches summaries to their detail rows', () => {
    const data = analyze(seed())
    expect(data.overdue).toBe(data.late.reduce((sum, item) => sum + item.balance, 0))
    expect(data.balance).toBe(data.cards.reduce((sum, card) => sum + card.balance, 0))
    expect(data.flagged.map(card => card.customer.id)).toContain('C1')
    expect(data.renewals.map(contract => contract.id)).toEqual(["CT-1", "CT-2", "CT-4", "CT-11"])
  })
  it('reduces the balance only by effective verified allocations and excludes future receipts', () => {
    const state = seed()
    const row = invoice(state, 'INV-2403')
    expect(invoiceView(row, state)).toMatchObject({ balance: 40000, overdue: 19, net: 20000 })
    const record = state.receipts.find(item => item.id === 'RC-201')!
    expect(invoiceView(row, saveReceipt(state, { ...record, invoiceId: row.id, verified: false })).balance).toBe(40000)
    const matched = saveReceipt(state, { ...record, invoiceId: row.id, refunded: 1000 })
    expect(invoiceView({ ...row, credit: 2000 }, matched).balance).toBe(32500)
    expect(invoiceView(row, { ...state, today: '2026-11-09' }).balance).toBe(60000)
    expect(() => saveReceipt(state, { ...record, invoiceId: 'INV-2401' })).toThrow('אותו חוזה')
  })
  it('raises repeat payer risk and routes a strategic account before its due date', () => {
    const state = seed('before')
    expect(action(state, 'C1', 'personal').recommendation).toMatchObject({ risk: 'גבוה', owner: 'מנהל הלקוח', priority: 3 })
    expect(analyze(state).late.some(row => row.invoice.id === 'INV-2401')).toBe(false)
  })
  it('routes a wrong billed entity, amount mismatch and unallocated receipt to finance', () => {
    const state = seed()
    expect(action(state, 'C2', 'billing').recommendation.owner).toBe('כספים')
    expect(action(state, 'C10', 'billing').recommendation.evidence.join(' ')).toContain('חיוב מתוכנן')
    expect(action(state, 'C3', 'verify').recommendation.owner).toBe('כספים')
    for (const id of ['C2', 'C3', 'C10']) expect(action(state, id, 'reminder')).toBeUndefined()
  })
  it('creates missing-invoice checks only after the scheduled date', () => {
    const state = seed()
    state.contracts = state.contracts.map(row => row.id === 'CT-7' ? { ...row, expectedOn: '2026-11-28' } : row)
    expect(action(state, 'C7', 'missing')).toBeUndefined()
    expect(action({ ...state, today: '2026-11-28' }, 'C7', 'missing')).toBeUndefined()
    expect(action({ ...state, today: '2026-11-29' }, 'C7', 'missing')).toBeDefined()
  })
  it('routes conflicting identity evidence without labeling the company as fraud', () => {
    const state = seed()
    expect(action(state, 'C5', 'entity').recommendation.owner).toBe('תפעול')
    expect(analyze(state).cards.find(card => card.customer.id === 'C5')?.risk).toBe('מידע חלקי')
    state.customers[4].evidenceSource = ''
    expect(action(state, 'C5', 'entity')).toBeUndefined()
  })
  it('keeps a claimed payment open until a verified full allocation', () => {
    const state = seed()
    const record = action(state, 'C6', 'verify')
    expect(record.recommendation.reason).toContain('שילמנו')
    expect(() => recordDecision(state, record, 'בוצעה', 'כספים', '')).toThrow('תקבול')
    const receipt = { id: 'TEST-1', contractId: 'CT-6', invoiceId: 'INV-2406', date: state.today, amount: 12300, refunded: 0, verified: false }
    const unverified = saveReceipt(state, receipt)
    expect(invoiceView(invoice(state, receipt.invoiceId), unverified).balance).toBe(12300)
    const verified = saveReceipt(unverified, { ...receipt, verified: true })
    expect(invoiceView(invoice(state, receipt.invoiceId), verified).balance).toBe(0)
    expect(action(verified, 'C6', 'verify')).toBeUndefined()
    expect(verified.decisions[record.recommendation.id].decision.status).toBe('בוצעה')
  })
  it('changes the effective due date only on human approval and preserves the original', () => {
    const state = seed()
    const row = invoice(state, 'INV-2408')
    const record = action(state, 'C8', 'approve_date')
    expect(invoiceView(row, state).due).toBe('2026-11-22')
    const denied = resolveDeferral(state, record, false, 'לא אושר')
    expect(invoiceView(invoice(denied, row.id), denied).due).toBe('2026-11-22')
    expect(denied.decisions[record.recommendation.id].decision.status).toBe('נדחתה')
    const approved = resolveDeferral(state, record, true, '')
    expect(invoice(approved, row.id).due).toBe('2026-11-22')
    expect(invoiceView(invoice(approved, row.id), approved).due).toBe('2026-12-07')
    expect(approved.events.find(event => event.id === record.recommendation.eventId)?.closed).toBe(true)
  })
  it('suppresses payment reminders for a service blocker and re-evaluates after its closure', () => {
    const state = seed()
    const record = action(state, 'C4', 'service')
    expect(record.recommendation.owner).toBe('הצלחת לקוח')
    expect(action(state, 'C4', 'reminder')).toBeUndefined()
    const closed = recordDecision(state, record, 'בוצעה', 'הצלחת לקוח', '', 'תוקן')
    expect(action(closed, 'C4', 'reminder')).toBeDefined()
    expect(closed.events.find(event => event.id === record.recommendation.eventId)?.closed).toBe(true)
  })
  it('honors a future promise and detects a broken promise as a risk signal', () => {
    const original = seed()
    const state = addEvent(original, { customerId: 'C9', invoiceId: 'INV-2409', type: 'promise', text: 'נשלם מחר',
      targetDate: '2026-11-28', closed: false, simulated: true })
    expect(action(state, 'C9', 'reminder')).toBeUndefined()
    expect(action({ ...state, today: '2026-11-29' }, 'C9', 'reminder').recommendation.risk).toBe('גבוה')
  })
})

describe('simulated actions and idempotency', () => {
  it('writes one reminder per cycle, blocks variants with a service or verification issue, and never auto-sends a personal escalation', () => {
    const state = advance(seed('automation'), '2026-11-27')
    expect(state.events.filter(event => event.type === 'message').map(event => event.customerId)).toEqual(['C9'])
    const rerun = advance(state, '2026-11-27')
    expect(rerun.events).toEqual(state.events)
    const nextCycle = advance(rerun, '2026-12-04')
    expect(nextCycle.events.filter(event => event.type === 'message' && event.customerId === 'C9')).toHaveLength(2)
  })
  it('does not auto-send when the simulation switch is off', () => {
    expect(advance({ ...seed('automation'), auto: false }, '2026-11-27').events.some(item => item.type === 'message')).toBe(false)
  })
  it('requires approval for a personal message and blocks a stale approval after a balance change', () => {
    const state = seed()
    const item = action(state, 'C1', 'personal')
    expect(() => recordDecision(state, item, 'בוצעה', 'מנהל הלקוח', 'טקסט', '', true)).toThrow('דורשת אישור')
    const approved = recordDecision(state, item, 'אושרה', 'מנהל הלקוח', item.decision.message)
    const same = action(approved, 'C1', 'personal')
    const credit = { ...approved, invoices: approved.invoices.map(inv => inv.id === 'INV-2401' ? { ...inv, credit: 100 } : inv) }
    expect(() => recordDecision(credit, same, 'בוצעה', 'מנהל הלקוח', same.decision.message, '', true)).toThrow('נתוני הפנייה השתנו')
    const paid = saveReceipt(approved, { id: 'TEST-2', contractId: 'CT-1', invoiceId: 'INV-2401',
      date: state.today, amount: 48500, refunded: 0, verified: true })
    expect(() => recordDecision(paid, same, 'בוצעה', 'מנהל הלקוח', same.decision.message, '', true)).toThrow('כבר אינה רלוונטית')
    expect(analyze(paid).history.find(record => record.recommendation.id === same.recommendation.id)?.decision.status).toBe('הוחלפה')
  })
  it('classifies common Hebrew and English replies and handles a simple negation', () => {
    expect(detectReply('We already paid')).toBe('paid_claim')
    expect(detectReply("We haven't paid")).toBe('note')
    expect(detectReply('האם אפשר לדחות?')).toBe('deferral')
    expect(detectReply('יש תקלה להתחברות')).toBe('service')
    expect(detectReply('Incorrect invoice')).toBe('billing')
    expect(detectReply('נשלם בשבוע הבא')).toBe('promise')
  })
})

describe('CSV', () => {
  const header = 'invoice_id,contract_id,issued,due,amount,billing_name\r\n'
  it('reads quoted fields, BOM and CRLF', () => {
    const result = reviewCsv('\uFEFF' + header + 'TEST,CT-1,2026-10-24,2026-11-20,12.5,"Name, ""Inc"""', seed())
    expect(result.errors).toHaveLength(0)
    expect(result.invoices[0]).toMatchObject({ amount: 12.5, billingName: 'Name, "Inc"', source: 'imported' })
  })
  it('collects duplicate, missing-reference and malformed-date failures before import', () => {
    const result = reviewCsv(header + [
      'INV-2401,CT-1,2026-10-24,2026-11-20,12.5,Name',
      'NEW1,CT-99,2026-10-24,2026-11-20,12.5,Name',
      'NEW2,CT-1,2026-02-30,2026-11-20,12.5,Name',
    ].join('\n'), seed())
    expect(result.errors).toHaveLength(3)
    expect(result.invoices).toHaveLength(0)
  })
})
