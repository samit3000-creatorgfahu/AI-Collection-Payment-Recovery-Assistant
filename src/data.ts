import type { CaseEvent, Contract, Customer, Invoice, Receipt, State } from './types'

export const scenarios = [
  { id: 'loop', title: 'מפנייה ועד קבלה', detail: 'השיבו למייל עם אסמכתה, הוסיפו תנועה ואמתו בבנק.', focus: 'C1' },
  { id: 'bounce', title: 'מייל חוזר וכתובת חלופית', detail: 'דמו כשל מסירה בתיק ובדקו את השליחה לכתובת שאושרה מראש.', focus: 'C1' },
  { id: 'overview', title: 'סקירת תיק הגבייה', detail: 'תיק מעורב של לקוחות, חובות, חריגות וחידושים.' },
  { id: 'before', title: 'התרעה לפני הפירעון', detail: 'איחורים קודמים מצדיקים מעקב עוד לפני מועד התשלום.', focus: 'C1' },
  { id: 'repeat', title: 'איחור חוזר ולקוח אסטרטגי', detail: 'פנייה אישית דרך מנהל הלקוח ומעקב של הגבייה.', focus: 'C1' },
  { id: 'partial', title: 'תקבול חלקי או לא משויך', detail: 'אימות, שיוך וחישוב מחדש של יתרת החשבונית.', focus: 'C3' },
  { id: 'billing', title: 'פער בחשבונית', detail: 'פרטי חיוב שגויים עוצרים פנייה ומנתבים לכספים.', focus: 'C2' },
  { id: 'deferral', title: 'בקשת דחיית תשלום', detail: 'מועד הפירעון משתנה לאחר החלטה של אדם.', focus: 'C8' },
  { id: 'service', title: 'מחלוקת עקב תקלה', detail: 'פתיחת טיפול ותיעוד עדכון ללקוח, עם עצירת תזכורת לחשבונית.', focus: 'C4' },
  { id: 'entity', title: 'בירור אמינות ישות', detail: 'השוואת פרטי ישות ופתיחת בירור עם מקור מתועד.', focus: 'C5' },
  { id: 'paid', title: 'הלקוח מדווח ששילם', detail: 'פתיחת משימת אימות לכספים עד לשיוך תקבול מאומת.', focus: 'C6' },
  { id: 'automation', title: 'תזכורת אוטומטית', detail: 'הזיזו את שעון ההדגמה ובדקו את הפנייה ביומן.', focus: 'C9' },
] as const

const customerRows: [string, string, Customer['tier'], Customer['region'], boolean][] = [
  ['Northstar Systems', 'NS', 'Tier 1', 'אמריקה', true],
  ['Orion Networks', 'ON', 'Tier 2', 'אירופה והמזה״ת', false],
  ['Atlas Cloud', 'AC', 'Tier 1', 'אמריקה', false],
  ['Meridian Tech', 'MT', 'Tier 2', 'אסיה־פסיפיק', false],
  ['Helix Partners', 'HP', 'Tier 3', 'אירופה והמזה״ת', false],
  ['Vertex Solutions', 'VS', 'Tier 2', 'אמריקה', false],
  ['Nimbus Digital', 'ND', 'Tier 3', 'אסיה־פסיפיק', false],
  ['Solstice Labs', 'SL', 'Tier 2', 'אירופה והמזה״ת', false],
  ['Cedar Security', 'CS', 'Tier 3', 'אמריקה', false],
  ['Aster Dynamics', 'AD', 'Tier 3', 'אמריקה', false],
  ['Prism Analytics', 'PA', 'Tier 2', 'אירופה והמזה״ת', false],
  ['Bluepeak Computing', 'BC', 'Tier 3', 'אסיה־פסיפיק', false],
]
const amounts = [48500, 32750, 60000, 24800, 18500, 12300, 8500, 16000, 10200, 45000, 34000, 13500]
const terms = ['2027-01-11', '2027-02-18', '2027-06-15', '2027-01-30', '2027-09-03', '2027-07-01', '2027-08-14', '2027-03-20', '2027-11-29', '2027-03-20', '2027-02-26', '2027-12-31']
const dueDates = ['2026-11-20', '2026-11-16', '2026-11-08', '2026-11-14', '2026-12-02', '2026-11-24', '2026-12-14', '2026-11-22', '2026-11-26', '2026-12-23', '2026-12-16', '2026-12-02']
const contractValues = [194000, 98250, 240000, 74400, 18500, 49200, 17000, 64000, 20400, 45000, 68000, 13500]

