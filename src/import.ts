import { validDate } from './engine'
import type { Invoice, State } from './types'

export const csvTemplate = 'invoice_id,contract_id,issued,due,amount,billing_name,credit,reported_balance\nINV-NEW,CT-7,2026-11-01,2026-12-01,8500,Nimbus Digital,0,8500\n'

function parse(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let endedQuote = false
  const finishCell = () => { row.push(value.trim()); value = ''; endedQuote = false }
  const finishRow = () => { if (row.some(Boolean)) rows.push(row); row = [] }
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < input.length; i++) {
    const character = input[i]
    if (quoted) {
      if (character === '"' && input[i + 1] === '"') { value += '"'; i++; continue }
      if (character === '"') { quoted = false; endedQuote = true; continue }
      value += character
      continue
    }
    if (character === '"') {
      if (value.trim() || endedQuote) throw new Error('מרכאות לא תקינות בקובץ CSV.')
      quoted = true
    } else if (character === ',') finishCell()
    else if (character === '\n') { finishCell(); finishRow() }
    else if (endedQuote && character.trim()) throw new Error('תו לא תקין אחרי מרכאות בקובץ CSV.')
    else value += character
  }
  if (quoted) throw new Error('חסרות מרכאות סוגרות בקובץ CSV.')
  finishCell()
  finishRow()
  return rows
}

export function validateInvoice(item: Invoice, state: State) {
  if (!item.id || !state.contracts.some(contract => contract.id === item.contractId)) throw new Error('נדרשים מזהה חשבונית וחוזה קיים.')
  if (!validDate(item.issued) || !validDate(item.due) || item.due < item.issued) throw new Error('תאריכי ההפקה והפירעון אינם תקינים.')
  if (!Number.isFinite(item.amount) || item.amount <= 0 || !Number.isFinite(item.credit) || item.credit < 0 || item.credit > item.amount ||
    (item.reportedBalance !== null && (!Number.isFinite(item.reportedBalance) || item.reportedBalance < 0))) {
    throw new Error('סכום חשבונית, זיכוי או יתרה אינו תקין.')
  }
  if (item.reviewed === 'invalid' && !item.invalidReason.trim()) throw new Error('יש לתעד מדוע החיוב נמצא לא תקין.')
}

export function reviewCsv(text: string, state: State) {
  const [header, ...rows] = parse(text)
  const required = ['invoice_id', 'contract_id', 'issued', 'due', 'amount', 'billing_name']
  if (!header || new Set(header).size !== header.length || !required.every(key => header.includes(key))) {
    throw new Error('כותרות הקובץ אינן תואמות לתבנית הייבוא.')
  }
  if (!rows.length) throw new Error('הקובץ אינו מכיל חשבוניות.')
  const known = new Set(state.invoices.map(invoice => invoice.id.toLowerCase()))
  const errors: string[] = []
  const invoices: Invoice[] = []
  rows.forEach((row, index) => {
    const get = (key: string) => row[header.indexOf(key)] ?? ''
    try {
      if (row.length !== header.length) throw new Error('מספר העמודות שונה מהכותרת.')
      const money = (key: string, fallback: number | null) => {
        const value = get(key)
        if (!value) return fallback
        if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('הסכומים צריכים להופיע כמספרים עם עד שתי ספרות אחרי הנקודה.')
        return Number(value)
      }
      const item: Invoice = {
        id: get('invoice_id'), contractId: get('contract_id'), issued: get('issued'), due: get('due'),
        amount: money('amount', 0)!, billingName: get('billing_name'), credit: money('credit', 0)!,
        reportedBalance: money('reported_balance', null), revisedDue: '', source: 'imported', reviewed: 'open', invalidReason: '',
      }
      if (!item.billingName) throw new Error('חסר שם לחיוב.')
      if (known.has(item.id.toLowerCase())) throw new Error('מזהה חשבונית כפול.')
      validateInvoice(item, state)
      known.add(item.id.toLowerCase())
      invoices.push(item)
    } catch (error) {
      errors.push(`רשומה ${index + 1}: ${(error as Error).message}`)
    }
  })
  return { invoices, errors }
}
