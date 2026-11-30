import type { ActionType, CaseEvent, CaseRecord, Customer, EventType, Invoice, Owner, Recommendation, Risk, State, Status } from './types'

const DAY = 86400000
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
export const shift = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)
export function threeMonthsAfter(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + 3, 0)).getUTCDate()
  return new Date(Date.UTC(year, month + 2, Math.min(day, last))).toISOString().slice(0, 10)
}
export const cents = (value: number) => Math.round(value * 100)
export const dollars = (value: number) => cents(value) / 100
export const normalized = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

export function invoiceView(invoice: Invoice, state: State) {
  const receipts = state.receipts.filter(receipt => receipt.verified && receipt.contractId === invoice.contractId &&
    receipt.invoiceId === invoice.id && receipt.date <= state.today)
  const net = receipts.reduce((sum, receipt) => sum + cents(receipt.amount) - cents(receipt.refunded), 0)
  const balance = Math.max(0, cents(invoice.amount) - cents(invoice.credit) - net) / 100
  const due = invoice.revisedDue || invoice.due
  const age = daysBetween(due, state.today)
  const paidOn = balance === 0 && net > 0 ? receipts.filter(receipt => receipt.amount > receipt.refunded)
    .map(receipt => receipt.date).sort().at(-1) ?? '' : ''
  return { balance, due, age, overdue: balance > 0 ? Math.max(0, age) : 0, paidOn, net: net / 100 }
}

const visibleInvoices = (state: State) => state.invoices.filter(invoice => invoice.issued <= state.today)
const visibleEvents = (state: State, invoiceId: string) => state.events.filter(event => event.invoiceId === invoiceId && event.date <= state.today)
const actionLabels: Record<ActionType, string> = {
  reminder: 'תזכורת תשלום', personal: 'פנייה אישית לגבייה', verify: 'אימות ושיוך תקבול',
  approve_date: 'הכרעה בבקשת דחייה', service: 'טיפול בתקלה בשירות', billing: 'בדיקת חשבונית',
  entity: 'בירור אמינות הישות', missing: 'בדיקת חיוב ללא חשבונית', collect_info: 'השלמת פרטי פנייה',
}
const actionOwners: Record<ActionType, Owner> = {
  reminder: 'צוות גבייה', personal: 'מנהל הלקוח', verify: 'כספים', approve_date: 'כספים',
  service: 'הצלחת לקוח', billing: 'כספים', entity: 'תפעול', missing: 'כספים', collect_info: 'תפעול',
}