export function seed(scenario = 'overview'): State {
  const customers: Customer[] = customerRows.map(([name, initials, tier, region, relationship], i) => ({
    id: 'C' + (i + 1), name, initials, tier, region, relationship,
    payer: i === 2 ? 'Atlas Procurement LLC' : name,
    contact: 'finance@' + initials.toLowerCase() + '.example',
    source: 'demo',
    alternateContact: i === 0 ? 'ap@ns.example' : '',
    evidence: i === 4 ? 'מספר הישות שסופק בטופס התשלום שונה מזה שמופיע במסמך החברה.' : '',
    evidenceSource: i === 4 ? 'העתק מרשם חברות (מדומה)' : '',
    evidenceDate: i === 4 ? '2026-11-25' : '',
  }))
  const contracts: Contract[] = customers.map((customer, i) => ({
    id: 'CT-' + (i + 1), customerId: customer.id, value: contractValues[i], renewal: terms[i],
    billingName: customer.payer, expected: amounts[i], expectedOn: '2026-10-24',
  }))
  const invoices: Invoice[] = contracts.map((contract, i) => ({
    id: 'INV-' + (2401 + i), contractId: contract.id, issued: '2026-10-24',
    due: dueDates[i], amount: amounts[i] + (i === 9 ? 4000 : 0), billingName: i === 1 ? 'Orion Network' : contract.billingName,
    credit: 0, reportedBalance: null, source: 'demo', revisedDue: '', reviewed: 'open', invalidReason: '',
  }))
  const receipts: Receipt[] = [
    { id: 'RC-200', contractId: 'CT-3', invoiceId: 'INV-2403', date: '2026-11-10', amount: 20000, verified: true, refunded: 0 },
    { id: 'RC-201', contractId: 'CT-3', invoiceId: '', date: '2026-11-25', amount: 6500, verified: true, refunded: 0 },
  ]
  const historical = [
    [0, '08', '06', '12'], [0, '09', '11', '19'], [0, '10', '03', '13'],
    [1, '08', '11', '19'], [1, '10', '05', '11'], [2, '08', '08', '22'],
    [3, '09', '13', '17'], [5, '10', '10', '09'], [6, '08', '04', '02'],
    [6, '09', '05', '05'], [7, '10', '03', '03'], [8, '09', '15', '15'],
    [9, '06', '15', '12'], [10, '07', '15', '15'], [11, '06', '16', '11'],
  ] as const
  historical.forEach(([i, month, dueDay, paymentDay], index) => {
    const id = 'INV-' + (2301 + index)
    const contract = contracts[i]
    invoices.push({
      ...invoices[i], id, issued: '2026-' + String(Number(month) - 1).padStart(2, '0') + '-12',
      due: '2026-' + month + '-' + dueDay, amount: Math.round(amounts[i] / 2),
      billingName: contract.billingName, reviewed: 'valid',
    })
    receipts.push({
      id: 'RC-' + (100 + index), contractId: contract.id, invoiceId: id,
      date: '2026-' + month + '-' + paymentDay, amount: Math.round(amounts[i] / 2),
      verified: true, refunded: 0,
    })
  })
  const sampleEvents: CaseEvent[] = [
    { id: 'E-1', customerId: 'C4', invoiceId: 'INV-2404', date: '2026-11-23', type: 'service', text: 'לא נוכל להשלים את התשלום עד שתטופל תקלת ההתחברות.', targetDate: '', closed: false, simulated: true },
    { id: 'E-2', customerId: 'C6', invoiceId: 'INV-2406', date: '2026-11-25', type: 'paid_claim', text: 'שילמנו את החשבונית. אנא אשרו שהכסף התקבל.', targetDate: '', closed: false, simulated: true },
    { id: 'E-3', customerId: 'C8', invoiceId: 'INV-2408', date: '2026-11-24', type: 'deferral', text: 'האם ניתן לדחות את התשלום ל־7 בדצמבר?', targetDate: '2026-12-07', closed: false, simulated: true },
    { id: 'E-4', customerId: 'C1', invoiceId: 'INV-2401', date: '2026-11-21', type: 'note', text: 'מנהל הלקוח בקשר פעיל וזמין לפנייה אישית.', targetDate: '', closed: true, simulated: false },
    { id: 'E-5', customerId: 'C4', invoiceId: 'INV-2404', date: '2026-11-23', type: 'note', text: 'עדכון ללקוח: הנושא הועבר לבדיקה, ונחזור אליכם בהקדם.', targetDate: '', closed: true, simulated: true },
  ]
  const state: State = {
    version: 1, today: scenario === 'before' ? '2026-11-19' : '2026-11-27', scenario, auto: true,
    customers, contracts, invoices, receipts, events: sampleEvents, decisions: {},
  }
  if (scenario === 'before') {
    state.events = state.events.filter(event => event.date <= state.today)
  }
  if (scenario === 'automation') state.today = '2026-11-26'
  return state
}
