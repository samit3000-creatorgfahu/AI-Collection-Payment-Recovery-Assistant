import { FileUp, Landmark, Plus, UserRoundPlus } from './SignalIcon'
import { useState, type FormEvent } from 'react'
import type { InvoiceIntake } from './intake'
import type { Customer, State } from './types'

export function IntakeForm({ state, submit, customer, bank, csv, close, pending, checking }: {
  state: State; submit: (data: InvoiceIntake) => Promise<void>; customer: () => void;
  bank: () => void; csv: () => void; close: () => void; pending: boolean; checking: boolean
}) {
  const [customerId, setCustomerId] = useState('')
  const [contractId, setContractId] = useState('')
  const [error, setError] = useState('')
  const customers = [...state.customers].sort((a, b) => a.name.localeCompare(b.name))
  const contracts = state.contracts.filter(contract => contract.customerId === customerId)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const get = (name: string) => String(data.get(name) ?? '').trim()
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase()
    setError('')
    try {
      await submit({
        customer: customerId ? { existing: customerId } : {
          id: 'C-' + suffix, name: get('business'), payer: get('payer'), contact: get('contact'),
          tier: get('tier') as Customer['tier'], region: get('region') as Customer['region'],
        },
        contract: contractId ? { existing: contractId } : { id: 'CT-' + suffix },
        invoice: { id: get('number') || 'INV-' + suffix, amount: Number(get('amount')), issued: get('issued'), due: get('due') },
      })
    } catch (error) {
      setError((error as Error).message)
    }
  }

  return <form onSubmit={save}>
    <div className="modal-body">
      <div className="inline-actions intake-shortcuts" aria-label="פעולות הזנה נוספות">
        <button type="button" className="button secondary" onClick={customer}><UserRoundPlus size={16} />לקוח בלבד</button>
        <button type="button" className="button secondary" onClick={bank}><Landmark size={16} />תנועת בנק</button>
        <button type="button" className="button secondary" onClick={csv}><FileUp size={16} />ייבוא CSV</button>
      </div>
      {checking && <p className="callout">ההזנה נשמרת בסביבת הבדיקה עד החזרה לנתוני העבודה.</p>}
      <fieldset className="intake-section"><legend>לקוח וחוזה</legend>
        <div className="fields-grid">
          <label className="field"><span>לקוח לחשבונית</span><select value={customerId} onChange={event => {
            setCustomerId(event.target.value)
            setContractId('')
          }}><option value="">פתיחת לקוח חדש</option>{customers.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          {customerId && <label className="field"><span>חוזה לחשבונית</span><select value={contractId}
            onChange={event => setContractId(event.target.value)}>
            <option value="">פתיחת חוזה חדש</option>{contracts.map(row => <option value={row.id} key={row.id}>{row.id} · {row.billingName}</option>)}
          </select></label>}
          {!customerId && <>
            <label className="field"><span>שם העסק</span><input name="business" autoComplete="organization" required /></label>
            <label className="field"><span>ישות משלמת (אם שונה מהעסק)</span><input name="payer" /></label>
            <label className="field"><span>מייל איש הקשר לגבייה</span><input name="contact" type="email" dir="ltr" /></label>
            <label className="field"><span>חשיבות עסקית</span><select name="tier" defaultValue="Tier 3"><option>Tier 1</option><option>Tier 2</option><option>Tier 3</option></select></label>
            <label className="field"><span>אזור</span><select name="region" defaultValue="אירופה והמזה״ת"><option>אמריקה</option><option>אירופה והמזה״ת</option><option>אסיה־פסיפיק</option></select></label>
          </>}
        </div>
      </fieldset>
      <fieldset className="intake-section"><legend>פרטי חשבונית</legend>
        <div className="fields-grid">
          <label className="field"><span>מספר חשבונית</span><input name="number" dir="ltr" placeholder="נוצר אוטומטית אם נשאר ריק" /></label>
          <label className="field"><span>סכום החשבונית (USD)</span><input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label className="field"><span>תאריך הפקה</span><input name="issued" type="date" defaultValue={state.today} required /></label>
          <label className="field"><span>מועד פירעון</span><input name="due" type="date" defaultValue={state.today} required /></label>
        </div>
      </fieldset>
      <p className="form-note">אפשר להזין חשבונית ראשונה לעסק חדש בטופס אחד. חשבונית שהגיעה לפירעון נכנסת לתור הגבייה.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <div className="modal-footer"><button className="button primary" disabled={pending}><Plus size={16} />שמירת חשבונית</button>
      <button type="button" className="button secondary" onClick={close}>ביטול</button></div>
  </form>
}
