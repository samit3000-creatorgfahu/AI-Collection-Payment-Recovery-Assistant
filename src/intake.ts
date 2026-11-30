import { normalized } from './engine'
import { validateInvoice } from './import'
import type { Contract, Customer, Invoice, State } from './types'

type CustomerInput = Pick<Customer, 'id' | 'name' | 'payer' | 'contact' | 'tier' | 'region'>
export type InvoiceIntake = {
  customer: { existing: string } | CustomerInput
  contract: { existing: string } | { id: string }
  invoice: Pick<Invoice, 'id' | 'amount' | 'issued' | 'due'>
}

export function enterInvoice(state: State, input: InvoiceIntake) {
  let customers = state.customers
  let contracts = state.contracts
  const customerData = input.customer
  const contractData = input.contract
  let customer: Customer | undefined
  if ('existing' in customerData) {
    customer = customers.find(row => row.id === customerData.existing)
    if (!customer) throw new Error('הלקוח שנבחר כבר אינו זמין.')
  } else {
    const name = customerData.name.trim()
    const contact = customerData.contact.trim()
    if (!name || !customerData.id || customers.some(row => row.id === customerData.id)) throw new Error('יש להזין שם לקוח ולנסות שוב.')
    if (contact && !/^\S+@\S+\.\S+$/.test(contact)) throw new Error('כתובת המייל אינה תקינה.')
    customer = { ...customerData, name, contact, payer: customerData.payer.trim() || name, relationship: false,
      initials: name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), source: 'imported',
      evidence: '', evidenceDate: '', evidenceSource: '' }
    customers = [...customers, customer]
  }
  const customerId = customer.id
  let contract: Contract | undefined
  if ('existing' in contractData) {
    contract = contracts.find(row => row.id === contractData.existing && row.customerId === customerId)
    if (!contract) throw new Error('החוזה שנבחר אינו משויך ללקוח.')
  } else {
    if (!contractData.id || contracts.some(row => row.id === contractData.id)) throw new Error('לא ניתן להוסיף חוזה במזהה שנבחר.')
    contract = { id: contractData.id, customerId, billingName: customer.payer || customer.name,
      value: input.invoice.amount, expected: 0, expectedOn: '', renewal: '' }
    contracts = [...contracts, contract]
  }
  const invoice: Invoice = { id: input.invoice.id.trim(), amount: input.invoice.amount, issued: input.invoice.issued,
    due: input.invoice.due, contractId: contract.id, billingName: contract.billingName, source: 'imported', reviewed: 'open',
    credit: 0, reportedBalance: null, revisedDue: '', invalidReason: '' }
  if (state.invoices.some(row => normalized(row.id) === normalized(invoice.id))) throw new Error('מספר החשבונית כבר קיים.')
  validateInvoice(invoice, { ...state, customers, contracts })
  return { ...state, customers, contracts, invoices: [...state.invoices, invoice] }
}
