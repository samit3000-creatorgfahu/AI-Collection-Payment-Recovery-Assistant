import { ArrowLeft, CalendarClock, Check, Download, FileUp, FlaskConical, Plus, RotateCcw, Search, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { scenarios } from './data'
import { shift } from './engine'
import { csvTemplate, reviewCsv } from './import'
import type { Invoice, State } from './types'
import { CustomerLink, Empty, formatDate, Header, SectionTitle } from './ui'

export function DataPage({ state, loadScenario, reset, onDate, toggleAuto, onCustomer, addCustomer, importInvoices, bank, onIntake, onChecks, checking }: {
  checking: boolean; state: State; loadScenario: (id: string, focus?: string) => void; reset: () => void; onDate: (date: string) => Promise<void>;
  toggleAuto: () => Promise<void>; onCustomer: (id: string) => void; addCustomer: () => void
  importInvoices: (items: Invoice[]) => Promise<void>; bank: ReactNode; onIntake: () => void; onChecks: () => void
}) {
  const [query, setQuery] = useState('')
  const [date, setDate] = useState(state.today)
  const [clockError, setClockError] = useState('')
  const [csv, setCsv] = useState<{ name: string; text: string }>()
  const [csvError, setCsvError] = useState('')
  const [busy, setBusy] = useState(false)
  let result: ReturnType<typeof reviewCsv> | undefined
  let parsingError = ''
  if (csv) {
    try { result = reviewCsv(csv.text, state) } catch (error) { parsingError = (error as Error).message }
  }
  const go = async (nextDate: string) => {
    try { setClockError(''); await onDate(nextDate); setDate(nextDate) } catch (error) { setClockError((error as Error).message) }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', csvTemplate], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'voyager-invoices-template.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const customers = state.customers.filter(customer => customer.name.toLowerCase().includes(query.trim().toLowerCase()) ||
    customer.id.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <Header title="נתונים ותרחישים" subtitle="מקורות החשבוניות ורשומות הלקוחות הזמינות לצוות הכספים">
      {!checking && <button className="button secondary" onClick={onChecks}><FlaskConical size={16} />סביבת בדיקה</button>}
      {checking && <button className="button primary" onClick={onIntake}><Plus size={16} />הזנת נתונים</button>}
    </Header>
    {!checking && <div className="callout"><strong>מקור הנתונים</strong><p>הרשומות נטענות ממאגר מקומי ומקבצים שנקלטו. טרם הוגדר חיבור למערכת המקור של החברה.</p>
      <p>בסביבת הבדיקה אפשר לבדוק תגובות לקוח, אימות העברות וקליטת חשבוניות בלי לשנות את נתוני העבודה.</p></div>}
    <div className="data-layout"><section className="card detail-card"><SectionTitle title="תאריך העבודה" subtitle={`תאריך נוכחי · ${formatDate(state.today)}`}><CalendarClock className="section-icon" size={20} /></SectionTitle>
      <div className="clock-controls"><label className="field"><span>תאריך להמשך</span><input type="date" min={state.today} value={date} onChange={event => setDate(event.target.value)} /></label>
        <button className="button primary" onClick={() => void go(date)}>הרצת בדיקה</button>
        <button className="button secondary" onClick={() => void go(shift(state.today, 1))}>יום קדימה</button></div>
      <label className="check"><input type="checkbox" checked={state.auto} onChange={() => { void toggleAuto().catch(error => setClockError(error.message)) }} />מנוע גבייה אוטומטי</label>
      {clockError && <p className="error" role="alert">{clockError}</p>}
    </section><section id="invoice-import" className="card detail-card import-card"><SectionTitle title="ייבוא חשבוניות CSV" subtitle="בדיקת פורמט, חוזים קיימים ומזהים כפולים"><FileUp className="section-icon" size={20} /></SectionTitle>
      <div className="inline-actions">
        <label className="button primary file-button"><FileUp size={16} />בחירת קובץ<input aria-label="בחירת קובץ CSV" type="file" accept=".csv,text/csv" onChange={async event => {
          const file = event.target.files?.[0]
          setCsvError(''); setCsv(undefined)
          if (!file) return
          try {
            if (file.size > 2000000) throw new Error('בחרו קובץ קטן מ־2MB.')
            setCsv({ name: file.name, text: await file.text() })
          } catch (error) { setCsvError((error as Error).message) }
        }} /></label>
        <button className="button secondary" onClick={download}><Download size={16} />תבנית CSV</button>
      </div>
      {(parsingError || csvError) && <p className="error" role="alert">{parsingError || csvError}</p>}
      {result && csv && <div className="csv-review"><strong><bdi>{csv.name}</bdi></strong><span>{result.invoices.length} רשומות תקינות · {result.errors.length} שגיאות</span>
        {result.errors.length > 0 && <ul className="errors-list">{result.errors.map(error => <li key={error}>{error}</li>)}</ul>}
        <button className="button secondary" disabled={busy || result.errors.length > 0 || !result.invoices.length} onClick={async () => {
          setBusy(true)
          try { await importInvoices(result!.invoices); setCsv(undefined) } catch (error) { setCsvError((error as Error).message) }
          finally { setBusy(false) }
        }}><Check size={16} />אישור קליטה</button></div>}
      <p className="form-note">הקבצים נקראים בדפדפן. נתונים שנטענו מסומנים כייבוא מקומי, בלי אימות מול החברה.</p>
    </section></div>
    {bank}
    <section className="card detail-card scenarios"><SectionTitle title="תרחישים זמינים" subtitle="טעינת תרחיש מחליפה את סביבת העבודה המקומית">
      <button className="button secondary" onClick={reset}><RotateCcw size={16} />איפוס נתוני התרחיש</button></SectionTitle>
      <div className="scenario-grid">{scenarios.map(item => <button className="scenario" key={item.id}
        onClick={() => loadScenario(item.id, 'focus' in item ? item.focus : undefined)}>
        <span><strong>{item.title}</strong>{state.scenario === item.id && <small className="pill low">פעיל</small>}</span>
        <p>{item.detail}</p><ArrowLeft size={16} /></button>)}</div>
    </section>
    <section className="card detail-card"><SectionTitle title="לקוחות ונתוני חשבון" subtitle="פתיחת תיק לצפייה בחשבוניות, חוזים ותקבולים">
      {checking && <button className="button primary" onClick={addCustomer}><Plus size={17} />לקוח חדש</button>}</SectionTitle>
      <label className="search data-search"><Search size={17} /><input aria-label="חיפוש לקוח בנתונים" value={query} onChange={event => setQuery(event.target.value)} placeholder="חיפוש לקוח לפי שם או מזהה" /></label>
      <div className="directory">{customers.map(customer => <div key={customer.id}><CustomerLink name={customer.name} initials={customer.initials}
        index={state.customers.indexOf(customer)} onClick={() => onCustomer(customer.id)} /><span className="pill muted" dir="ltr">{customer.tier}</span></div>)}</div>
      {!customers.length && <Empty>אין לקוחות התואמים לחיפוש.</Empty>}
    </section>
  </>
}
