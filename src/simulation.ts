import { cloneLedger } from './cloneLedger'
import {team, runShift, nextBusinessDay, type Workforce} from './workforce'
import source from '../simulation/companies/vicarius-demo/company.json' with { type: 'json' }
import scenarioSource from '../simulation/scenarios/catalog.json' with { type: 'json' }
import { runAgentCycle, taskDeadline } from './agent'
import { addBankEntry, receiveMail, setSupportStatus, simulateBounce } from './automation'
import { roleLabels, validatePolicy, type CollectionPolicy, type Role } from './collectionPolicy'
import { cents, invoiceView, shift, validDate } from './engine'
import { owners, type Customer, type Owner, type State } from './types'

export const profiles = ['small', 'standard', 'stress'] as const
export type Profile = typeof profiles[number]
const behaviors = ['promise','pay', 'docs', 'partial', 'missed', 'billing', 'service', 'plan', 'bounce', 'silence', 'deferral', 'claim', 'ineffective', 'ambiguous'] as const
type Behavior = typeof behaviors[number]
type Scenario = { id: string; title: string; behaviors: Behavior[] }
export const simulationScenarios = scenarioSource as Scenario[]
type Fixture = {
  version: 1; id: string; name: string; currency: 'USD'; asOf: string; seed: number;
  profiles: Record<Profile, number>; prefixes: string[]; sectors: string[];
  employees: { name: string; owner: Owner | 'הנהלה'; role: Role }[]; policy: CollectionPolicy;
}
type EventKind = 'reply' | 'payment' | 'deposit' | 'support' | 'bounce' | 'escalation'
type SimEvent = { id: string; caseId: string; date: string; kind: EventKind; amount?: number; detail?: string; failed?: boolean; skipped?: boolean }
export type Simulation = {
  fixture: Fixture; runId?: string; profile: Profile; scenario: string; running: boolean;
  team?:Workforce; roster: Record<string, Behavior>; queued: SimEvent[]; journal: SimEvent[];
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const label = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 60
const list = (value: unknown): value is string[] => Array.isArray(value) && value.length >= 4 && value.length <= 30 && value.every(label)
const integer = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

export function validateFixture(input: unknown): Fixture {
  const data = record(input)
  const scales = record(data.profiles)
  const policy = record(data.policy)
  if (data.version !== 1 || data.id !== 'vicarius-demo' || data.name !== 'Vicarius' || data.currency !== 'USD' ||
      typeof data.asOf !== 'string' || !/^20[2-9]\d-\d\d-\d\d$/.test(data.asOf) || !validDate(data.asOf) ||
      !integer(data.seed, 1, 2147483646) || !integer(scales.small, 12, 30) || !integer(scales.standard, 84, 120) ||
      !integer(scales.stress, 150, 250) || !list(data.prefixes) || !list(data.sectors) ||
      !Array.isArray(data.employees) || data.employees.length < 6 || data.employees.length > 30 ||
      !data.employees.every(entry => {
        const person = record(entry)
        return label(person.name) && typeof person.role === 'string' && Object.hasOwn(roleLabels, person.role) &&
          (person.owner === 'הנהלה' || owners.includes(person.owner as Owner))
      }) || ![...owners, 'הנהלה'].every(owner => data.employees instanceof Array && data.employees.some(entry => record(entry).owner === owner))) {
    throw new Error('מבנה קובץ החברה אינו תקין. יש לערוך עותק לפי תבנית הסימולציה ולהשתמש בנתונים סינתטיים בלבד.')
  }
  const normalized = {
    reminderDays: policy.reminderDays, maxReminders: policy.maxReminders,
    preDueDays: policy.preDueDays, materialApprovalAmount: policy.materialApprovalAmount, adaptiveGraceDays: policy.adaptiveGraceDays,
  } as CollectionPolicy
  return {
    version: 1, id: 'vicarius-demo', name: 'Vicarius', currency: 'USD', asOf: data.asOf, seed: data.seed,
    profiles: { small: scales.small, standard: scales.standard, stress: scales.stress },
    prefixes: [...data.prefixes], sectors: [...data.sectors],
    employees: data.employees.map(({ name, owner, role }) => ({ name, owner, role })),
    policy: validatePolicy(normalized),
  }
}
export const defaultFixture = () => validateFixture(source)

export function createSimulation(profile: Profile, scenarioId: string, fixture = defaultFixture()): State {
  fixture = validateFixture(fixture)
  const scenario = simulationScenarios.find(item => item.id === scenarioId)
  if (!scenario || !profiles.includes(profile) || !scenario.behaviors.length || scenario.behaviors.some(value => !behaviors.includes(value))) {
    throw new Error('התרחיש או גודל תיק הלקוחות אינם זמינים.')
  }
  const today = fixture.asOf
  const state: State = {
    version: 1, today, scenario: 'simulation:' + scenarioId, auto: true, customers: [], contracts: [], invoices: [], receipts: [],
    events: [], decisions: {}, collectionPolicy: fixture.policy, workflow: {
      cases: {}, bank: [], documents: {}, finance: {}, support: {}, processedLegacy: true,
    }, simulation: { fixture, profile, scenario: scenarioId, running: false, roster: {}, queued: [], journal: [] },
  }
  let seed = fixture.seed
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % limit
  }
  const seller = fixture.employees.find(item => item.owner === 'מנהל הלקוח')?.name
  const regions: Customer['region'][] = ['אמריקה', 'אירופה והמזה״ת', 'אסיה־פסיפיק']
  for (let index = 0; index < fixture.profiles[profile]; index++) {
    const number = String(index + 1).padStart(3, '0')
    const prefix = fixture.prefixes[index % fixture.prefixes.length]
    const industry = fixture.sectors[Math.floor(index / fixture.prefixes.length) % fixture.sectors.length]
    const name = prefix + ' ' + industry + ' ' + number
    const customer: Customer = {
      id: 'SIM-C-' + number, name, initials: prefix[0] + industry[0], region: regions[index % regions.length],
      tier: index % 7 === 0 && index >= scenario.behaviors.length ? 'Tier 1' : index % 3 ? 'Tier 2' : 'Tier 3',
      payer: name, contact: 'payments@ar-' + number + '.example', alternateContact: 'billing@ar-' + number + '.example',
      relationship: false, accountOwner: seller, industry, source: 'demo', evidence: '', evidenceSource: '', evidenceDate: '',
    }
    const terms = [30, 45, 60][index % 3]
    const installment = (12 + random(399)) * 100
    const renewal = shift(today, 15 + random(320))
    const contractId = 'SIM-CT-' + number
    state.customers.push(customer)
    state.contracts.push({ id: contractId, customerId: customer.id, value: installment * 6, renewal,
      billingName: name, expected: 0, expectedOn: '', purchaseOrder: 'PO-SIM-' + number, terms })
    for (let position = 0; position < 6; position++) {
      const id = 'SIM-INV-' + number + '-' + (position + 1)
      const age = position < 4 ? 345 - position * 78 - random(22) : position === 4 ? terms + index % 105 : Math.max(1, terms + (index < scenario.behaviors.length ? 6 : random(71) - 43))
      const issued = shift(today, -age)
      const due = shift(issued, terms)
      const credit = position < 4 && (index + position) % 11 === 0 ? 100 : 0
      const materialPlan = scenarioId === 'learning' && position === 5 && scenario.behaviors[index] === 'plan'
      const amount = installment + (position % 3) * 125 + (materialPlan ? fixture.policy.materialApprovalAmount : 0)
      const paid = position < 4 || (position === 4 && index < scenario.behaviors.length) ? amount - credit : position === 4 && index % 4 === 0 ? Math.floor(amount * 0.45) : 0
      state.invoices.push({ id, contractId, issued, due, amount, reportedBalance: amount - credit - paid,
        billingName: name, credit, revisedDue: '', source: 'demo', reviewed: 'valid', invalidReason: '' })
      if (position === 5 && index < scenario.behaviors.length) state.simulation!.roster[id] = scenario.behaviors[index]
      if(scenarioId==='company'&&position>=4&&!paid&&!state.simulation!.roster[id])state.simulation!.roster[id]=scenario.behaviors[random(scenario.behaviors.length)]
      if (!paid) continue
      const date = shift(issued, Math.min(age, terms + random(39) - 12))
      const receipt = { id: 'SIM-R-' + id, contractId, invoiceId: id, date, amount: paid, verified: true, refunded: 0 }
      state.receipts.push(receipt)
      state.workflow!.bank.push({ id: 'SIM-B-' + id, reference: 'HIST-' + number + '-' + position, date, payer: name, amount: paid,
        currency: 'USD', status: 'verified', allocations: [{ invoiceId: id, amount: paid }], sent: true, legacyReceiptId: receipt.id })
    }
  }
  if(scenarioId==='company')state.simulation!.team=team(state)
  return state
}

