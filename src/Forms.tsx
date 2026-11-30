import { Check, CircleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { addEvent, invoiceView, validDate } from './engine'
import { validateInvoice } from './import'
import type { Contract, Customer, Invoice, State } from './types'
import { Empty, formatDate, Money } from './ui'

export function Modal({ title, close, children, wide = false }: { title: string; close: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className={wide ? 'modal wide' : 'modal'} onCancel={event => { event.preventDefault(); close() }}
    aria-labelledby="dialog-title"><div className="modal-head"><h2 id="dialog-title">{title}</h2>
      <button type="button" className="icon-button" onClick={close} aria-label="סגירה"><X size={20} /></button></div>{children}</dialog>
}

const regions = ['אמריקה', 'אירופה והמזה״ת', 'אסיה־פסיפיק'] as const
const tiers = ['Tier 1', 'Tier 2', 'Tier 3'] as const
const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const number = (data: FormData, name: string) => Number(field(data, name))
const initialId = (prefix: string) => prefix + '-' + crypto.randomUUID().slice(0, 8).toUpperCase()
const existing = <T extends { id: string }>(items: T[], item: T) => items.some(row => row.id === item.id)
  ? items.map(row => row.id === item.id ? item : row) : [...items, item]

type FieldProps = { label: string; name: string; value?: string | number | null; type?: string; required?: boolean;
  min?: string | number; max?: string | number; dir?: 'ltr' | 'rtl' }
function Field({ label, name, value, type = 'text', required, min, max, dir }: FieldProps) {
  return <label className="field"><span>{label}</span><input name={name} defaultValue={value ?? ''} type={type} required={required}
    step={type === 'number' ? '0.01' : undefined} min={min} max={max} dir={dir} /></label>
}
function Choice({ label, name, value, children }: { label: string; name: string; value?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span><select name={name} defaultValue={value}>{children}</select></label>
}
function FormShell({ children, submit, button = 'שמירה', close, pending }: { children: ReactNode; submit: (data: FormData) => Promise<void> | void;
  button?: string; close: () => void; pending: boolean }) {
  const [error, setError] = useState('')
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try { setError(''); await submit(data) } catch (issue) { setError((issue as Error).message) }
  }
  return <form onSubmit={handle}><div className="modal-body">{children}{error && <p className="error" role="alert"><CircleAlert size={16} />{error}</p>}</div>
    <div className="modal-footer"><button type="submit" className="button primary" disabled={pending}><Check size={17} />{button}</button>
      <button type="button" className="button secondary" onClick={close}>ביטול</button></div></form>
}

type Commit = (update: (state: State) => State, success?: string) => Promise<void>
type Base = { state: State; commit: Commit; close: () => void; pending: boolean }

export function CustomerForm({ item, commit, close, pending }: Base & { item?: Customer }) {
  return <FormShell close={close} pending={pending} submit={async data => {
    const name = field(data, 'name')
    if (!name) throw new Error('יש להזין שם לקוח.')
    const companyEvidence = field(data, 'evidence')
    const evidenceSource = field(data, 'source')
    const evidenceDate = field(data, 'evidenceDate')
    if (companyEvidence && (!evidenceSource || !validDate(evidenceDate))) throw new Error('לראיית אמינות נדרשים מקור ותאריך.')
    const row: Customer = { id: item?.id ?? initialId('C'), name,
      initials: name.split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase(),
      tier: field(data, 'tier') as Customer['tier'], region: field(data, 'region') as Customer['region'],
      payer: field(data, 'payer'), contact: field(data, 'contact'), relationship: data.has('relationship'),
      alternateContact: field(data, 'alternateContact'), personalOnly: data.has('personalOnly'),
      accountOwner: field(data, 'accountOwner'), ownerInactive: data.has('ownerInactive'), backupOwner: field(data, 'backupOwner'),
      source: item?.source ?? 'imported', evidence: companyEvidence, evidenceSource, evidenceDate,
    }
    await commit(state => ({ ...state, customers: existing(state.customers, row) }), 'נתוני הלקוח נשמרו')
    close()
  }}>
    <div className="fields-grid"><Field name="name" label="שם לקוח" value={item?.name} required />
      <Field name="payer" label="שם הישות המשלמת" value={item?.payer} />
      <Field name="contact" label="מייל לתשלום" value={item?.contact} type="email" dir="ltr" />
      <Field name="alternateContact" label="מייל חלופי מאושר" value={item?.alternateContact} type="email" dir="ltr" />
      <Choice name="tier" label="חשיבות עסקית (Tier)" value={item?.tier ?? 'Tier 3'}>{tiers.map(tier => <option key={tier}>{tier}</option>)}</Choice>
      <Choice name="region" label="אזור" value={item?.region}>{regions.map(region => <option key={region}>{region}</option>)}</Choice>
    </div><label className="check"><input type="checkbox" name="relationship" defaultChecked={item?.relationship} />מנהל הלקוח נמצא בקשר פעיל</label>
    <label className="check"><input type="checkbox" name="personalOnly" defaultChecked={item?.personalOnly} />המדיניות דורשת פנייה ראשונה אישית</label>
    <div className="fields-grid owners-fields"><Field name="accountOwner" label="מנהל הלקוח (שם)" value={item?.accountOwner} />
      <Field name="backupOwner" label="מחליף מאושר" value={item?.backupOwner} /></div>
    <label className="check"><input type="checkbox" name="ownerInactive" defaultChecked={item?.ownerInactive} />מנהל הלקוח אינו פעיל</label>
    <div className="form-divider" /><label className="field"><span>ראיה לבירור אמינות</span><textarea name="evidence" rows={2} defaultValue={item?.evidence} /></label>
    <div className="fields-grid"><Field name="source" label="מקור הראיה" value={item?.evidenceSource} />
      <Field name="evidenceDate" label="תאריך הראיה" type="date" value={item?.evidenceDate} /></div>
  </FormShell>
}

export function ContractForm({ item, customerId, state, commit, close, pending }: Base & { item?: Contract; customerId: string }) {
  const customer = state.customers.find(row => row.id === customerId)
  return <FormShell close={close} pending={pending} submit={async data => {
    const row: Contract = { id: item?.id ?? (field(data, 'id') || initialId('CT')), customerId, value: number(data, 'value'),
      renewal: field(data, 'renewal'), billingName: field(data, 'billingName'),
      expected: number(data, 'expected'), expectedOn: field(data, 'expectedOn'), purchaseOrder: field(data, 'purchaseOrder') }
    if (!row.billingName || !Number.isFinite(row.value) || row.value < 0 || !Number.isFinite(row.expected) ||
      row.expected < 0 || (row.expected && !validDate(row.expectedOn)) || !validDate(row.renewal)) throw new Error('יש לבדוק את מועדי החוזה ואת סכומי החיוב.')
    await commit(current => {
      if (!item && current.contracts.some(contract => contract.id === row.id)) throw new Error('מזהה חוזה כבר קיים.')
      return { ...current, contracts: existing(current.contracts, row) }
    }, 'נתוני החוזה נשמרו')
    close()
  }}>
    <div className="fields-grid">
      {!item && <Field label="מזהה חוזה (ריק ליצירה אוטומטית)" name="id" dir="ltr" />}
      <Field label="שווי חוזה (USD)" name="value" type="number" min={0} value={item?.value} required />
      <Field label="מועד חידוש" name="renewal" type="date" value={item?.renewal} required />
      <Field label="שם הישות לחיוב" name="billingName" value={item?.billingName ?? customer?.payer} required />
      <Field label="סכום חיוב צפוי (USD)" name="expected" type="number" min={0} value={item?.expected} />
      <Field label="הזמנת רכש מאושרת" name="purchaseOrder" value={item?.purchaseOrder} dir="ltr" />
      <Field label="מועד הפקה מתוכנן" name="expectedOn" type="date" value={item?.expectedOn} />
    </div>
    <p className="form-note">המערכת בודקת חיוב מתוכנן אחד לכל חוזה ומחפשת חשבונית מאותו מועד הפקה.</p>
  </FormShell>
}

export function InvoiceForm({ item, customerId, state, commit, close, pending }: Base & { item?: Invoice; customerId: string }) {
  const contracts = state.contracts.filter(row => row.customerId === customerId)
  const [contractId, setContract] = useState(item?.contractId ?? contracts[0]?.id ?? '')
  const [review, setReview] = useState(item?.reviewed ?? 'open')
  const calculation = item && invoiceView(item, state)
  return <FormShell close={close} pending={pending} submit={async data => {
    const row: Invoice = {
      id: item?.id ?? (field(data, 'id') || initialId('INV')), contractId,
      issued: field(data, 'issued'), due: field(data, 'due'), revisedDue: item?.revisedDue ?? '',
      amount: number(data, 'amount'), credit: number(data, 'credit'), billingName: field(data, 'billingName'),
      reportedBalance: field(data, 'reported') ? number(data, 'reported') : null,
      source: item?.source ?? 'imported', reviewed: review, invalidReason: review === 'invalid' ? field(data, 'reason') : '',
    }
    await commit(current => {
      validateInvoice(row, current)
      if (!item && current.invoices.some(invoice => invoice.id.toLowerCase() === row.id.toLowerCase())) throw new Error('מזהה חשבונית כבר קיים.')
      const assigned = current.receipts.filter(receipt => receipt.verified && receipt.invoiceId === row.id)
      const allocated = assigned.reduce((sum, receipt) => sum + Math.round((receipt.amount - receipt.refunded) * 100), 0)
      if (allocated > Math.round((row.amount - row.credit) * 100) || assigned.some(receipt => receipt.date < row.issued)) {
        throw new Error('השינוי סותר תקבול מאומת שכבר שויך לחשבונית.')
      }
      const next = { ...current, invoices: existing(current.invoices, row) }
      return item ? addEvent(next, { customerId, invoiceId: row.id, type: 'note', text: 'עודכנו פרטי חשבונית' +
        (row.reviewed === 'invalid' ? ' · החיוב נמצא לא תקין: ' + row.invalidReason : ''), targetDate: '', closed: true, simulated: false }) : next
    }, 'החשבונית נשמרה והיתרה חושבה מחדש')
    close()
  }}>
    {calculation && <div className="form-notice"><span>יתרה מחושבת</span><Money value={calculation.balance} />
      {item.revisedDue && <small>פירעון מאושר לאחר דחייה: {formatDate(item.revisedDue)}</small>}</div>}
    <div className="fields-grid">
      {!item && <Field label="מזהה חשבונית (ריק ליצירה אוטומטית)" name="id" dir="ltr" />}
      <label className="field"><span>חוזה</span><select value={contractId} disabled={!!item} onChange={event => setContract(event.target.value)} required>
        {contracts.map(contract => <option key={contract.id}>{contract.id}</option>)}</select></label>
      <Field name="issued" label="תאריך הפקה" type="date" value={item?.issued ?? state.today} required />
      <Field name="due" label="תאריך פירעון מקורי" type="date" value={item?.due ?? state.today} required />
      <Field name="amount" label="סכום (USD)" type="number" min={0.01} value={item?.amount} required />
      <Field name="credit" label="זיכוי מאושר (USD)" type="number" min={0} value={item?.credit ?? 0} />
      <Field name="reported" label="יתרה מדווחת (USD)" type="number" min={0} value={item?.reportedBalance} />
      <Field name="billingName" label="שם הישות בחשבונית" value={item?.billingName ?? contracts.find(row => row.id === contractId)?.billingName} />
      <label className="field"><span>תוצאת בדיקת חיוב</span><select value={review} onChange={event => setReview(event.target.value as Invoice['reviewed'])}>
        <option value="open">טרם נבדקה</option><option value="valid">חיוב תקין</option><option value="invalid">חיוב לא תקין או לא מוצדק</option>
      </select></label>
      {review === 'invalid' && <Field name="reason" label="הסבר להחלטת הבדיקה" value={item?.invalidReason} required />}
    </div>
  </FormShell>
}

export function Glossary({ entries }: { entries: ReadonlyArray<ReadonlyArray<string>> }) {
  const [query, setQuery] = useState('')
  const results = entries.filter(entry => entry.join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="modal-body"><label className="field"><span>חיפוש מונח בעברית או באנגלית</span><input type="search" value={query}
    onChange={event => setQuery(event.target.value)} placeholder="למשל: Aging" /></label>
    <div className="glossary">{results.map(([english, hebrew, definition]) => <article key={english}>
      <strong>{hebrew}</strong><bdi>{english}</bdi><p>{definition}</p></article>)}</div>
    {!results.length && <Empty>אין תוצאות למונח הזה.</Empty>}</div>
}