export function analyze(state: State) {
  const invoices = visibleInvoices(state).map(invoice => ({ invoice, ...invoiceView(invoice, state) }))
  const byContract = new Map(state.contracts.map(contract => [contract.id, contract]))
  const cards = state.customers.map(customer => {
    const contracts = state.contracts.filter(contract => contract.customerId === customer.id)
    const entries = invoices.filter(row => byContract.get(row.invoice.contractId)?.customerId === customer.id)
    const delayed = entries.filter(row => row.invoice.reviewed !== 'invalid' && row.paidOn && row.paidOn > row.due)
    const paid = entries.filter(row => row.paidOn && row.invoice.reviewed !== 'invalid')
    const open = entries.filter(row => row.balance > 0 && row.invoice.reviewed !== 'invalid')
    const late = open.filter(row => row.overdue > 0)
    const promised = open.flatMap(row => visibleEvents(state, row.invoice.id).filter(event =>
      event.type === 'promise' && !event.closed && event.targetDate && event.targetDate < state.today))
    const reasons = [
      ...delayed.map(row => `${row.invoice.id}: שולם באיחור של ${daysBetween(row.due, row.paidOn)} ימים`),
      ...late.map(row => `${row.invoice.id}: ${row.overdue} ימים בפיגור`),
      ...promised.map(event => `${event.id}: מועד הבטחת התשלום חלף`),
    ]
    const risk: Risk = delayed.length >= 2 || promised.length > 0 || late.some(row => row.overdue >= 15)
      ? 'גבוה' : delayed.length === 1 || late.length ? 'בינוני' : paid.length === 0 ? 'מידע חלקי' : 'נמוך'
    const contractValue = contracts.reduce((sum, contract) => sum + contract.value, 0)
    const balance = dollars(open.reduce((sum, row) => sum + row.balance, 0))
    return { customer, contracts, entries, open, late, risk, reasons, contractValue, balance }
  })

  const recommended: Recommendation[] = []
  for (const card of cards) {
    const { customer, contracts, open, risk } = card
    const add = (type: ActionType, key: string, reason: string, evidence: string[], priority: 1 | 2 | 3, invoiceId = '', message = '', eventId?: string, at = state.today) => {
      recommended.push({ id: customer.id + ':' + type + ':' + key, customerId: customer.id, invoiceId,
        type, priority, risk, reason, evidence, title: actionLabels[type], owner: actionOwners[type], message, eventId, at })
    }
    const entityConcern = customer.evidence && customer.evidenceSource && customer.evidenceDate && customer.evidenceDate <= state.today
    if (entityConcern) {
      add('entity', customer.evidenceDate + ':' + customer.evidenceSource + ':' + customer.evidence, 'נמצא פער מתועד בפרטי הישות. יש לאמת את ההתאמה לפני פנייה.',
        [customer.evidence, customer.evidenceSource + ' · ' + customer.evidenceDate], 1)
    }
    for (const contract of contracts) {
      const currentlyIssued = card.entries.some(row => row.invoice.contractId === contract.id &&
        row.invoice.issued === contract.expectedOn && row.invoice.reviewed !== 'invalid')
      if (contract.expected > 0 && contract.expectedOn && contract.expectedOn < state.today && !currentlyIssued) {
        add('missing', contract.id + ':' + contract.expectedOn, 'יש חיוב מאושר בלוח החיובים שמועדו חלף.',
          [contract.id, contract.expectedOn], 1)
      }
    }
    for (const row of open) {
      const { invoice, due, age, balance } = row
      const contract = byContract.get(invoice.contractId)!
      const events = visibleEvents(state, invoice.id)
      const active = events.filter(event => !event.closed)
      const currentBlockers = active.filter(event => ['billing', 'service', 'deferral', 'paid_claim'].includes(event.type))
      const dueKey = invoice.id + ':' + due
      const unmatched = state.receipts.filter(receipt => receipt.verified && !receipt.invoiceId &&
        receipt.contractId === contract.id && receipt.amount > receipt.refunded && receipt.date <= state.today)
      const wrongName = normalized(contract.billingName) !== normalized(invoice.billingName)
      const conflict = invoice.reportedBalance !== null && Math.abs(cents(invoice.reportedBalance) - cents(balance)) > 1
      const scheduled = invoice.issued === contract.expectedOn && contract.expectedOn && contract.expected > 0
      const wrongAmount = scheduled && cents(invoice.amount) !== cents(contract.expected)
      if (wrongName || conflict || wrongAmount) {
        const evidence = [invoice.id, contract.id]
        if (wrongName) evidence.push(`ישות בחוזה: ${contract.billingName} · בחשבונית: ${invoice.billingName || 'חסרה'}`)
        if (wrongAmount) evidence.push(`חיוב מתוכנן: $${contract.expected} · סכום חשבונית: $${invoice.amount}`)
        if (conflict) evidence.push(`יתרה מדווחת: $${invoice.reportedBalance} · יתרה מחושבת: $${balance}`)
        add('billing', dueKey + ':' + evidence.join('|'), 'קיים פער בין החשבונית לנתוני החיוב או היתרה.', evidence, 1, invoice.id)
      }
      if (unmatched.length) {
        add('verify', dueKey + ':' + unmatched.map(item => item.id).join('|'), 'נמצא תקבול מאומת שטרם שויך לחשבונית.',
          [invoice.id, ...unmatched.map(item => item.id)], 1, invoice.id, '', undefined,
          unmatched.map(item => item.date).sort()[0])
      }
      for (const event of currentBlockers) {
        const type = event.type === 'deferral' ? 'approve_date' : event.type === 'paid_claim' ? 'verify' : event.type as 'billing' | 'service'
        const message = type === 'service' ? 'תודה שפניתם. הנושא הועבר לבדיקה, ונציג מטעמנו יחזור אליכם בהקדם.' : ''
        add(type, event.id, event.text, [invoice.id, event.id], 1, invoice.id, message, event.id, event.date)
      }
      if (entityConcern || wrongName || conflict || wrongAmount || unmatched.length || currentBlockers.length) continue
      if (active.some(event => event.type === 'promise' && event.targetDate >= state.today)) continue
      if (age < 0 && (risk !== 'גבוה' || age < -7)) continue
      if (!customer.contact.trim() || !customer.payer.trim()) {
        add('collect_info', dueKey, 'חסרים פרטי המשלם או כתובת לפנייה.', [invoice.id], 1, invoice.id)
        continue
      }
      const personal = customer.relationship && (customer.tier === 'Tier 1' || card.contractValue >= 100000 || risk === 'גבוה')
      const detail = age < 0 ? 'דפוס האיחורים מצדיק מעקב לפני מועד הפירעון.' :
        age === 0 ? 'מועד הפירעון חל היום ויש יתרה פתוחה.' : `החשבונית בפיגור של ${age} ימים ויש יתרה פתוחה.`
      const priority = age >= 0 && (risk === 'גבוה' || customer.tier === 'Tier 1' || card.contractValue >= 100000) ? 1 : age >= 0 ? 2 : 3
      const cycle = Math.floor(Math.max(0, age) / 7)
      const nextAt = shift(due, cycle * 7)
      const message = `שלום ${customer.payer}, נרצה לעדכן שלחשבונית ${invoice.id} יתרה של $${balance.toLocaleString('en-US')}. מועד הפירעון: ${due}. נשמח לעדכון ונסייע אם חסרים מסמכים. תודה, צוות הגבייה.`
      if (!events.some(event => event.type === 'message' && daysBetween(event.date, state.today) < 2)) {
        add(personal ? 'personal' : 'reminder', dueKey + ':' + cycle, detail,
          [invoice.id, ...card.reasons], priority, invoice.id, message, undefined, nextAt)
      }
    }
  }
  const amountByCustomer = new Map(cards.map(card => [card.customer.id, card.balance]))
  recommended.sort((a, b) => a.priority - b.priority || a.at.localeCompare(b.at) ||
    (amountByCustomer.get(b.customerId) ?? 0) - (amountByCustomer.get(a.customerId) ?? 0) || a.id.localeCompare(b.id))
  const proposals = recommended.map(recommendation => {
    const saved = state.decisions[recommendation.id]
    const reusable = saved && (['בוצעה', 'נדחתה'].includes(saved.decision.status) ||
      saved.recommendation.message === recommendation.message)
    return { recommendation, decision: (reusable ? saved.decision : undefined) ?? {
      status: 'המלצה חדשה', owner: recommendation.owner, message: recommendation.message, reason: '', date: '',
    } } as CaseRecord
  })
  const activeKeys = new Set(proposals.map(item => item.recommendation.id))
  const history = Object.values(state.decisions).filter(item => !activeKeys.has(item.recommendation.id)).map(item =>
    item.decision.status === 'אושרה' ? { ...item, decision: { ...item.decision, status: 'הוחלפה' as const } } : item)
  const late = invoices.filter(row => row.overdue > 0 && row.invoice.reviewed !== 'invalid')
  const renewalTo = threeMonthsAfter(state.today)
  const renewals = state.contracts.filter(contract => contract.renewal >= state.today && contract.renewal <= renewalTo)
  return {
    cards, invoices, cases: proposals, history, renewals, late,
    balance: dollars(cards.reduce((sum, card) => sum + card.balance, 0)),
    overdue: dollars(late.reduce((sum, row) => sum + row.balance, 0)),
    flagged: cards.filter(card => card.risk === 'גבוה' || card.risk === 'בינוני'),
    exceptions: proposals.filter(item => ['verify', 'approve_date', 'service', 'billing', 'entity', 'missing', 'collect_info'].includes(item.recommendation.type) &&
      ['המלצה חדשה', 'אושרה'].includes(item.decision.status)),
  }
}