export const simulationEventLabels: Record<EventKind, string> = {
  reply: 'התקבלה תשובת לקוח', payment: 'הלקוח שלח אסמכתה', deposit: 'נקלטה תנועת בנק', support: 'התקבל עדכון מתמיכה',
  bounce: 'המייל חזר', escalation: 'משימה באיחור הועברה למעקב מנהלים',
}

function queueResponses(state: State) {
  const runtime = state.simulation!
  const known = new Set([...runtime.queued, ...runtime.journal].map(event => event.id))
  const enqueue = (caseId: string, key: string, date: string, kind: EventKind, detail?: string) => {
    const id = caseId + ':' + key
    if (!known.has(id)) runtime.queued.push({ id, caseId, date, kind, detail })
  }
  for (const item of Object.values(state.workflow?.cases ?? {})) {
    if (item.task && item.task.kind !== 'payment' && taskDeadline(item) < state.today && !item.taskRoute?.escalation) {
      enqueue(item.id, 'late:' + item.task.issueId, shift(state.today, 1), 'escalation', item.task.id)
    }
    const behavior = runtime.roster[item.id]
    if (!behavior || item.status === 'complete') continue
    const outgoing = item.mails.find(mail => mail.direction === 'out' && mail.result === 'sent')
    if (!outgoing) continue
    const w=runtime.team
    const wallet=w?.wallets[item.customerId]
    if(w&&(!wallet||w.manual===item.customerId||w.disabled.includes(item.customerId)))continue
    let next=shift(state.today,wallet?.delay??1)
    if(w&&[0,6].includes(new Date(next).getUTCDay()))next=nextBusinessDay(next)
    if(wallet?.phone&&!w?.log.some(m=>m.id==='call:'+item.id)&&!item.mails.some(m=>m.direction==='in'))continue
    const promiseDate = shift(state.today, 5)
    if(behavior==='promise'){
      enqueue(item.id,'customer',next,'reply','We promise to pay on '+shift(next,5)+'.')
      if(item.promise&&!item.hold)enqueue(item.id,'kept',shift(item.promise,-2),'payment')
    }
    if (behavior === 'pay' || behavior === 'partial' || behavior === 'ambiguous') enqueue(item.id, 'customer', next, 'payment', behavior)
    if (behavior === 'ineffective' && item.mails.some(mail => mail.direction === 'out' && mail.result === 'sent' && mail.strategy?.kind === 'clarify')) {
      enqueue(item.id, 'after-clarification', next, 'payment')
    }
    if (behavior === 'docs') {
      enqueue(item.id, 'customer', next, 'reply', 'Could you send a copy of the invoice?')
      if (item.mails.some(mail => mail.direction === 'out' && mail.result === 'sent' && mail.id.startsWith('reply:' + item.id + ':customer') && mail.documents.some(id => state.workflow?.documents[id]?.kind === 'חשבונית'))) {
        enqueue(item.id, 'after-document', next, 'payment')
      }
    }
    if (behavior === 'claim') {
      enqueue(item.id, 'customer', next, 'reply', 'כבר שילמנו בהעברה בנקאית.')
      if (item.issues.some(issue => issue.kind === 'payment') && item.mails.filter(mail => mail.direction === 'out').length > 1) {
        enqueue(item.id, 'after-proof-request', next, 'payment')
      }
    }
    if (behavior === 'billing') enqueue(item.id, 'customer', next, 'reply', 'I dispute this incorrect invoice. Please confirm the line-item price.')
    if (behavior === 'service') {
      enqueue(item.id, 'customer', next, 'reply', 'אנחנו מעכבים תשלום בגלל תקלה בשירות.')
      if (!w&&item.task?.kind === 'service') enqueue(item.id, 'support', shift(state.today, 5), 'support')
    }
    if (behavior === 'missed') enqueue(item.id, 'customer', next, 'reply', 'We promise to pay on ' + promiseDate + '.')
    if (behavior === 'plan') enqueue(item.id, 'customer', next, 'reply', 'We need a payment plan in two installments.')
    if (behavior === 'deferral') enqueue(item.id, 'customer', next, 'reply', 'מבקשים לדחות את התשלום עד ' + shift(state.today, 25))
    if (behavior === 'bounce') enqueue(item.id, 'customer', next, 'bounce')
  }
}

