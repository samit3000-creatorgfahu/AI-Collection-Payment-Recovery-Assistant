import { cloneLedger } from './cloneLedger'
import { chooseOutreach, strategyLabels } from './feedback'
import { draftProofRequest, draftRoutineEmail } from './emailDraft'
import { collectionPolicy, requireRole, roleLabels, type Role } from './collectionPolicy'
import { containsModelInstruction, messageText, validateModelResult, type ModelAttempt } from './agentModel'
import { approvedPlan, remainingPlan } from './paymentPlans'
import { analyze, cents, invoiceView, normalized, shift, validDate } from './engine'
import type { Allocation, Attachment, BankEntry, CollectionCase, Intent, IntentKind, IssueKind, Step, Task, Workflow } from './automationTypes'
import type { Contract, Customer, Invoice, Owner, State } from './types'

type ActiveState = State & { workflow: Workflow }
export const followupDays = 7
export const followupLimit = 2
export const demoPayment = { beneficiary: 'Vicarius', account: 'AR-840273', currency: 'USD' } as const
const usd = (amount: number) => '$' + amount.toLocaleString('en-US')
const emptyWorkflow = (): Workflow => ({ cases: {}, documents: {}, bank: [], finance: {}, support: {}, processedLegacy: false })

const issueTitles: Record<IssueKind, string> = {
  billing: 'אי־התאמה בחיוב', missing: 'חיוב מתוכנן ללא חשבונית', entity: 'בירור זהות הישות המשלמת',
  contact: 'חסרים פרטי מסירה', service: 'תקלה בשירות שעליה דיווח הלקוח', deferral: 'בקשת דחייה רשמית',
  payment: 'דיווח תשלום בבירור', personal: 'חשבון עם מדיניות פנייה אישית',
  plan: 'בקשה לפריסת תשלומים', refusal: 'הלקוח הודיע שאינו מוכן לשלם',
  clarify: 'תשובת לקוח לא ברורה', silence: 'הלקוח לא השיב', bankMatch: 'שיוך תקבול לא חד־משמעי', delivery: 'השלמת מסירה נדרשת',
}

function copy(state: State): ActiveState {
  const draft = cloneLedger(state) as ActiveState
  draft.workflow ??= emptyWorkflow()
  return draft
}

function log(item: CollectionCase, date: string, id: string, title: string, detail: string, actor: Step['actor'] = 'מערכת', issueId?: string, authorizedBy?: string) {
  if (item.steps.some(step => step.id === id)) return
  item.steps.push({ id, date, actor, title, detail, issueId, ...(authorizedBy ? { authorizedBy } : {}) })
}

function issue(item: CollectionCase, date: string, kind: IssueKind, tried: string) {
  const existing = item.issues.find(record => record.kind === kind && !record.resolved)
  if (existing) {
    existing.tried = tried
    return existing.id
  }
  const id = kind + ':' + (item.issues.length + 1)
  item.issues.push({ id, kind, title: issueTitles[kind], date, tried })
  log(item, date, 'issue:' + id, issueTitles[kind], tried, 'מערכת', id)
  return id
}
function closeIssue(item: CollectionCase, date: string, kind: IssueKind, result: string) {
  for (const record of item.issues.filter(issue => issue.kind === kind && !issue.resolved)) {
    record.resolved = result
    log(item, date, 'resolved:' + record.id, 'הטיפול בבעיה הושלם', result, 'מערכת', record.id)
    if (item.task?.issueId === record.id) item.task = undefined
    if (item.taskRoute?.issueId === record.id) item.taskRoute = undefined
  }
}

function setStatus(item: CollectionCase, status: CollectionCase['status'], next: string, nextAt = '') {
  item.status = status
  item.next = next
  item.nextAt = nextAt
  if (status !== 'human' && status !== 'bank') item.task = undefined
}
function setTask(item: CollectionCase, state: ActiveState, kind: IssueKind, owner: Owner, tried: string,
  reason: string, request: string, extras: Pick<Task, 'date' | 'transfers'> = {}) {
  const id = issue(item, state.today, kind, tried)
  setStatus(item, kind === 'payment' && extras.transfers?.length ? 'bank' : 'human', request)
  const customer = owner === 'מנהל הלקוח' ? state.customers.find(record => record.id === item.customerId) : undefined
  const assignee = customer?.ownerInactive ? customer.backupOwner?.trim() :
    customer?.accountOwner?.trim() || state.simulation?.fixture.employees.find(person => person.owner === owner)?.name
  if (customer?.ownerInactive && assignee) {
    log(item, state.today, 'routing:' + id + ':' + assignee, 'המשימה הופנתה למחליף המאושר', assignee, 'מערכת', id)
  }
  item.task = { id: item.id + ':' + id, issueId: id, kind, owner: customer?.ownerInactive && !assignee ? 'תפעול' : owner,
    assignee, reason, request, ...extras }
  const route = item.taskRoute
  if (route?.issueId === id) Object.assign(item.task, { owner: route.owner, assignee: route.assignee })
  if (customer?.ownerInactive && !assignee) {
    item.task.reason += ' מנהל הלקוח אינו פעיל וחסר מחליף מאושר.'
    item.task.request = 'שיוך מנהל לקוח מאושר כדי להעביר אליו את הפעולה'
  }
}
function ensureCase(state: ActiveState, contract: Contract, invoice?: Invoice, id = invoice?.id || 'planned:' + contract.id + ':' + contract.expectedOn) {
  if (!state.workflow.cases[id]) {
    const item: CollectionCase = { id, invoiceId: invoice?.id ?? '', contractId: contract.id, customerId: contract.customerId,
      created: state.today, status: 'working', nextAt: '', next: 'בדיקת מוכנות לחיוב', mails: [], steps: [], issues: [],
      followups: 0, nextContact: '' }
    log(item, state.today, 'opened', 'תיק גבייה נפתח', invoice ? 'בדיקת החשבונית ' + invoice.id : 'בדיקת לוח החיובים של ' + contract.id)
    state.workflow.cases[id] = item
  }
  return state.workflow.cases[id]
}

const recognizedDate = /\b\d{4}-\d{2}-\d{2}\b/
const recognizedReference = /(?:\breference\b|\bref\b|אסמכתה|אסמכתא)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{2,})/i
const transferReference = (value?: string) => {
  const cleaned = value?.trim().toUpperCase() ?? ''
  return /^[A-Z0-9][A-Z0-9-]{2,}$/.test(cleaned) && !['FOR', 'HERE', 'NUMBER'].includes(cleaned) ? cleaned : ''
}