export function detectReply(text: string): EventType {
  const value = normalized(text)
  if (/שם.*(שגוי|לא נכון)|כתובת.*(שגויה|לא נכונה)|wrong (billing|invoice|name)|incorrect invoice|missing (po|purchase order)|הזמנת רכש חסרה/.test(value)) return 'billing'
  if (/תקלה|לא עובד|בעיה במוצר|outage|service issue|bug|technical issue/.test(value)) return 'service'
  if (/לדחות|דחייה|דחיה|extension|postpone|delay payment/.test(value)) return 'deferral'
  if (/נשלם|אשלם|we will pay|i will pay|promise to pay/.test(value)) return 'promise'
  if (/לא שילמנו|לא שולם|לא שילמתי|not paid|haven.t paid/.test(value)) return 'note'
  if (/שילמנו|שילמתי|העברנו|payment sent|already paid|we paid|i paid/.test(value)) return 'paid_claim'
  return 'note'
}

export function addEvent(state: State, event: Omit<CaseEvent, 'id' | 'date'>): State {
  return { ...state, events: [...state.events, { ...event, id: crypto.randomUUID(), date: state.today }] }
}

export function recordDecision(state: State, record: CaseRecord, status: Status, owner: Owner, message: string, reason = '', execute = false): State {
  const { recommendation } = record
  const active = analyze(state).cases.find(item => item.recommendation.id === recommendation.id)
  if (!active) throw new Error('הנתונים השתנו והפעולה כבר אינה רלוונטית. יש לבחור פעולה עדכנית.')
  if (active.recommendation.message !== recommendation.message) throw new Error('נתוני הפנייה השתנו. יש לפתוח את ההמלצה העדכנית.')
  if (active.decision.status === 'בוצעה' || active.decision.status === 'נדחתה') throw new Error('הפעולה כבר נסגרה.')
  if (execute && !['reminder', 'personal', 'service'].includes(recommendation.type)) throw new Error('הפעולה מחייבת טיפול אנושי.')
  if (status === 'בוצעה' && ['reminder', 'personal'].includes(recommendation.type) && !execute) {
    throw new Error('כדי לסגור פנייה יש להריץ אותה בסביבת ההדגמה.')
  }
  if (status === 'בוצעה' && recommendation.type === 'approve_date') throw new Error('יש להכריע בבקשת הדחייה במסלול הייעודי.')
  if (status === 'בוצעה' && recommendation.type === 'verify' && recommendation.eventId) throw new Error('יש לרשום ולשייך תקבול מאומת.')
  if (execute && !message.trim()) throw new Error('יש להזין תוכן להודעה.')
  if (execute && active.decision.status !== 'אושרה' && recommendation.type !== 'reminder') throw new Error('הפעולה דורשת אישור.')
  let next = { ...state, decisions: { ...state.decisions, [recommendation.id]: {
    recommendation, decision: { status, owner, message, reason, date: state.today },
  } } }
  if (execute) {
    next = addEvent(next, { customerId: recommendation.customerId, invoiceId: recommendation.invoiceId,
      type: recommendation.type === 'service' ? 'note' : 'message', text: message, simulated: true, targetDate: '', closed: true })
  }
  if (!execute && status === 'בוצעה' && recommendation.eventId && ['service', 'billing'].includes(recommendation.type)) {
    next = addEvent({ ...next, events: next.events.map(item => item.id === recommendation.eventId ? { ...item, closed: true } : item) },
      { customerId: recommendation.customerId, invoiceId: recommendation.invoiceId, type: 'closed', simulated: false,
        targetDate: '', closed: true, text: 'החסם טופל: ' + recommendation.reason })
  }
  return next
}