function applyEvent(state: State, event: SimEvent): State {
  const item = state.workflow?.cases[event.caseId]
  if (!item || item.status === 'complete') return state
  const customer = state.customers.find(entry => entry.id === item.customerId)!
  const invoice = state.invoices.find(entry => entry.id === item.invoiceId)
  const reference = 'TX-' + event.caseId.replace('SIM-INV-', '').replace('-', '') + '91'
  if (event.kind === 'bounce') return simulateBounce(state, item.id)
  if (event.kind === 'support') return setSupportStatus(state, item.id, true)
  if (event.kind === 'escalation') {
    if (!item.task || item.task.id !== event.detail) return state
    item.taskRoute = { issueId: item.task.issueId, owner: item.task.owner, assignee: item.task.assignee,
      deadline: taskDeadline(item), escalation: true }
    item.steps.push({ id: event.id, date: state.today, actor: 'מערכת', title: simulationEventLabels.escalation,
      detail: item.task.owner + ' · ' + item.task.request, issueId: item.task.issueId })
    return state
  }
  if (event.kind === 'deposit') return addBankEntry(state, {
    id: event.id, date: state.today, reference, payer: event.detail === 'ambiguous' ? 'Synthetic shared payer' : customer.payer, amount: event.amount!, currency: 'USD',
    allocations: [{ invoiceId: invoice!.id, amount: event.amount! }],
  })
  if (event.kind === 'reply') return receiveMail(state, item.id, {
    id: event.id, address: customer.contact, subject: 'Re: ' + item.invoiceId, body: event.detail!,
  })
  const balance = invoice ? invoiceView(invoice, state).balance : 0
  const wallet=state.simulation?.team?.wallets[item.customerId]
  const amount = Math.min(wallet?.cash??balance,event.detail === 'partial' ? Math.floor(cents(balance) / 2) / 100 : balance)
  if(wallet&&amount<=0)return receiveMail(state,item.id,{id:event.id,address:customer.contact,subject:'Re: '+item.invoiceId,body:'We need a payment plan in two installments.'})
  if (!amount) return state
  const updated = receiveMail(state, item.id, {
    id: event.id, address: customer.contact, subject: 'Re: ' + item.invoiceId,
    body: 'Payment sent. Reference ' + reference + ' USD ' + amount + '.',
    documentReference: reference,
    attachment: { name: reference + '.txt', blob: new Blob(['Synthetic remittance advice\nInvoice: ' + item.invoiceId + '\nReference: ' + reference + '\nUSD ' + amount], { type: 'text/plain' }) },
  })
  if(wallet)updated.simulation!.team!.wallets[item.customerId].cash=(cents(wallet.cash)-cents(amount))/100
  event.amount=amount
  updated.simulation!.queued.push({ id: item.id + ':deposit', caseId: item.id, kind: 'deposit', date: shift(state.today, 2), amount, ...(event.detail === 'ambiguous' ? { detail: 'ambiguous' } : {}) })
  return updated
}

