import { addBankEntry, confirmBank, receiveMail, runAutomation, simulateBounce } from './automation'
import { seed } from './data'
import { invoiceView, shift } from './engine'
import { enterInvoice } from './intake'
import type { Customer, State } from './types'

export const checks = [
  { invoice: 'INV-2401', name: 'פנייה ללא מענה', evidence: 'בדקו את המייל הראשון ואת הכיתוב «לא התקבלה תשובה».' },
  { invoice: 'INV-2406', name: 'ממתין לאסמכתה', evidence: 'הלקוח כתב ששילם, והמערכת ביקשה קובץ ומספר העברה.' },
  { invoice: 'INV-2412', name: 'אסמכתה נקלטה, טרם הגיעה תנועה', evidence: 'בתיק נשמר קובץ, והצעד הבא הוא להמתין לתנועת בנק תואמת.' },
  { invoice: 'INV-2403', name: 'ממתין לאימות בנק · תשלום חלקי', evidence: 'פתחו את התנועה והשוו לאסמכתה. אחרי האימות נשארת יתרה לגבייה.' },
  { invoice: 'INV-2409', name: 'גבייה הושלמה', evidence: 'ציר הזמן כולל אימות בנק, שיוך, קבלה להורדה ושליחה ללקוח.' },
  { invoice: 'INV-2402', name: 'פער בחשבונית', evidence: 'המערכת מציגה מה בדקה ומה נדרש מכספים.' },
  { invoice: 'INV-2404', name: 'תקלה בשירות שעליה דיווח הלקוח', evidence: 'יש תשובת לקוח, מייל עדכון ומשימה ממוקדת להצלחת לקוח.' },
  { invoice: 'INV-2408', name: 'בקשת דחייה', evidence: 'אפשר לאשר או לדחות ולראות את תשובת המערכת ללקוח.' },
  { invoice: 'INV-2405', name: 'בירור זהות המשלם', evidence: 'בדקו את הראיה ואת הבקשה שנשלחה לגורם האחראי.' },
  { invoice: 'INV-2407', name: 'הבטחת תשלום ותחזית', evidence: 'מועד ההבטחה מופיע בתיק ובתכנון התזרים.' },
  { invoice: 'INV-2411', name: 'בקשת הבהרה', evidence: 'המערכת זיהתה תשובה לא חד־משמעית ושלחה שאלה במקום דרישת תשלום.' },
  { invoice: 'QA-2413', name: 'מייל חזר ונשלח לכתובת חלופית', evidence: 'שני ניסיונות המסירה נשמרו בהתכתבות.' },
  { invoice: 'QA-2414', name: 'מסירת קבלה מחכה לניסיון נוסף', evidence: 'התשלום כבר אומת. קידום התאריך ביום יפעיל ניסיון מסירה נוסף.' },
]