const paymentDenial = /(?:לא\s+(?:שילמנו|שילמתי|העברנו)|not paid|haven.t paid|did not pay|not yet paid)/i
const paymentClaim = /שילמנו|שילמתי|העברנו|already paid|payment sent|we paid|i paid|wire sent|מצורפת אסמכת[הא]|מצרף אסמכת[הא]|מצרפת אסמכת[הא]|attached (?:is )?(?:the )?(?:proof of payment|transfer confirmation)|(?:proof of payment|transfer confirmation) (?:is )?attached/i
const intentRules: [IntentKind, RegExp][] = [
  ['plan', /פריסת תשלומים|תשלומים חודשיים|לחלק.*לתשלומים|קשיי תזרים|installments?|payment plan|cash.flow difficult/i],
  ['refusal', /מסרבים לשלם|לא מוכנים לשלם|מסרב לשלם|refuse to pay|will not pay|won.t pay/i],
  ['service', /תקלה|לא עובד|בעיה במוצר|service issue|outage|cannot log in|not working/i],
  ['billing', /שם.*(?:שגוי|לא נכון)|כתובת.*(?:שגויה|לא נכונה)|סכום.*(?:שגוי|לא נכון)|wrong (?:billing|name|amount)|incorrect invoice|dispute|מחלוקת/i],
  ['deferral', /לדחות|דחייה|דחיה|postpone|payment extension|extend .*due date/i],
  ['promise', /נשלם|אשלם|will pay|promise to pay/i],
  ['receipt', /עותק.*קבלה|(?:שלחו|לשלוח).*קבלה|send.*receipt|copy.*receipt/i],
  ['invoice', /עותק.*חשבונית|(?:שלחו|לשלוח).*חשבונית|send.*invoice|copy.*invoice|resend.*invoice/i],
  ['purchase', /הזמנת רכש|purchase order|\bPO[- :#]/i],
  ['billingResolved', /החשבונית תקינה|invoice (?:is )?(?:correct|looks correct)/i],
]
const intentOrder: IntentKind[] = ['paid', 'service', 'billing', 'plan', 'refusal', 'deferral', 'promise',
  'invoice', 'purchase', 'receipt', 'billingResolved', 'unknown']
const policyBlockers: IntentKind[] = ['paid', 'service', 'billing', 'plan', 'refusal', 'deferral']
const amountFrom = (text: string) => {
  const match = /(?:USD\s*|\$)(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:USD|דולר)/i.exec(text)
  const raw = match?.[1] ?? match?.[2]
  return raw ? Number(raw.replaceAll(',', '')) : undefined
}
const contextFields = (snippet: string, messageId: string, english: boolean, kind: IntentKind): Intent => {
  const date = snippet.match(recognizedDate)?.[0] ?? ''
  return { kind, date: validDate(date) ? date : '',
    reference: transferReference(snippet.match(recognizedReference)?.[1]), english, messageId,
    amount: amountFrom(snippet), invoiceReference: snippet.match(/\b(?:SIM-INV|INV|PLAN|QA)-[A-Z0-9-]+\b/i)?.[0] }
}

export function observeReply(text: string, messageId: string, model?: ModelAttempt) {
  const body = messageText(text)
  const english = !/[א-ת]/.test(body)
  const clauses = body.split(/\n+|[.!?;](?=\s|$)/)
  const evidence: string[] = []
  const findings = new Map<IntentKind, Intent>()
  const add = (kind: IntentKind, snippet: string) => {
    findings.set(kind, contextFields(snippet, messageId, english, kind))
    if (snippet.trim() && !evidence.includes(snippet.trim())) evidence.push(snippet.trim().slice(0, 220))
  }
  if (!paymentDenial.test(body) && paymentClaim.test(body)) {
    add('paid', clauses.find(clause => paymentClaim.test(clause)) ?? body)
    const payment = findings.get('paid')!
    payment.reference ||= transferReference(body.match(recognizedReference)?.[1])
  }
  for (const [kind, pattern] of intentRules) {
    const clause = clauses.find(line => pattern.test(line))
    if (clause) add(kind, clause)
  }
  const accepted = model?.result && !containsModelInstruction(body) ? validateModelResult(model.result, body) : undefined
  let modelApplied = false
  if (accepted && accepted.confidence >= 0.65) {
    for (const proposed of accepted.intents) {
      if (proposed.kind === 'unknown' || findings.has(proposed.kind)) continue
      if (proposed.kind === 'paid' && paymentDenial.test(body)) continue
      // A model may identify a blocker, but a promise or authorization to release a document needs explicit policy evidence.
      if (['promise', 'deferral', 'invoice', 'receipt', 'purchase'].includes(proposed.kind)) continue
      add(proposed.kind, proposed.excerpt)
      modelApplied = true
    }
  }
  const intents = intentOrder.flatMap(kind => findings.has(kind) ? [findings.get(kind)!] : [])
  if (!intents.length) intents.push(contextFields(body, messageId, english, 'unknown'))
  const source = modelApplied ? 'model' as const : model?.failure ? 'fallback' as const : 'rules' as const
  return { messageId, source, intents, evidence: evidence.length ? evidence : [body.slice(0, 220)],
    confidence: modelApplied ? accepted?.confidence : undefined,
    rationale: modelApplied ? accepted?.rationale : undefined,
    tone: modelApplied ? accepted?.tone : undefined }
}
export function classify(text: string, messageId = ''): Intent {
  const result = observeReply(text, messageId)
  return result.intents.length === 1 ? result.intents[0] : { ...result.intents[0], kind: 'unknown' }
}
function localized(intent: Intent | undefined, hebrew: string, english: string) {
  return intent?.english ? english : hebrew
}
function addresses(customer: Customer) {
  return [...new Set([customer.contact, customer.alternateContact].flatMap(address => {
    const cleaned = address?.trim().toLowerCase()
    return cleaned && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) ? [cleaned] : []
  }))]
}

function send(state: ActiveState, item: CollectionCase, customer: Customer, key: string, subject: string, body: string, documents: string[] = [], issueId?: string, reply = false, preferred?: string) {
  const prior = item.mails.find(mail => mail.id === key && mail.result === 'sent')
  if (prior) return true
  const permitted = addresses(customer)
  const repliedTo = preferred || (reply && item.mails.findLast(mail => mail.direction === 'in')?.address)
  const candidates = repliedTo && permitted.includes(repliedTo) ? [repliedTo, ...permitted.filter(address => address !== repliedTo)] : permitted
  for (const address of candidates) {
    if (item.bounced?.includes(address)) continue
    item.mails.push({ id: key, direction: 'out', date: state.today, address, subject, body, documents, result: 'sent', issueId })
    log(item, state.today, 'out:' + key, 'מייל נשלח', subject + ' · ' + address, 'מערכת', issueId)
    return true
  }
  return false
}
function sendOrTask(state: ActiveState, item: CollectionCase, customer: Customer, key: string, subject: string, body: string, documents: string[] = [], issueId?: string, reply = false, preferred?: string) {
  if (send(state, item, customer, key, subject, body, documents, issueId, reply, preferred)) {
    closeIssue(item, state.today, 'contact', 'ההודעה נמסרה לכתובת המאושרת.')
    return true
  }
  setTask(item, state, 'contact', 'תפעול', 'נבדקו אנשי הקשר המאושרים של המשלם וניסיונות המסירה.',
    'אין כתובת תקפה זמינה למשלוח.', 'עדכון מייל מאושר של המשלם')
  return false
}

function invoiceDocument(state: ActiveState, item: CollectionCase, invoice: Invoice) {
  const id = 'invoice:' + invoice.id
  state.workflow.documents[id] ??= { id, title: 'חשבונית ' + invoice.id, kind: 'חשבונית', date: invoice.issued,
    caseIds: [item.id], reference: invoice.id, amount: invoice.amount }
  return id
}

function itemForInvoice(state: ActiveState, invoiceId: string) {
  const invoice = state.invoices.find(row => row.id === invoiceId)
  const contract = invoice && state.contracts.find(row => row.id === invoice.contractId)
  const customer = contract && state.customers.find(row => row.id === contract.customerId)
  if (!invoice || !contract || !customer || invoice.issued > state.today) throw new Error('החשבונית אינה זמינה בתרחיש.')
  return { invoice, contract, customer, item: ensureCase(state, contract, invoice) }
}

function matchingBank(state: ActiveState, item: CollectionCase) {
  return state.workflow.bank.filter(bank => bank.status === 'seen' && bank.date <= state.today &&
    (bank.allocations.some(allocation => allocation.invoiceId === item.invoiceId) ||
      (!!item.paymentReference && bank.reference === item.paymentReference)))
}
function expectedAllocations(state: ActiveState, bank: BankEntry): Allocation[] {
  if (bank.allocations.length) return bank.allocations
  const cases = Object.values(state.workflow.cases).filter(item => item.invoiceId && item.paymentReference === bank.reference)
  return cases.length === 1 ? [{ invoiceId: cases[0].invoiceId, amount: bank.amount }] : []
}
export function paymentProofsForCase(state: State, item: CollectionCase, reference = '') {
  const customer = state.customers.find(customer => customer.id === item.customerId)
  const approved = customer ? addresses(customer) : []
  return item.mails.filter(mail => mail.direction === 'in').flatMap(mail => mail.documents.flatMap(id => {
    const document = state.workflow?.documents[id]
    const ref = transferReference(document?.reference)
    if (!document?.file?.blob.size || !ref || (reference && ref !== reference)) return []
    if (document.paymentProof === true) return [document]
    const intent = classify(mail.body)
    const legacy = document.paymentProof === undefined && approved.includes(mail.address.toLowerCase()) &&
      intent.kind === 'paid' && (!intent.reference || intent.reference === ref)
    return legacy ? [document] : []
  }))
}

export function proofsForBank(state: State, bank: BankEntry) {
  const caseIds = new Set(bank.allocations.map(part => part.invoiceId))
  return Object.values(state.workflow?.cases ?? {}).filter(item =>
    caseIds.has(item.id) || (item.paymentReference === bank.reference && (!caseIds.size || caseIds.has(item.invoiceId))))
    .flatMap(item => paymentProofsForCase(state, item, bank.reference))
}

function allocationError(state: ActiveState, bank: BankEntry, allocations = expectedAllocations(state, bank)) {
  if (bank.currency !== 'USD') return 'המטבע שונה ממטבע החיוב בתרחיש.'
  if (!allocations.length || new Set(allocations.map(part => part.invoiceId)).size !== allocations.length ||
      allocations.reduce((sum, part) => sum + cents(part.amount), 0) !== cents(bank.amount)) {
    return 'נדרש פירוט שיוך שסכומו שווה לתנועה.'
  }
  for (const part of allocations) {
    const invoice = state.invoices.find(row => row.id === part.invoiceId)
    const contract = invoice && state.contracts.find(row => row.id === invoice.contractId)
    const customer = contract && state.customers.find(row => row.id === contract.customerId)
    if (!invoice || !customer || !contract || invoice.issued > bank.date || invoice.reviewed === 'invalid' || !Number.isFinite(part.amount) ||
      cents(part.amount) < 1 || cents(part.amount) > cents(invoiceView(invoice, state).balance)) return 'פרטי השיוך אינם תואמים לחשבונית פתוחה וליתרה.'
    if (!bank.payer || normalized(bank.payer) !== normalized(customer.payer)) return 'שם המשלם בבנק אינו תואם לישות המאושרת.'
    if (billingProblem(invoice, contract, invoiceView(invoice, state).balance, state.invoices)) return 'יש סתירה בחיוב שדורשת פתרון לפני שיוך.'
  }
  return ''
}

export function bankAllocationIssue(state: State, bank: BankEntry) {
  return state.workflow ? allocationError({ ...state, workflow: state.workflow }, bank) : 'חסרים נתוני התאמה.'
}

function billingProblem(invoice: Invoice, contract: Contract, balance: number, invoices: Invoice[]) {
  if (invoice.issued === contract.expectedOn && contract.expected > 0 && invoices.some(other => other.id !== invoice.id &&
    other.contractId === invoice.contractId && other.issued === invoice.issued && cents(other.amount) === cents(invoice.amount) &&
    other.reviewed !== 'invalid')) return 'נמצאה חשבונית נוספת לאותו חיוב מתוכנן. יש לזהות את החשבונית התקפה.'
  const amount = invoice.issued === contract.expectedOn && contract.expected > 0 && cents(invoice.amount) !== cents(contract.expected)
  if (amount) return 'סכום החשבונית אינו תואם ללוח החיובים המאושר.'
  if (!normalized(contract.billingName) || normalized(invoice.billingName) !== normalized(contract.billingName)) return 'שם הישות בחשבונית אינו תואם לחוזה.'
  if (invoice.reportedBalance !== null && Math.abs(cents(invoice.reportedBalance) - cents(balance)) > 1) return 'היתרה המדווחת אינה תואמת לסכום המחושב.'
  return ''
}

function validPurchaseOrder(value: string) {
  return /^[A-Z0-9][A-Z0-9-]{2,}$/i.test(value)
}

function applyIntent(state: ActiveState, item: CollectionCase, customer: Customer, invoice: Invoice, contract: Contract, problem: string) {
  const intent = item.intent
  if (!intent) return true
  const primary = !intent.secondary
  const tag = 'reply:' + intent.messageId + (primary ? '' : ':' + intent.kind)
  if (intent.kind !== 'unknown' && intent.kind !== 'promise' && intent.kind !== 'deferral' && item.clarifyAt) {
    item.clarifyAt = undefined
    item.clarifyCount = 0
    closeIssue(item, state.today, 'clarify', 'התקבל מידע שמאפשר לבחור את המשך הטיפול.')
  }
  const mail = item.mails.find(mail => mail.id === intent.messageId)
  const locate = (id: string) => {
    if (mail) {
      mail.issueIds = [...new Set([...(mail.issueIds ?? []), id])]
      if (primary) mail.issueId = id
    }
    for (const step of item.steps) {
      if (primary && ['in:', 'classify:', 'attachment:'].some(prefix => step.id === prefix + intent.messageId)) step.issueId = id
    }
  }
  const subject = localized(intent, 'עדכון לגבי ' + invoice.id, 'Update for ' + invoice.id)
  const tone = item.observations?.find(record => record.messageId === intent.messageId)?.tone
  const greeting = tone === 'relationship' ? localized(intent, 'שלום ' + customer.name + ',\n', 'Hello ' + customer.name + ',\n') : ''
  const reply = (hebrew: string, english: string, documents: string[] = [], issueId?: string) =>
    !primary && !documents.length ? true : sendOrTask(state, item, customer, tag, subject, greeting + localized(intent, hebrew, english), documents, issueId, true)
  const needsDate = (intent.kind === 'promise' || intent.kind === 'deferral') && (!intent.date || intent.date < state.today)
  if (intent.kind === 'paid') {
    item.paymentReported = true
    item.paymentReference = intent.reference || item.paymentReference
    const id = issue(item, state.today, 'payment', 'נשמר דיווח הלקוח ונבדקו תנועות הבנק.')
    locate(id)
    const files = (mail?.documents ?? []).map(documentId => state.workflow.documents[documentId])
    let proofSaved = false
    for (const document of files) {
      const fromDocument = transferReference(document.reference)
      const fromMessage = transferReference(intent.reference)
      const conflict = !!fromDocument && !!fromMessage && fromDocument !== fromMessage
      const ref = fromDocument || fromMessage || item.paymentReference || ''
      document.reference = ref || undefined
      document.paymentProof = !!document.file?.blob.size && !!ref && !conflict
      proofSaved ||= document.paymentProof
      if (conflict) log(item, state.today, 'proof-conflict:' + document.id, 'נמצאו מספרי העברה סותרים',
        'מספר ההעברה במייל שונה ממספר ההעברה שסופק לקובץ. נדרשת אסמכתה תואמת.', 'מערכת', id)
    }
    if (proofSaved) {
      const ok = reply('קיבלנו את קובץ האסמכתה ומספר ההעברה. נעדכן אחרי בדיקת קבלת הכסף בבנק.',
        'We received the attached proof and transfer reference. We will follow up after checking the bank.', [], id)
      if (!ok) return false
      item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
    }
  } else if (intent.kind === 'service') {
    item.hold = 'service'
    const id = issue(item, state.today, 'service', 'נבדק מקור התמיכה ונפתח מעקב אחר הקריאה.')
    locate(id)
    if (!state.workflow.support[item.id] || state.workflow.support[item.id].status === 'resolved') {
      state.workflow.support[item.id] = { status: 'open', description: mail?.body || 'תלונת שירות' }
    }
    if (!reply('תודה על העדכון. הנושא בבדיקה ונעדכן לאחר פתרון התקלה.',
      'Thank you. We are checking the service issue and will follow up after resolution.', [], id)) return false
  } else if (intent.kind === 'billing') {
    item.hold = 'billing'
    const id = issue(item, state.today, 'billing', 'נבדקו מסמך החיוב, החוזה ולוח החיובים המאושר.')
    locate(id)
    const canProvideCopy = !problem && invoice.reviewed !== 'invalid' && !customer.evidence
    if (!reply(canProvideCopy ? 'בדקנו את הרשומה המאושרת. מצורף עותק החשבונית. אנא אשרו שהפרטים תואמים או ציינו איזה שדה דורש תיקון.' : 'קיבלנו את ההערה על החשבונית. נעצור את התזכורת בזמן הבירור.',
      canProvideCopy ? 'We checked the approved record. Please confirm the attached invoice details or identify the field that needs correction.' : 'We received your invoice query and paused reminders while reviewing it.',
      canProvideCopy ? [invoiceDocument(state, item, invoice)] : [], id)) return false
    item.billingReviewAt = canProvideCopy ? shift(state.today, collectionPolicy(state).reminderDays) : undefined
  } else if (intent.kind === 'billingResolved') {
    const open = item.issues.find(issue => issue.kind === 'billing' && !issue.resolved)
    if (open) locate(open.id)
    if (open && !problem) {
      closeIssue(item, state.today, 'billing', 'הלקוח אישר שהעותק שנבדק תואם.')
      if (item.hold === 'billing') item.hold = undefined
      item.billingReviewAt = undefined
      item.nextContact = shift(state.today, 2)
    }
  } else if (intent.kind === 'plan' || intent.kind === 'refusal') {
    const kind = intent.kind
    item.hold = kind
    const id = issue(item, state.today, kind, 'תשובת הלקוח נשמרה והופסקו תזכורות שגרתיות.')
    locate(id)
    if (!reply('קיבלנו את העדכון. הגורם האחראי יבדוק אותו לפני המשך הטיפול.',
      'We received your update. The designated team will review it before collection continues.', [], id)) return false
  } else if (needsDate || intent.kind === 'unknown') {
    const id = issue(item, state.today, 'clarify', 'תוכן התשובה נבדק ונשלחה בקשה ממוקדת להשלמה.')
    locate(id)
    if (!reply(needsDate ? 'נשמח לקבל מועד מדויק לתשלום בפורמט YYYY-MM-DD.' : 'כדי שנוכל לקדם את הטיפול, נשמח לדעת האם חסר מסמך, האם נדרש תיקון או מה מועד התשלום הצפוי.',
      needsDate ? 'Please share the exact payment date in YYYY-MM-DD format.' : 'Could you clarify whether a document is missing, the invoice needs correction, or a payment date is available?',
      [], id)) return false
    item.clarifyAt = shift(state.today, collectionPolicy(state).reminderDays)
    item.clarifyCount = 0
  } else if (intent.kind === 'deferral') {
    item.clarifyAt = undefined
    closeIssue(item, state.today, 'clarify', 'התקבל מועד מפורש.')
    item.hold = 'deferral'
    const id = issue(item, state.today, 'deferral', 'נבדקו המועד הנוכחי, היתרה והתאריך המבוקש.')
    locate(id)
    if (!reply('קיבלנו את בקשת הדחייה ונעדכן לאחר החלטת כספים.',
      'We received your extension request and will follow up after Finance reviews it.', [], id)) return false
    item.requestedDate = intent.date
  } else if (intent.kind === 'promise') {
    item.clarifyAt = undefined
    closeIssue(item, state.today, 'clarify', 'התקבל מועד מפורש.')
    if (!reply('תודה. תיעדנו את מועד התשלום הצפוי: ' + intent.date + '.',
      'Thank you. We recorded your expected payment date: ' + intent.date + '.')) return false
    const view = invoiceView(invoice, state)
    const amount = intent.amount && intent.amount > 0 && intent.amount <= view.balance ? intent.amount : view.balance
    item.promise = intent.date
    item.commitments = [...(item.commitments ?? []), { messageId: intent.messageId, observed: state.today,
      date: intent.date, amount, paidAtStart: view.net }]
    item.nextContact = shift(intent.date, 1)
    log(item, state.today, tag + ':promise', 'הבטחת תשלום תועדה', 'מעקב ב־' + item.nextContact)
  } else if (intent.kind === 'invoice' || intent.kind === 'purchase' || intent.kind === 'receipt') {
    if (intent.kind === 'invoice' && !problem && !item.issues.some(issue => !issue.resolved && ['billing', 'entity'].includes(issue.kind)) && invoice.reviewed !== 'invalid' && !customer.evidence) {
      if (!reply('מצורף עותק החשבונית הקיימת.', 'Attached is a copy of the current invoice.', [invoiceDocument(state, item, invoice)])) return false
    } else if (intent.kind === 'receipt') {
      const receipts = Object.values(state.workflow.documents).filter(doc => doc.kind === 'קבלה' && doc.caseIds.includes(item.id))
      if (!reply(receipts.length ? 'מצורפות הקבלות המאומתות.' : 'נשלח קבלה לאחר אימות קליטת הכסף.',
        receipts.length ? 'Attached are the verified receipts.' : 'We will provide a receipt after funds are verified.',
        receipts.map(doc => doc.id))) return false
    } else if (intent.kind === 'purchase' && validPurchaseOrder(contract.purchaseOrder ?? '')) {
      if (!reply('מספר הזמנת הרכש המאושר: ' + contract.purchaseOrder, 'The approved purchase order reference is ' + contract.purchaseOrder)) return false
    } else if (intent.kind === 'purchase') {
      if (!reply('נא לצרף את הזמנת הרכש או לשלוח את מספר ההזמנה לצורך בדיקה.', 'Please send the purchase order or its reference so we can check it.')) return false
    } else if (!reply('אנא שתפו את פרטי המסמך המבוקש כדי שנוכל להתאים אותו לרשומה המאושרת.',
      'Please share the required document details so we can reconcile them with the approved record.')) return false
    item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
  }
  item.intent = undefined
  return true
}

function verifyCandidates(state: ActiveState, item: CollectionCase, banks: BankEntry[]) {
  const error = banks.length === 1 ? allocationError(state, banks[0]) : 'יש יותר מהתאמה אפשרית אחת.'
  if (error) {
    setTask(item, state, 'bankMatch', 'כספים', 'בוצעה התאמה לפי אסמכתה, משלם, סכום ומטבע.', error,
      'בדיקת ההתאמה ובחירת התנועה או תיקון השיוך', { transfers: banks.map(bank => bank.id) })
    return
  }
  closeIssue(item, state.today, 'bankMatch', 'כעת יש שיוך חד־משמעי.')
  setTask(item, state, 'payment', 'כספים', 'נמצאו קובץ אסמכתה מהלקוח ותנועת בנק תואמת לנתוני השיוך.',
    'צוות הכספים צריך לוודא שההעברה התקבלה.', 'אימות שקבלת הכסף מופיעה בבנק', { transfers: [banks[0].id] })
}

function dispatchReceipts(state: ActiveState) {
  for (const bank of state.workflow.bank) {
    if (bank.status !== 'verified' || !bank.documentId || bank.sent || (bank.nextAttempt && bank.nextAttempt > state.today)) continue
    const document = state.workflow.documents[bank.documentId]
    const items = document.caseIds.map(id => state.workflow.cases[id])
    const first = items[0]
    const customer = first && state.customers.find(customer => customer.id === first.customerId)
    if (!first || !customer) continue
    if (bank.failNext && !bank.failedOnce) {
      bank.failedOnce = true
      bank.nextAttempt = shift(state.today, 1)
      for (const item of items) {
        const id = issue(item, state.today, 'delivery', 'הקבלה נשמרה. מחבר הדואר דיווח על כשל זמני.')
        log(item, state.today, bank.id + ':receipt-failed', 'שליחת הקבלה נכשלה זמנית', 'נקבע ניסיון חוזר למחר.', 'מערכת', id)
      }
      continue
    }
    const issueFor = (item: CollectionCase) => item.steps.find(step => step.id === 'bank-verified:' + bank.id)?.issueId
    if (bank.failedOnce) {
      for (const item of items) {
        const failedIssue = item.issues.find(issue => issue.kind === 'delivery' && !issue.resolved)
        log(item, state.today, bank.id + ':receipt-check', 'נבדקה תוצאת המסירה לפני ניסיון חוזר',
          'מחבר הדואר בדק אם מזהה הפעולה כבר נרשם כשליחה מוצלחת.', 'מערכת', failedIssue?.id)
      }
    }
    if (!send(state, first, customer, 'receipt-mail:' + bank.id, document.title, 'התשלום אומת. מצורפת קבלה.', [document.id], issueFor(first))) {
      for (const item of items) setTask(item, state, 'delivery', 'תפעול',
        'הקבלה הופקה ונשמרה, ונבדקו כתובות המשלם.', 'הקבלה טרם נמסרה לכתובת תקפה.', 'עדכון כתובת מסירה מאושרת')
      continue
    }
    bank.sent = true
    bank.nextAttempt = undefined
    const sent = first.mails.find(mail => mail.id === 'receipt-mail:' + bank.id)!
    for (const item of items) {
      if (!item.mails.some(mail => mail.id === sent.id)) item.mails.push({ ...sent, issueId: issueFor(item) })
      log(item, state.today, bank.id + ':receipt-success', 'הקבלה נשלחה', 'הקבלה נשמרה בתיק ומופיעה בשרשור.', 'מערכת', issueFor(item))
      closeIssue(item, state.today, 'delivery', 'הקבלה נמסרה בדואר.')
    }
  }
}

function processInvoice(state: ActiveState, item: CollectionCase, invoice: Invoice, contract: Contract, customer: Customer, risk: string) {
  const view = invoiceView(invoice, state)
  const problem = billingProblem(invoice, contract, view.balance, state.invoices)
  if (!item.outreachPaused) {
    if (!applyIntent(state, item, customer, invoice, contract, problem)) return
    while (item.pendingIntents?.length) {
      item.intent = item.pendingIntents.shift()
      if (!applyIntent(state, item, customer, invoice, contract, problem)) return
    }
  }
  if (invoice.reviewed === 'invalid') {
    state.workflow.finance[invoice.id] = { balance: 0, status: 'נפסלה', date: state.today }
    closeIssue(item, state.today, 'billing', 'החיוב נפסל במקור הכספי.')
    log(item, state.today, 'void', 'הטיפול נסגר בעקבות פסילת חיוב', 'לא נרשם תשלום. מקור הכספים עודכן.')
    setStatus(item, 'complete', 'החיוב נפסל והטיפול נסגר')
    return
  }
  state.workflow.finance[invoice.id] = { balance: view.balance, status: view.balance === 0 ? 'שולמה' : view.net > 0 ? 'שולם חלקית' : 'פתוחה', date: state.today }
  const missingReceipt = state.workflow.bank.find(bank => bank.status === 'verified' && !bank.sent && bank.allocations.some(part => part.invoiceId === invoice.id))
  if (missingReceipt) {
    if (item.task?.kind !== 'delivery') setStatus(item, 'working', 'השלמת מסירת הקבלה', missingReceipt.nextAttempt || state.today)
    return
  }
  if (view.balance === 0) {
    closeIssue(item, state.today, 'payment', 'היתרה סולקה לפי הרשומה הכספית.')
    log(item, state.today, 'financial-close', 'תיק הגבייה נסגר', 'יתרה אפס וכל הפעולות הנדרשות הושלמו.')
    setStatus(item, 'complete', 'הטיפול הושלם')
    return
  }
  if (item.outreachPaused) return
  if (customer.evidence && customer.evidenceSource && customer.evidenceDate <= state.today && !item.reviewedKeys?.includes('entity')) {
    setTask(item, state, 'entity', 'תפעול', 'הושוו הישות המשלמת ומקור הראיה המתועד.', customer.evidence,
      'אימות פרטי הישות מול המקור ועדכון התוצאה')
    return
  }
  const openIssue = (kind: IssueKind) => item.issues.some(issue => issue.kind === kind && !issue.resolved)
  if (problem || item.hold === 'billing' || openIssue('billing')) {
    if (!problem && item.billingReviewAt && state.today < item.billingReviewAt) {
      setStatus(item, 'waiting', 'המתנה לאישור הלקוח על פרטי החשבונית', item.billingReviewAt)
      return
    }
    if (!problem && item.task?.kind === 'billing' && !item.billingReviewAt && item.hold !== 'billing') {
      closeIssue(item, state.today, 'billing', 'מקור החיוב תוקן וההתאמה אומתה מחדש.')
    } else {
    setTask(item, state, 'billing', 'כספים', 'הושוו החוזה, לוח החיובים, סכום החשבונית והיתרה המחושבת.',
      problem || 'מחלוקת הלקוח נותרה פתוחה לאחר בדיקת הרשומות.', 'תיעוד פתרון או תיקון הרשומה במקור הכספי')
      return
    }
  }
  closeIssue(item, state.today, 'billing', 'הרשומה הכספית תואמת את המקור המאושר.')
  if (item.hold === 'deferral' || openIssue('deferral')) {
    const date = item.requestedDate || state.today
    setTask(item, state, 'deferral', 'כספים', 'נבדקו יתרה ומועדי הפירעון, והבקשה אושרה לקבלה בלבד.',
      'נדרשת החלטה כדי לשנות מועד מחייב.', 'הכרעה בבקשת הדחייה ל־' + date, { date })
    return
  }
  if (item.hold === 'service' || openIssue('service')) {
    if (state.workflow.support[item.id]?.status !== 'resolved') {
      setTask(item, state, 'service', 'הצלחת לקוח', 'נבדקה קריאת התמיכה ונשלח עדכון ללקוח.',
        'קריאת התמיכה עדיין פתוחה והחסם מחייב טיפול.', 'פתרון קריאת התמיכה ותיעוד התוצאה')
      return
    }
    if (!sendOrTask(state, item, customer, 'service-resolved:' + item.issues.length, 'עדכון שירות',
      'חסם השירות סומן כטופל. נשמח לעדכון אם הבעיה נמשכת.', [],
      item.issues.find(issue => issue.kind === 'service' && !issue.resolved)?.id)) return
    item.hold = undefined
    closeIssue(item, state.today, 'service', 'קריאת התמיכה נסגרה והלקוח קיבל עדכון.')
    item.nextContact = shift(state.today, 2)
  }
  const candidates = matchingBank(state, item)
  const supported = candidates.filter(bank => proofsForBank(state, bank).length > 0)
  if (supported.length) { verifyCandidates(state, item, supported); return }
  if (candidates.length || item.paymentReported) {
    const rejected = state.workflow.bank.findLast(bank => bank.status === 'rejected' &&
      (item.paymentReference ? bank.reference === item.paymentReference : bank.allocations.some(part => part.invoiceId === item.invoiceId)) &&
      item.steps.some(step => step.id === 'bank-rejected:' + bank.id))
    if (!candidates.length && rejected && item.nextContact > state.today) {
      const id = issue(item, state.today, 'payment', 'התאמת הבנק נדחתה. ממתינים לפרטי העברה מעודכנים מהלקוח.')
      requestUpdatedProof(state, item, customer, rejected, id)
      return
    }
    const attached = paymentProofsForCase(state, item, item.paymentReference)
    if (candidates.length || !attached.length) {
      const reason = attached.length ? 'הקובץ שהתקבל אינו תואם לאסמכתת התנועה הזמינה.' : 'חסר קובץ אסמכתת תשלום עם מספר העברה.'
      const issueId = issue(item, state.today, 'payment', 'נבדקו דיווח הלקוח והמסמכים המקושרים לתיק. ' + reason)
      const attempts = item.mails.filter(mail => mail.result === 'sent' && mail.id.startsWith('proof-request:' + issueId + ':'))
      const last = attempts.at(-1)
      if (last && state.today < shift(last.date, collectionPolicy(state).reminderDays)) {
        setStatus(item, 'waiting', 'ממתין לאסמכתת תשלום מהלקוח', shift(last.date, collectionPolicy(state).reminderDays))
        return
      }
      if (attempts.length >= 2) {
        setTask(item, state, 'payment', 'צוות גבייה', 'נשלחו בקשה ומעקב לקבלת אסמכתת תשלום.',
          reason, 'קבלת קובץ אסמכתה ומספר העברה מאיש הקשר והזנתם לתיק')
        return
      }
      const incoming = item.mails.findLast(mail => mail.direction === 'in')
      const language = incoming ? classify(incoming.body) : undefined
      if (!sendOrTask(state, item, customer, 'proof-request:' + issueId + ':' + (attempts.length + 1),
        localized(language, 'בקשת אסמכתת תשלום · ' + invoice.id, 'Payment proof requested · ' + invoice.id),
        localized(language, 'אנא צרפו קובץ אסמכתת העברה (למשל PDF או צילום מסך), וכתבו את מספר ההעברה, שם המשלם, התאריך והסכום. כך נוכל להשוות לתנועה בבנק.',
          'Please attach proof of transfer (such as a PDF or screenshot) and share the transfer reference, payer name, date and amount so we can match the bank entry.'),
        [], issueId, true)) return
      setStatus(item, 'waiting', 'ממתין לאסמכתת תשלום מהלקוח', shift(state.today, collectionPolicy(state).reminderDays))
      return
    }
    if (item.nextContact && item.nextContact <= state.today) {
      setTask(item, state, 'bankMatch', 'כספים', 'נבדקו תנועות הבנק מול קובץ האסמכתה ומספר ההעברה.',
        'לא נמצאה תנועת בנק שניתן להתאים בבטחה.', 'בדיקה של תנועה חסרה או אישור שאין התאמה')
      return
    }
    const paymentIssue = issue(item, state.today, 'payment', 'קובץ האסמכתה נשמר וממתינים לתנועה מתאימה בבנק.')
    log(item, state.today, 'bank-search:' + paymentIssue, 'המתנה לתנועה בבנק', 'היתרה נשארה פתוחה. התזכורות הושהו.', 'מערכת', paymentIssue)
    setStatus(item, 'working', 'אסמכתה נקלטה · ממתין לתנועה תואמת בבנק', item.nextContact || shift(state.today, collectionPolicy(state).reminderDays))
    return
  }
  closeIssue(item, state.today, 'bankMatch', 'הבדיקה הושלמה.')
  if (item.hold === 'plan' || openIssue('plan')) {
    setTask(item, state, 'plan', 'כספים', 'בקשת הלקוח והיתרה נבדקו.', 'נדרשת החלטה על פריסה.',
      'אישור מועדים וסכומים או דחיית בקשת הפריסה')
    return
  }
  if (item.hold === 'refusal' || openIssue('refusal')) {
    setTask(item, state, 'refusal', 'מנהל הלקוח', 'תשובת הלקוח נשמרה והתזכורות הופסקו.',
      'הלקוח הודיע שאינו מוכן לשלם.', 'בירור הסיבה ותיעוד החלטת המשך')
    return
  }
  if (item.paymentPlan) {
    const installment = remainingPlan(item.paymentPlan, view.net, view.balance)[0]
    if (installment && installment.date >= state.today) {
      setStatus(item, 'waiting', 'מעקב אחר תשלום לפי פריסה מאושרת', shift(installment.date, 1))
      return
    }
    if (installment) {
      setTask(item, state, 'plan', 'כספים', 'לוח הפריסה הושווה לתשלומים מאומתים.',
        'תשלום לפי הפריסה לא התקבל במועדו.', 'בדיקת הפריסה ואישור לוח חדש או חזרה לגבייה')
      return
    }
  }
  if (item.clarifyAt) {
    if (state.today < item.clarifyAt) { setStatus(item, 'waiting', 'המתנה לתשובה לבקשת הבהרה', item.clarifyAt); return }
    if (item.clarifyCount) {
      setTask(item, state, 'clarify', 'צוות גבייה', 'נבדקה התשובה ונשלחו בקשת הבהרה ופניית מעקב.',
        'התשובה עדיין אינה מאפשרת פעולה מדויקת.', 'בירור עם איש הקשר ותיעוד ההחלטה')
      return
    }
    const clarifyIssue = item.issues.findLast(issue => issue.kind === 'clarify' && !issue.resolved)
    if (!sendOrTask(state, item, customer, 'clarify-followup:' + clarifyIssue?.id, 'השלמת מידע לתיק הגבייה',
      'נשמח לקבל את הפרטים שביקשנו בהודעה הקודמת כדי להמשיך בטיפול.', [], clarifyIssue?.id, true)) return
    item.clarifyCount = 1
    item.clarifyAt = shift(state.today, collectionPolicy(state).reminderDays)
    setStatus(item, 'waiting', 'המתנה לתשובה לבקשת הבהרה', item.clarifyAt)
    return
  }
  if (customer.personalOnly && !(item.reviewedKeys ?? []).includes('personal')) {
    setTask(item, state, 'personal', 'מנהל הלקוח', 'אותר מנהל הלקוח והוכנו יתרה, מועד ופרטי קשר.',
      'מדיניות החשבון מחייבת פנייה ראשונה אישית.', 'ביצוע הפנייה האישית הראשונה ותיעוד התוצאה')
    return
  }
  if (item.promise && item.promise >= state.today) {
    setStatus(item, 'waiting', 'בדיקה לאחר מועד הבטחת התשלום', shift(item.promise, 1))
    return
  }
  if (item.task?.kind === 'contact' && !addresses(customer).some(address => !item.bounced?.includes(address))) return
  const hadOutbound = item.mails.some(mail => mail.result === 'sent' && /^(?:redeliver:)?(?:first|followup:|promise-broken:|legacy:)/.test(mail.id))
  if (item.nextContact && state.today < item.nextContact) {
    setStatus(item, 'waiting', 'מעקב לפי לוח הפניות', item.nextContact); return
  }
  if (item.followups >= collectionPolicy(state).maxReminders) {
    setTask(item, state, 'silence', 'מנהל הלקוח', `נשלחו ${item.followups} פניות מעקב ונבדקה תיבת הדואר.`,
      'לא התקבלה תשובה שמאפשרת לקדם את הגבייה.', 'בירור עם איש הקשר ותיעוד התוצאה')
    const id = item.task?.issueId
    for (const mail of item.mails.filter(mail => mail.direction === 'out' && !mail.issueId && /^(first|followup:|promise-broken:)/.test(mail.id))) mail.issueId = id
    return
  }
  const brokenPromise = item.promise && item.promise < state.today
  const paidHistory = state.operationalMemory?.[customer.id]?.payments ?? []
  const paidEarly = paidHistory.filter(payment => payment.delay < 0).length
  if (view.age < 0 && paidEarly >= 3 && paidEarly / paidHistory.length >= 0.75 && !hadOutbound) {
    log(item, state.today, 'strategy:due:' + view.due, 'פנייה מוקדמת נדחתה למועד הפירעון',
      'שלוש חשבוניות לפחות שולמו לפני המועד. נקבעה בדיקה מחדש במועד הפירעון.')
    setStatus(item, 'working', 'בדיקת פירעון במועד', view.due)
    return
  }
  if (view.age < 0 && risk !== 'גבוה' && !hadOutbound) {
    setStatus(item, 'working', 'בדיקת פירעון במועד', view.due)
    return
  }
  const accountContact = Object.values(state.workflow.cases).some(other => other.id !== item.id && other.customerId === item.customerId &&
    other.mails.some(mail => mail.direction === 'out' && mail.result === 'sent' && mail.date === state.today &&
      /^(?:first|followup:|promise-broken:)/.test(mail.id)))
  if (accountContact) {
    const next = shift(state.today, 1)
    setStatus(item, 'waiting', 'פנייה כבר נשלחה ללקוח היום', next)
    return
  }
  const purpose = brokenPromise ? 'promise-broken:' + item.promise : hadOutbound ? 'followup:' + (item.contactCycle ?? 0) + ':' + (item.followups + 1) : 'first'
  const priorReply = item.mails.findLast(mail => mail.direction === 'in')
  const english = !!priorReply && !/[א-ת]/.test(messageText(priorReply.body))
  const subject = (english ? (view.age < 0 ? 'Upcoming payment ' : 'Payment follow-up ') :
    (view.age < 0 ? 'בדיקת היערכות לתשלום ' : 'מעקב תשלום ')) + invoice.id
  const body = `שלום ${customer.payer || customer.name}, נרצה לוודא שקיבלתם את חשבונית ${invoice.id}. ${view.age < 0 ? 'מועד הפירעון הצפוי' : 'מועד הפירעון'} הוא ${view.due}, והיתרה היא ${usd(view.balance)}.

פרטי העברה: העברה בנקאית ב־${demoPayment.currency} למוטב ${demoPayment.beneficiary}, חשבון ${demoPayment.account}. ציינו ${invoice.id} בהערת ההעברה.
לאחר ההעברה השיבו למייל עם קובץ אסמכתה, מספר העברה, שם המשלם, תאריך וסכום.`
  const ordinaryMessage = english ? `Hello ${customer.payer || customer.name}, we're checking invoice ${invoice.id}, due ${view.due}. Its open balance is ${usd(view.balance)}. Please reply with transfer evidence and reference when available.` : body
  const memory = state.operationalMemory?.[customer.id]
  const strategy = chooseOutreach(memory, item, customer)
  const focused = strategy.kind === 'clarify' && !brokenPromise
  const policy = collectionPolicy(state)
  const followupOn = shift(state.today, Math.min(30, policy.reminderDays + (focused ? policy.adaptiveGraceDays ?? 0 : 0)))
  const message = focused ? (english
    ? 'Hello ' + customer.name + ', we have not received a reply to our recent messages about invoice ' + invoice.id +
      '. Please let us know whether an invoice copy, purchase order, billing correction or another issue is preventing payment.'
    : 'שלום ' + customer.name + ', טרם קיבלנו תשובה לפניות לגבי חשבונית ' + invoice.id +
      '. נשמח לדעת אם חסרים עותק חשבונית או הזמנת רכש, אם נדרש תיקון בפרטי החיוב או אם יש סיבה אחרת שמעכבת את התשלום.')
    : ordinaryMessage
  const peers = Object.values(state.workflow.cases).flatMap(other => {
    if (other.id === item.id || other.customerId !== item.customerId || other.status === 'complete' || other.task ||
      other.outreachPaused || other.paymentReported || other.paymentPlan || other.hold || other.promise || other.intent ||
      (other.nextContact && state.today < other.nextContact) || other.issues.some(issue => !issue.resolved)) return []
    const peerInvoice = state.invoices.find(row => row.id === other.invoiceId)
    const peerContract = state.contracts.find(row => row.id === peerInvoice?.contractId)
    if (!peerInvoice || !peerContract || peerInvoice.reviewed === 'invalid' || peerInvoice.issued > state.today ||
      normalized(peerContract.billingName) !== normalized(contract.billingName)) return []
    const peerView = invoiceView(peerInvoice, state)
    if (peerView.age < 1 || peerView.balance <= 0 || billingProblem(peerInvoice, peerContract, peerView.balance, state.invoices)) return []
    return [{ other, invoice: peerInvoice, view: peerView }]
  }).slice(0, 4)
  const grouped = peers.length ? (english ? '\n\nOther overdue invoices:' : '\n\nחשבוניות נוספות שדורשות מעקב:') + '\n' +
    peers.map(peer => peer.invoice.id + ' · ' + usd(peer.view.balance)).join('\n') : ''
  const documents = [invoiceDocument(state, item, invoice), ...peers.map(peer => invoiceDocument(state, peer.other, peer.invoice))]
  const topic = focused ? (english ? 'What is blocking payment? ' : 'בירור עיכוב בתשלום ') + invoice.id : subject
  if (!sendOrTask(state, item, customer, purpose, topic, message + grouped, documents, undefined, false, strategy.address)) return
  const sent = item.mails.find(mail => mail.id === purpose && mail.result === 'sent')
  if (sent && !sent.strategy) {
    const kind = strategy.kind === 'alternate' && sent.address === strategy.address ? 'alternate' : focused ? 'clarify' : 'standard'
    sent.strategy = { kind, confidence: kind === 'standard' ? 'baseline' : strategy.confidence,
      evidence: kind === 'standard' ? [] : strategy.evidence, evaluateOn: followupOn }
    if (kind !== 'standard') log(item, state.today, 'strategy:' + purpose, strategyLabels[kind],
      (kind === 'clarify' ? 'שתי פניות קודמות הגיעו למועד המעקב ללא תשובה או תקבול מאומת. ' :
        'נרשמו תשובות לכתובת החלופית המאושרת בשני תיקים לפחות. ') + 'המעקב הבא נקבע ל־' + followupOn + '.')
  }
  for (const peer of peers) {
    const peerMail = 'grouped:' + item.id + ':' + purpose
    if (peer.other.steps.some(step => step.id === peerMail)) continue
    peer.other.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
    log(peer.other, state.today, peerMail, 'החשבון נכלל בפנייה מרוכזת', invoice.id + ' · ' + purpose)
  }
  if (hadOutbound) item.followups += 1
  if (brokenPromise) {
    log(item, state.today, purpose + ':decision', 'התחייבות לא קוימה', 'לא נמצא תשלום מאומת עד מועד ההתחייבות.')
    item.promise = undefined
  }
  item.nextContact = followupOn
  setStatus(item, 'waiting', 'מעקב לפי לוח הפניות', item.nextContact)
}

function importLegacy(state: ActiveState) {
  if (state.workflow.processedLegacy) return
  state.workflow.processedLegacy = true
  for (const receipt of state.receipts.filter(row => row.verified && !row.invoiceId && row.date <= state.today && row.amount > row.refunded)) {
    const candidates = state.invoices.filter(row => row.contractId === receipt.contractId && row.issued <= receipt.date &&
      row.reviewed !== 'invalid' && invoiceView(row, state).balance >= receipt.amount - receipt.refunded)
    const contract = state.contracts.find(record => record.id === receipt.contractId)
    const customer = contract && state.customers.find(record => record.id === contract.customerId)
    if (!customer || !contract) continue
    state.workflow.bank.push({ id: 'legacy-bank:' + receipt.id, reference: receipt.id, payer: customer.payer,
      amount: receipt.amount - receipt.refunded, currency: 'USD', date: receipt.date, status: 'seen',
      allocations: candidates.length === 1 ? [{ invoiceId: candidates[0].id, amount: receipt.amount - receipt.refunded }] : [],
      legacyReceiptId: receipt.id })
  }
  const kinds: Record<string, IntentKind> = { service: 'service', deferral: 'deferral', billing: 'billing', promise: 'promise', paid_claim: 'paid' }
  const legacy = state.events.filter(event => event.date <= state.today &&
    (event.type === 'message' || (!event.closed && kinds[event.type])))
  for (const event of legacy.sort((a, b) => a.date.localeCompare(b.date))) {
    if (!event.invoiceId || !state.invoices.some(invoice => invoice.id === event.invoiceId && invoice.issued <= state.today)) continue
    const { item, customer, invoice } = itemForInvoice(state, event.invoiceId)
    if (invoiceView(invoice, state).balance <= 0) continue
    if (event.type === 'message') {
      item.mails.push({ id: 'legacy:' + event.id, direction: 'out', date: event.date, address: customer.contact,
        subject: 'פנייה מגרסה קודמת', body: event.text, documents: [], result: 'sent' })
      item.nextContact = shift(event.date, followupDays)
      continue
    }
    const id = 'legacy:' + event.id
    item.mails.push({ id, direction: 'in', date: event.date, address: customer.contact, subject: 'תשובה מהתרחיש הקיים',
      body: event.text, documents: [], result: 'received' })
    item.intent = { ...classify(event.text, id), kind: kinds[event.type], date: event.targetDate }
    log(item, event.date, 'in:' + id, 'תשובת לקוח נקלטה', event.text, 'לקוח')
  }
}

export function runAutomation(prior: State): State {
  const state = copy(prior)
  importLegacy(state)
  if (!state.auto) {
    for (const item of Object.values(state.workflow.cases)) {
      if (item.status === 'bank' && !matchingBank(state, item).some(bank => proofsForBank(state, bank).length)) {
        setStatus(item, 'waiting', 'ממתין לאסמכתת תשלום מהלקוח')
      }
    }
    return state
  }

  dispatchReceipts(state)
  const analysis = analyze(state)
  for (const { customer, risk, contracts, entries } of analysis.cards) {
    for (const contract of contracts) {
      const scheduled = contract.expectedOn && contract.expected > 0 && contract.expectedOn < state.today
      const current = entries.some(row => row.invoice.contractId === contract.id && row.invoice.issued === contract.expectedOn && row.invoice.reviewed !== 'invalid')
      const plannedId = 'planned:' + contract.id + ':' + contract.expectedOn
      if (!scheduled || current) {
        const planned = state.workflow.cases[plannedId]
        if (planned) {
          closeIssue(planned, state.today, 'missing', 'הנתונים עודכנו ונמצאה רשומת חיוב תקפה.')
          setStatus(planned, 'complete', 'בדיקת החיוב הושלמה')
        }
      } else {
        const item = ensureCase(state, contract, undefined, plannedId)
        setTask(item, state, 'missing', 'כספים', 'נבדקו לוח החיובים ומאגר החשבוניות לפי החוזה והמועד.',
          'מועד ההפקה עבר ולא נמצאה חשבונית תקפה.', 'בדיקת מקור החיוב והעלאת חשבונית מאושרת או ביטול החיוב המתוכנן')
      }
      for (const row of entries.filter(row => row.invoice.contractId === contract.id)) {
        const eligible = row.age >= 0 || (row.age >= -collectionPolicy(state).preDueDays && risk === 'גבוה')
        const needsPreflight = !!billingProblem(row.invoice, contract, row.balance, state.invoices) ||
          !!(customer.evidence && customer.evidenceSource && customer.evidenceDate && customer.evidenceDate <= state.today)
        const inBank = state.workflow.bank.some(bank => bank.status === 'seen' && bank.allocations.some(part => part.invoiceId === row.invoice.id))
        const existing = state.workflow.cases[row.invoice.id]
        if (!existing && !(row.balance > 0 && row.invoice.reviewed !== 'invalid' && (eligible || inBank || needsPreflight))) continue
        const item = ensureCase(state, contract, row.invoice)
        if (item.status === 'complete' && !item.intent && row.balance > 0 && row.invoice.reviewed !== 'invalid') {
          log(item, state.today, 'reopened:' + state.today, 'התיק נפתח מחדש', 'עדכון במקור יצר יתרה פתוחה.')
        }
        processInvoice(state, item, row.invoice, contract, customer, risk)
        if (item.status !== 'complete' && analysis.renewals.some(candidate => candidate.id === contract.id) && row.balance > 0) {
          log(item, state.today, 'renewal:' + contract.renewal, 'נשמר עדכון פנימי למנהל הלקוח',
            'חידוש ב־' + contract.renewal + ' · יתרה ' + usd(row.balance) + ' · ' + item.next)
        }
      }
    }
  }
  return state
}

export function receiveMail(prior: State, caseId: string, input: { id: string; address: string; subject: string; body: string; attachment?: Attachment; documentReference?: string }, model?: ModelAttempt) {
  if (!input.body.trim()) throw new Error('יש להזין את תוכן תשובת הלקוח.')
  const state = copy(prior)
  const existing = state.workflow.cases[caseId]
  const { item, customer } = itemForInvoice(state, existing?.invoiceId || caseId)
  if (item.mails.some(mail => mail.id === input.id)) return state
  const address = (input.address || customer.contact).trim().toLowerCase()
  const docs: string[] = []
  if (input.attachment) {
    if (input.attachment.blob.size > 8_000_000) throw new Error('הקובץ חורג ממגבלת 8MB.')
    const id = 'attachment:' + input.id
    docs.push(id)
    state.workflow.documents[id] = { id, title: input.attachment.name, kind: 'אסמכתה מהלקוח',
      date: state.today, caseIds: [item.id], file: input.attachment, reference: transferReference(input.documentReference) || undefined, paymentProof: false }
  }
  item.mails.push({ id: input.id, direction: 'in', result: 'received', date: state.today, address,
    subject: input.subject || 'תשובה לגבי ' + item.invoiceId, body: input.body, documents: docs })
  item.mails.at(-1)!.issueId = item.task?.issueId || item.issues.findLast(issue => !issue.resolved)?.id
  const permission = addresses(customer).includes(address)
  log(item, state.today, 'in:' + input.id, 'התקבלה תשובת לקוח', input.body, 'לקוח')
  if (docs.length) log(item, state.today, 'attachment:' + input.id, 'מסמך נכנס נשמר', input.attachment!.name)
  if (!permission) {
    item.hold = 'billing'
    const id = issue(item, state.today, 'billing', 'שולח המייל אינו מופיע בפרטי הקשר המאושרים.')
    item.mails.at(-1)!.issueId = id
    log(item, state.today, 'sender:' + input.id, 'נדרשת בדיקת שולח', 'ההודעה נשמרה ללא שימוש בפרטיה בהחלטת תשלום.', 'מערכת', id)
    return state
  }
  const observation = observeReply(input.body, input.id, model)
  item.observations = [...(item.observations ?? []), observation]
  const hasBlocker = observation.intents.some(intent => policyBlockers.includes(intent.kind))
  // An unsubstantiated claim combined with a dispute is parked for clarification
  // while both observations remain visible to staff.
  const payment = observation.intents.find(intent => intent.kind === 'paid')
  const ambiguousPayment = payment && !payment.reference && !input.attachment &&
    observation.intents.some(intent => intent.kind === 'service' || intent.kind === 'billing')
  const executable = ambiguousPayment ? [] : observation.intents.filter(intent => (!hasBlocker || !['promise','billingResolved','invoice','purchase','receipt'].includes(intent.kind)) &&
    (!intent.invoiceReference || normalized(intent.invoiceReference) === normalized(item.invoiceId)))
  const queue = executable.length ? executable.map((intent, index) => ({ ...intent, secondary: index > 0 })) :
    [contextFields('', input.id, observation.intents[0].english, 'unknown')]
  for (const intent of queue) {
    if (intent.kind === 'paid' && !intent.reference && input.attachment) intent.reference = transferReference(input.documentReference)
  }
  if (!item.intent && !item.pendingIntents?.length) item.intent = queue.shift()
  item.pendingIntents = [...(item.pendingIntents ?? []), ...queue]
  log(item, state.today, 'classify:' + input.id, 'המערכת סיווגה את התשובה',
    observation.intents.map(intent => intentLabels[intent.kind] + (intent.date ? ' · ' + intent.date : '')).join(' · '))
  return state
}

export const intentLabels: Record<IntentKind, string> = {
  paid: 'דיווח על תשלום', promise: 'הבטחת תשלום', deferral: 'בקשת דחייה', billing: 'בירור חשבונית',
  service: 'תלונת שירות', invoice: 'בקשת עותק חשבונית', receipt: 'בקשת קבלה', purchase: 'בירור הזמנת רכש',
  billingResolved: 'התקבל אישור שהחשבונית תקינה', plan: 'בקשת פריסת תשלומים', refusal: 'סירוב לשלם', unknown: 'תגובה דורשת הבהרה',
}

export function addBankEntry(prior: State, input: Omit<BankEntry, 'status' | 'documentId' | 'sent'>) {
  const state = copy(prior)
  const bank = { ...input, reference: input.reference.trim().toUpperCase(), payer: input.payer.trim(), currency: input.currency.toUpperCase() }
  if (!bank.reference || !bank.payer || !Number.isFinite(bank.amount) || bank.amount <= 0 ||
    !validDate(bank.date) || bank.date > state.today) throw new Error('יש להזין אסמכתה, משלם, סכום ותאריך בנק תקינים.')
  if (state.workflow.bank.some(entry => entry.id === bank.id || entry.reference === bank.reference)) {
    throw new Error('תנועת בנק עם אסמכתה זו כבר קיימת.')
  }
  for (const part of bank.allocations) itemForInvoice(state, part.invoiceId)
  state.workflow.bank.push({ ...bank, status: 'seen' })
  return state
}

export function updateAllocation(prior: State, id: string, allocations: Allocation[]) {
  const state = copy(prior)
  const bank = state.workflow.bank.find(entry => entry.id === id)
  if (!bank || bank.status !== 'seen') throw new Error('התנועה אינה זמינה לעריכת שיוך.')
  for (const part of allocations) itemForInvoice(state, part.invoiceId)
  bank.allocations = allocations
  return state
}

function requestUpdatedProof(state: ActiveState, item: CollectionCase, customer: Customer, bank: BankEntry, issueId: string) {
  const draft = draftProofRequest(bank.bankNote ?? '', item, customer.name, bank.reference, true)
  const sent = sendOrTask(state, item, customer, 'bank-rejected-mail:' + bank.id, draft.subject, draft.body, [], issueId, true)
  if (sent) setStatus(item, 'waiting', 'אימות נדחה · ממתין לפרטי העברה מעודכנים מהלקוח', item.nextContact)
}

export function prepareEmployeeEmail(state: State, caseId: string, guidance: string) {
  const item = state.workflow?.cases[caseId]
  const invoice = item && state.invoices.find(row => row.id === item.invoiceId)
  const customer = item && state.customers.find(row => row.id === item.customerId)
  if (!item || !invoice || !customer || item.status === 'complete' || invoice.reviewed === 'invalid') {
    throw new Error('אפשר לנסח מייל רק עבור חשבונית פתוחה ותקפה.')
  }
  if (item.outreachPaused) throw new Error('הפניות ללקוח מושהות בתיק הזה.')
  const view = invoiceView(invoice, state)
  if (view.balance <= 0) throw new Error('החשבונית ללא יתרה פתוחה.')
  const draft = draftRoutineEmail(guidance, item, customer.name, view.balance, view.due)
  if (item.hold || item.issues.some(issue => !issue.resolved && ['billing', 'entity', 'service', 'plan', 'deferral', 'refusal'].includes(issue.kind)) ||
      (draft.kind === 'reminder' && (item.paymentReported || item.status === 'bank' || item.paymentPlan || item.promise || customer.personalOnly))) {
    throw new Error('מצב התיק מחייב טיפול בחסם או בדיקת התחייבות קיימת לפני שליחת פנייה זו.')
  }
  if (draft.kind === 'proof' && item.status === 'bank') throw new Error('כבר קיימת אסמכתה תואמת. התיק ממתין להחלטת כספים.')
  const approved = addresses(customer).filter(address => !item.bounced?.includes(address))
  const recipient = item.mails.findLast(mail => mail.direction === 'in')?.address
  const address = recipient && approved.includes(recipient) ? recipient : approved[0]
  if (!address) throw new Error('אין כתובת מסירה מאושרת בתיק.')
  return { ...draft, address }
}

export function sendEmployeeEmail(prior: State, caseId: string, guidance: string, shown: ReturnType<typeof prepareEmployeeEmail>, role: Role) {
  requireRole(role, 'outreach')
  const draft = prepareEmployeeEmail(prior, caseId, guidance)
  if (draft.subject !== shown.subject || draft.body !== shown.body || draft.address !== shown.address || draft.kind !== shown.kind) {
    throw new Error('פרטי המייל השתנו. יש לנסח מחדש ולעיין בטיוטה המעודכנת.')
  }
  const state = copy(prior)
  const item = state.workflow.cases[caseId]
  const customer = state.customers.find(row => row.id === item.customerId)!
  if (item.mails.some(mail => mail.direction === 'out' && mail.result === 'sent' && mail.date === state.today &&
      (mail.address === draft.address && mail.subject === draft.subject && mail.body === draft.body ||
      (draft.kind === 'reminder' && /^(?:first|followup:|promise-broken:|employee-mail:reminder:)/.test(mail.id))))) {
    throw new Error('כבר נשלחה פנייה דומה בחשבונית זו היום.')
  }
  const id = 'employee-mail:' + draft.kind + ':' + crypto.randomUUID()
  const issueId = item.task?.issueId ?? item.issues.findLast(issue => !issue.resolved)?.id
  if (!send(state, item, customer, id, draft.subject, draft.body, [], issueId, true)) {
    throw new Error('אין כתובת מסירה מאושרת בתיק.')
  }
  log(item, state.today, 'guidance:' + id, 'העובד אישר טיוטת מייל', guidance.trim(), 'עובד', issueId, roleLabels[role])
  if (draft.kind === 'reminder') {
    item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
    if (!item.task) setStatus(item, 'waiting', 'ממתין לתשובת הלקוח', item.nextContact)
  }
  return state
}

export function confirmBank(prior: State, id: string, accepted: boolean, reason = '', authorizedBy?: string) {
  const state = copy(prior)
  const bank = state.workflow.bank.find(entry => entry.id === id)
  if (!bank || bank.status !== 'seen') throw new Error('התנועה כבר טופלה או טרם נקלטה.')
  if (!accepted) {
    bank.status = 'rejected'
    bank.bankNote = reason.trim() || 'התנועה לא אומתה.'
    for (const item of Object.values(state.workflow.cases).filter(item => item.paymentReference === bank.reference ||
      bank.allocations.some(part => part.invoiceId === item.invoiceId))) {
      closeIssue(item, state.today, 'bankMatch', bank.bankNote)
      const paymentIssue = issue(item, state.today, 'payment', 'האימות נדחה. היתרה נשארה פתוחה ונדרשים פרטי העברה מעודכנים.')
      log(item, state.today, 'bank-rejected:' + id, 'התאמת הבנק נדחתה', bank.bankNote, 'עובד', paymentIssue, authorizedBy)
      if (item.paymentReported) {
        item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
        const customer = state.customers.find(customer => customer.id === item.customerId)
        if (customer) requestUpdatedProof(state, item, customer, bank, paymentIssue)
      }
    }
    return state
  }
  const parts = expectedAllocations(state, bank)
  const error = allocationError(state, bank, parts)
  if (error) throw new Error(error)
  if (!proofsForBank(state, bank).length) throw new Error('יש לצרף קובץ אסמכתת תשלום שתואם למספר ההעברה לפני האימות בבנק.')
  bank.status = 'verified'
  bank.allocations = parts
  if (bank.legacyReceiptId) state.receipts = state.receipts.filter(receipt => receipt.id !== bank.legacyReceiptId)
  bank.bankNote = reason.trim() || 'אושר על ידי איש כספים לאחר בדיקה בתנועות הבנק.'
  const documentId = 'receipt:' + bank.id
  bank.documentId = documentId
  state.workflow.documents[documentId] = { id: documentId, title: 'קבלה · ' + bank.reference, date: state.today,
    kind: 'קבלה', amount: bank.amount, reference: bank.reference, caseIds: parts.map(part => part.invoiceId) }
  for (const part of parts) {
    const { item, invoice, contract } = itemForInvoice(state, part.invoiceId)
    state.receipts.push({ id: bank.id + ':' + invoice.id, contractId: contract.id, invoiceId: invoice.id,
      date: bank.date, amount: part.amount, verified: true, refunded: 0 })
    const balance = invoiceView(invoice, state).balance
    if (invoice.reportedBalance !== null) invoice.reportedBalance = balance
    state.workflow.finance[invoice.id] = { balance, status: balance ? 'שולם חלקית' : 'שולמה', date: state.today }
    const paymentIssue = item.issues.findLast(issue => issue.kind === 'payment' && !issue.resolved)?.id
    closeIssue(item, state.today, 'payment', 'התנועה אומתה ושויכה: ' + bank.reference)
    closeIssue(item, state.today, 'bankMatch', 'השיוך הושלם לפי הרשומה שאומתה.')
    item.paymentReference = undefined
    item.paymentReported = false
    item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
    log(item, state.today, 'bank-verified:' + id, 'קבלת הכסף אומתה בבנק', bank.bankNote, 'עובד', paymentIssue, authorizedBy)
    log(item, state.today, 'allocation:' + id, 'שיוך תקבול ועדכון כספים', usd(part.amount) + ' שויכו · יתרה ' + usd(balance), 'מערכת', paymentIssue)
    log(item, state.today, 'receipt-generated:' + id, 'קבלה הופקה ונשמרה', state.workflow.documents[documentId].title, 'מערכת', paymentIssue)
  }
  return state
}

export function resolveTask(prior: State, caseId: string, taskId: string, result: string, accept = true, authorizedBy?: string) {
  const state = copy(prior)
  const item = state.workflow.cases[caseId]
  const task = item?.task
  if (!task || task.id !== taskId) throw new Error('המשימה כבר השתנתה או הושלמה.')
  if (!result.trim()) throw new Error('יש להזין את תוצאת הפעולה.')
  if (['personal', 'silence'].includes(task.kind) && task.owner === 'תפעול') throw new Error('יש לשייך מנהל לקוח מאושר ברשומת הלקוח.')
  if (task.kind === 'payment') throw new Error('יש להכריע מתוך תנועת הבנק.')
  if (['contact', 'delivery', 'missing'].includes(task.kind)) throw new Error('יש להשלים את הרשומה ממסך הנתונים או מתיק הלקוח.')
  const invoice = state.invoices.find(row => row.id === item.invoiceId)
  const contract = state.contracts.find(row => row.id === item.contractId)
  const customer = state.customers.find(row => row.id === item.customerId)
  if (!invoice || !contract || !customer) throw new Error('חסרים נתוני החשבונית.')
  if (task.kind === 'billing' && invoice.reviewed !== 'invalid' && billingProblem(invoice, contract, invoiceView(invoice, state).balance, state.invoices)) {
    throw new Error('יש לתקן את הרשומה הכספית או לסמן שחיוב נפסל לפני סגירת הבירור.')
  }
  if (task.kind === 'bankMatch') {
    if (task.transfers?.length) throw new Error('יש לבחור, לתקן או לדחות את תנועת הבנק.')
    item.paymentReported = false
    item.paymentReference = undefined
    closeIssue(item, state.today, 'payment', 'כספים דיווחו שלא נמצאה התאמה.')
  }
  if (task.kind === 'deferral') {
    if (accept && (!task.date || task.date <= (invoice.revisedDue || invoice.due) || task.date < state.today)) {
      throw new Error('מועד הדחייה צריך להיות עתידי ומאוחר ממועד הפירעון.')
    }
    if (accept) invoice.revisedDue = task.date!
    item.requestedDate = undefined
    item.nextContact = accept ? task.date! : shift(state.today, 2)
    if (!send(state, item, customer, 'deferral-result:' + task.id, 'החלטה בבקשת דחייה',
      accept ? 'המועד המעודכן לתשלום: ' + task.date : 'בקשת הדחייה לא אושרה. מועד הפירעון נשאר בתוקף.', [], task.issueId)) {
      throw new Error('אין כתובת מסירה זמינה. יש לעדכן מייל מאושר של המשלם.')
    }
  }
  if (task.kind === 'plan') {
    const view = invoiceView(invoice, state)
    item.paymentPlan = accept ? approvedPlan(result, state.today, view.balance, view.net) : undefined
    item.promise = undefined
    item.nextContact = shift(state.today, 2)
    const text = accept && item.paymentPlan ? item.paymentPlan.payments.map(part => part.date + ' · ' + usd(part.amount)).join('\n') : ''
    if (!send(state, item, customer, 'plan-result:' + task.id, 'החלטה בבקשת פריסת תשלומים',
      text ? 'פריסת התשלומים אושרה. המועדים והסכומים:\n' + text : 'בקשת הפריסה לא אושרה. נמשיך לעקוב אחר החשבונית הקיימת.', [], task.issueId)) {
      throw new Error('אין כתובת מסירה זמינה. יש לעדכן מייל מאושר של המשלם.')
    }
  }
  if (task.kind === 'refusal') item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
  if (task.kind === 'service') state.workflow.support[item.id] = { status: 'resolved', description: result }
  if (task.kind === 'clarify') { item.clarifyAt = undefined; item.clarifyCount = 0; item.nextContact = shift(state.today, collectionPolicy(state).reminderDays) }
  if (task.kind === 'entity') item.reviewedKeys = [...(item.reviewedKeys ?? []), 'entity']
  if (task.kind === 'personal') item.reviewedKeys = [...(item.reviewedKeys ?? []), 'personal']
  if (task.kind === 'silence') {
    item.followups = 0
    item.contactCycle = (item.contactCycle ?? 0) + 1
    item.reviewedKeys = [...(item.reviewedKeys ?? []), task.id]
  }
  if (task.kind === 'billing') item.billingReviewAt = undefined
  if (item.hold === task.kind) item.hold = undefined
  if (['silence', 'personal', 'bankMatch'].includes(task.kind)) item.nextContact = shift(state.today, collectionPolicy(state).reminderDays)
  log(item, state.today, 'worker:' + task.id, 'הצוות השלים את הפעולה', result.trim(), 'עובד', task.issueId, authorizedBy)
  if (task.kind !== 'service') closeIssue(item, state.today, task.kind, result.trim())
  return state
}

export function setSupportStatus(prior: State, caseId: string, resolved: boolean) {
  const state = copy(prior)
  if (!state.workflow.cases[caseId]) throw new Error('תיק הגבייה אינו זמין.')
  state.workflow.support[caseId] = { status: resolved ? 'resolved' : 'open', description: 'עדכון ממערכת התמיכה' }
  return state
}

export function simulateBounce(prior: State, caseId: string) {
  const state = copy(prior)
  const item = state.workflow.cases[caseId]
  const customer = item && state.customers.find(customer => customer.id === item.customerId)
  if (!customer?.contact) throw new Error('אין נמען ראשי בתיק.')
  const primary = customer.contact.trim().toLowerCase()
  item.bounced = [...new Set([...(item.bounced ?? []), primary])]
  const mail = item.mails.findLast(mail => mail.direction === 'out' && mail.result === 'sent' && mail.address === primary)
  if (mail) {
    const originalId = mail.id
    mail.id = 'returned:' + originalId
    mail.result = 'bounced'
    const id = issue(item, state.today, 'contact', 'מחבר הדואר דיווח על כתובת שנדחתה.')
    mail.issueId = id
    log(item, state.today, 'bounced:' + originalId, 'נרשם כשל מסירה', 'המערכת מנסה כתובת חלופית מאושרת.', 'מערכת', id)
    if (!sendOrTask(state, item, customer, 'redeliver:' + originalId, mail.subject, mail.body, mail.documents, id)) item.nextContact = ''
  }
  return state
}