export function resolveDeferral(state: State, record: CaseRecord, accepted: boolean, reason: string): State {
  const { recommendation } = record
  const event = state.events.find(item => item.id === recommendation.eventId)
  const invoice = state.invoices.find(item => item.id === recommendation.invoiceId)
  if (recommendation.type !== 'approve_date' || !event || event.closed || !invoice || invoiceView(invoice, state).balance <= 0) {
    throw new Error('בקשת הדחייה אינה פתוחה.')
  }
  const previous = invoiceView(invoice, state).due
  if (accepted && (!event.targetDate || event.targetDate <= previous || event.targetDate < state.today)) {
    throw new Error('מועד הדחייה צריך להיות עתידי ומאוחר ממועד הפירעון הנוכחי.')
  }
  const next = recordDecision(state, record, accepted ? 'אושרה' : 'נדחתה', record.decision.owner, '', reason)
  const decision = next.decisions[recommendation.id].decision
  if (accepted) decision.status = 'בוצעה'
  return addEvent({ ...next,
    invoices: next.invoices.map(item => item.id === invoice.id && accepted ? { ...item, revisedDue: event.targetDate } : item),
    events: next.events.map(item => item.id === event.id ? { ...item, closed: true } : item),
  }, {
    customerId: recommendation.customerId, invoiceId: invoice.id, type: 'closed', simulated: false, closed: true,
    targetDate: accepted ? event.targetDate : '', text: accepted ? `דחייה אושרה · ${previous} ← ${event.targetDate}` : 'דחיית תשלום נדחתה' + (reason ? ': ' + reason : ''),
  })
}