export function sampleWorkspace(): State {
  function metadata(state: State, id: string) {
    const invoice = state.invoices.find(row => row.id === id)!
    const contract = state.contracts.find(row => row.id === invoice.contractId)!
    return { invoice, customer: state.customers.find(row => row.id === contract.customerId)! }
  }
  function reply(state: State, invoice: string, body: string, reference?: string, amount?: number) {
    const { customer } = metadata(state, invoice)
    const file = reference ? new Blob(
      ['אישור העברה בנקאית\nמשלם: ' + customer.payer + '\nמספר העברה: ' + reference + '\nתאריך: ' + state.today + '\nסכום: ' + amount + ' USD'],
      { type: 'text/plain;charset=utf-8' },
    ) : undefined
    return runAutomation(receiveMail(state, invoice, { id: 'example-in:' + invoice, body, address: customer.contact,
      subject: 'Re: ' + invoice, attachment: file ? { name: reference + '.txt', blob: file } : undefined }))
  }
  function recordPayment(state: State, invoiceId: string, failNext: boolean) {
    const { invoice, customer } = metadata(state, invoiceId)
    const amount = invoiceView(invoice, state).balance
    const reference = 'WIRE-' + invoiceId
    const withProof = reply(state, invoiceId, 'מצורפת אסמכתה: ' + reference, reference, amount)
    return runAutomation(confirmBank(addBankEntry(withProof, { id: reference, reference, date: state.today,
      payer: customer.payer, amount, currency: 'USD', allocations: [{ invoiceId, amount }], failNext }), reference, true))
  }

  let state = seed('checks')
  for (const [suffix, name, amount] of [['2413', 'Marlow Logic', 8700], ['2414', 'Grove Technology', 16500]] as const) {
    const customer: Pick<Customer, 'id' | 'name' | 'payer' | 'contact' | 'tier' | 'region'> = {
      id: 'QA-C' + suffix, name, payer: name, contact: 'billing@qa' + suffix + '.example', tier: 'Tier 2', region: 'אמריקה',
    }
    state = enterInvoice(state, { customer, contract: { id: 'QA-CT' + suffix },
      invoice: { id: 'QA-' + suffix, issued: shift(state.today, -15), due: shift(state.today, -2), amount } })
  }
  state.customers.find(customer => customer.id === 'QA-C2413')!.alternateContact = 'ap@marlow.example'
  state = runAutomation(state)
  state = reply(state, 'INV-2412', 'מצורפת אסמכתה: WIRE-BLUE-30', 'WIRE-BLUE-30', 13500)
  state = reply(state, 'INV-2403', 'מצורפת אסמכתה: RC-201', 'RC-201', 6500)
  state = reply(state, 'INV-2407', 'נשלם בתאריך ' + shift(state.today, 10) + '.')
  state = reply(state, 'INV-2411', 'We are still reviewing the documents internally.')
  state = runAutomation(simulateBounce(state, 'QA-2413'))
  state = recordPayment(state, 'INV-2409', false)
  state = recordPayment(state, 'QA-2414', true)
  const nextYear = Number(state.today.slice(0, 4)) + 1
  for (const [customer, month, amount] of [[1, '01', 48500], [7, '04', 9200], [11, '07', 34000], [8, '10', 16000]] as const) {
    state = enterInvoice(state, {
      customer: { existing: 'C' + customer }, contract: { existing: 'CT-' + customer },
      invoice: { id: 'PLAN-' + nextYear + '-' + month, issued: nextYear + '-' + month + '-04',
        due: nextYear + '-' + month + '-25', amount },
    })
  }
  state.cashPlan = { opening: 5000, uses: [
    { id: 'example-use', label: 'תשלום לספק', date: shift(state.today, 6), amount: 7200 },
    { id: 'example-use-q1', label: 'חידוש הסכם שירות', date: nextYear + '-02-10', amount: 24000 },
    { id: 'example-use-q3', label: 'היערכות לרבעון שלישי', date: nextYear + '-07-06', amount: 34000 },
  ] }
  return state
}

export const extendedChecks = [
  { invoice: 'QA-2511', name: 'בקשת פריסת תשלומים', evidence: 'המשימה מחכה לאישור כספים. לאחר אישור אפשר לראות את המועדים בתחזית.' },
  { invoice: 'QA-2512', name: 'סירוב לשלם', evidence: 'התזכורות נעצרות ומנהל הלקוח מקבל משימה עם תשובת הלקוח.' },
  { invoice: 'QA-2513', name: 'שתי בקשות באותה תשובה', evidence: 'בדקו את המחלוקת ואת דיווח התשלום בתיק. שניהם נשמרים כראיות נפרדות.' },
  { invoice: 'QA-2514', name: 'הבטחת תשלום חלקית', evidence: 'פתחו את תכנון התזרים כדי לראות את החלק הצפוי ואת היתרה ללא תאריך.' },
]
export function addExtendedChecks(prior: State): State {
  let state = prior
  const rows = [
    ['QA-2511', 'Juniper Training', 4000, 'We have cash flow difficulties and request a payment plan.'],
    ['QA-2512', 'Glade Workspace', 3200, 'We refuse to pay.'],
    ['QA-2513', 'Cobalt Example', 6100, 'We already paid. Reference: WIRE-2513. There is a service issue.'],
    ['QA-2514', 'Slope Training', 8700, 'We will pay USD 2100 on ' + shift(prior.today, 7) + '.'],
  ] as const
  for (const [id, name, amount, body] of rows) {
    if (state.invoices.some(invoice => invoice.id === id)) continue
    const address = 'finance@' + id.toLowerCase() + '.example'
    state = enterInvoice(state, {
      customer: { id: 'demo-' + id, name, payer: name, contact: address, tier: 'Tier 2', region: 'אמריקה' },
      contract: { id: 'contract-' + id },
      invoice: { id, issued: shift(state.today, -15), due: shift(state.today, -2), amount },
    })
    state = receiveMail(state, id, { id: 'demo-mail-' + id, address, body, subject: 'Re: ' + id })
  }
  return state
}