export function simulate(prior: State, target = prior.today): State {
  if (!prior.simulation || !validDate(target) || target < prior.today || target > shift(prior.today, 31)) {
    throw new Error('יש לבחור תאריך בטווח של 31 ימים משעון הסימולציה.')
  }
  let state = cloneLedger(prior)
  do {
    if (state.today < target) {
      state.today = shift(state.today, 1)
      if(state.simulation?.team)state.simulation.team.hour=9
    }
    const runtime = state.simulation!
    const due = runtime.queued.filter(event => event.date <= state.today).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    runtime.queued = runtime.queued.filter(event => event.date > state.today)
    for (const event of due) {
      try {
        const item = state.workflow?.cases[event.caseId]
        const team=state.simulation!.team
        if(item&&team&&['reply','payment','bounce'].includes(event.kind)&& (team.manual===item.customerId||team.disabled.includes(item.customerId))){
          state.simulation!.queued.push(event);continue
        }
        const skipped = !item || item.status === 'complete' || (event.kind === 'escalation' && item.task?.id !== event.detail)
        if (!skipped) state = applyEvent(state, event)
        state.simulation!.journal.push(skipped ? { ...event, skipped } : event)
      } catch (error) {
        state.simulation!.journal.push({ ...event, detail: error instanceof Error ? error.message : 'שגיאה בעיבוד האירוע', failed: true })
      }
    }
    state = runAgentCycle(state)
    if(state.simulation?.team)state=runShift(state)
    queueResponses(state)
  } while (state.today < target)
  return state
}

export function intervene(prior:State,id:string,kind:'reply'|'payment'|'partial',body:string){
 const s=cloneLedger(prior), runtime=s.simulation, item=s.workflow?.cases[id]
 if(!runtime?.team||!item||item.status==='complete'||runtime.team.manual!==item.customerId) throw Error('יש לבחור לקוח ותיק פעיל')
 if(kind==='reply'&&(!body.trim()||body.length>1000))throw Error('נדרש תוכן להודעה')
 if(item.paymentReported||item.status==='bank'||runtime.queued.some(e=>e.caseId===id&&e.kind==='deposit'))throw Error('העברה קיימת בבדיקה')
 const event:SimEvent={caseId:id,id:id+':manual:'+runtime.journal.length,date:s.today,kind:kind==='reply'?'reply':'payment',detail:kind==='reply'?body.trim():kind}
 runtime.queued=runtime.queued.filter(e=>e.caseId!==id||!['payment','reply','bounce'].includes(e.kind))
 runtime.roster[id]='silence'
 const updated=applyEvent(s,event)
 updated.simulation!.journal.push(event)
 return updated
}
