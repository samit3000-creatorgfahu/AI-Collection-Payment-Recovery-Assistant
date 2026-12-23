import { cents, daysBetween, shift } from './engine'
import type { State } from './types'

export function historicalMetrics(state: State, start: string) {
  const simulation = state.simulation
  if (!simulation || start < shift(simulation.fixture.asOf, -365) || start > state.today) return undefined
  const duration = daysBetween(start, state.today) + 1
  const opening = shift(start, -1)
  const bills = state.invoices.filter(invoice => invoice.reviewed !== 'invalid' && invoice.issued <= state.today)
  const receipts = new Map<string, typeof state.receipts>()
  for (const receipt of state.receipts) {
    if (receipt.verified && receipt.date <= state.today) receipts.set(receipt.invoiceId, [...(receipts.get(receipt.invoiceId) ?? []), receipt])
  }
  let openingBalance = 0
  let closingBalance = 0
  let closingCurrent = 0
  let grossSales = 0
  let collectibleSales = 0
  for (const invoice of bills) {
    const ledger = (receipts.get(invoice.id) ?? []).filter(receipt => receipt.contractId === invoice.contractId)
    const outstanding = (date: string) => Math.max(0, cents(invoice.amount) - cents(invoice.credit) -
      ledger.filter(receipt => receipt.date <= date).reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0))
    if (invoice.issued <= opening) openingBalance += outstanding(opening)
    else {
      grossSales += cents(invoice.amount)
      collectibleSales += cents(invoice.amount) - cents(invoice.credit)
    }
    const closing = outstanding(state.today)
    closingBalance += closing
    if ((invoice.revisedDue || invoice.due) >= state.today) closingCurrent += closing
  }
  const collectible = openingBalance + collectibleSales - closingCurrent
  return {
    dso: grossSales > 0 ? ((openingBalance + closingBalance) / 2) / (grossSales / duration) : undefined,
    cei: collectible > 0 ? (openingBalance + collectibleSales - closingBalance) / collectible * 100 : undefined,
    opening: openingBalance / 100, sales: grossSales / 100, netSales: collectibleSales / 100,
    closing: closingBalance / 100, current: closingCurrent / 100,
  }
}