export function advance(state: State, date: string): State {
  if (!validDate(date) || date < state.today) throw new Error('יש לבחור תאריך תקין שאינו מוקדם מהתאריך הנוכחי.')
  let next = { ...state, today: date }
  if (!next.auto) return next
  for (const record of analyze(next).cases) {
    if (record.recommendation.type !== 'reminder' || record.recommendation.at > date ||
      !['המלצה חדשה', 'אושרה'].includes(record.decision.status)) continue
    next = recordDecision(next, record, 'בוצעה', record.decision.owner, record.decision.message, 'הרצה אוטומטית בסימולציה', true)
  }
  return next
}

export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(Date.parse(value)).toISOString().slice(0, 10) === value
}

export function saveReceipt(state: State, item: State['receipts'][number]): State {
  const invoice = item.invoiceId ? state.invoices.find(row => row.id === item.invoiceId) : undefined
  if (!state.contracts.some(contract => contract.id === item.contractId) ||
    (item.invoiceId && (!invoice || invoice.contractId !== item.contractId))) throw new Error('התקבול והחשבונית חייבים להשתייך לאותו חוזה.')
  if (!validDate(item.date) || item.date > state.today || (invoice && item.date < invoice.issued)) throw new Error('תאריך התקבול צריך להיות בטווח תקין ביחס לחשבונית ולשעון ההדגמה.')
  if (!Number.isFinite(item.amount) || !Number.isFinite(item.refunded) || item.amount <= 0 || item.refunded < 0 || item.refunded > item.amount) throw new Error('סכום התקבול או ההחזר אינו תקין.')
  if (invoice && item.verified && invoiceView(invoice, { ...state, receipts: state.receipts.filter(row => row.id !== item.id) }).balance < dollars(item.amount - item.refunded)) {
    throw new Error('הסכום לשיוך גבוה מהיתרה. אפשר לתעד אותו כתקבול לא משויך.')
  }
  const exists = state.receipts.some(row => row.id === item.id)
  let next = { ...state, receipts: exists ? state.receipts.map(row => row.id === item.id ? item : row) : [...state.receipts, item] }
  if (!invoice || !item.verified) return next
  const customerId = state.contracts.find(contract => contract.id === item.contractId)!.customerId
  const remaining = invoiceView(invoice, next).balance
  const completed = analyze(state).cases.filter(record => {
    const action = record.recommendation
    return action.type === 'verify' && action.invoiceId === invoice.id &&
      !['נדחתה', 'בוצעה'].includes(record.decision.status) &&
      (action.eventId ? remaining === 0 : action.evidence.includes(item.id))
  })
  if (completed.length) {
    const decisions = { ...next.decisions }
    for (const record of completed) {
      decisions[record.recommendation.id] = { recommendation: record.recommendation, decision: {
        ...record.decision, status: 'בוצעה', date: state.today, reason: 'תקבול מאומת שויך לחשבונית',
      } }
    }
    next = { ...next, decisions }
  }
  const events = next.events.map(event => event.invoiceId === invoice.id && event.type === 'paid_claim' && remaining === 0 ? { ...event, closed: true } : event)
  return addEvent({ ...next, events }, { customerId, invoiceId: invoice.id,
    type: 'receipt', text: `תקבול מאומת שויך · ${item.id} · יתרה $${remaining.toLocaleString('en-US')}`,
    targetDate: '', closed: true, simulated: false })
}
