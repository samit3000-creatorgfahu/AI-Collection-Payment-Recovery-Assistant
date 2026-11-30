import { CalendarDays, ClipboardList, Filter as FilterIcon, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import type { Filter } from './Dashboard'
import { CaseTable, casesOf } from './Collection'
import { caseLabels } from './automationTypes'
import { analyze, daysBetween } from './engine'
import { Avatar, Breadcrumb, CustomerLink, Empty, formatDate, Header, Money, RiskBadge, SectionTitle } from './ui'
import { owners, type Contract, type Customer, type Invoice, type State } from './types'

type Analysis = ReturnType<typeof analyze>
export const sections: Partial<Record<Filter, string>> = { all: 'כל אירועי הגבייה', exceptions: 'נדרש טיפול מהצוות', complete: 'היסטוריית אירועים', pending: 'יתרות פתוחות', late: 'חשבוניות באיחור',
  risk: 'לקוחות בסיכון', renewals: 'חידושי חוזים' }

export function InvoiceTable({ rows, analysis, open }: { rows: Analysis['invoices'], analysis: Analysis,
  open: (invoice: Invoice, customerId: string) => void }) {
  if (!rows.length) return <Empty>אין חשבוניות להצגה.</Empty>
  return <div className="table-scroll"><table className="data-table"><thead><tr>
    <th>חשבונית</th><th>לקוח</th><th>פירעון</th><th>יתרה</th><th>פיגור</th><th>מקור</th><th><span className="sr-only">עריכה</span></th>
  </tr></thead><tbody>{rows.map(row => {
    const customer = analysis.cards.find(card => card.contracts.some(contract => contract.id === row.invoice.contractId))?.customer
    if (!customer) return null
    return <tr key={row.invoice.id}><td><bdi className="table-id">{row.invoice.id}</bdi>{row.invoice.reviewed === 'invalid' && <small className="table-sub">נמצאה לא תקינה</small>}</td>
      <td><bdi>{customer.name}</bdi></td><td>{formatDate(row.due)}</td><td><Money value={row.balance} /></td><td>{row.overdue ? row.overdue + ' ימים' : '—'}</td>
      <td><span className={'pill ' + (row.invoice.source === 'demo' ? 'muted' : 'blue')}>{row.invoice.source === 'demo' ? 'רשומת מערכת' : 'ייבוא מקומי'}</span></td>
      <td><button className="link" onClick={() => open(row.invoice, customer.id)}>לפרטי החשבונית</button></td></tr>
  })}</tbody></table></div>
}

export function Work({ state, analysis, filter, setFilter, onCustomer, onCase, onInvoice }: { state: State; analysis: Analysis; filter: Filter;
  setFilter: (filter: Filter) => void; onCustomer: (id: string) => void; onCase: (id: string) => void;
  onInvoice: (invoice: Invoice, customerId: string) => void }) {
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('')
  const [risk, setRisk] = useState('')
  const [owner, setOwner] = useState('')
  const allMatches = analysis.cards.filter(card => (!region || card.customer.region === region) && (!risk || card.risk === risk))
  const match = (value: string) => !query.trim() || value.toLowerCase().includes(query.trim().toLowerCase())
  const ids = new Set(allMatches.map(card => card.customer.id))
  const matches = (id: string, term = '') => ids.has(id) &&
    match(allMatches.find(card => card.customer.id === id)?.customer.name + ' ' + term)
  const invoiceMatches = (row: Analysis['invoices'][number]) => {
    const card = allMatches.find(item => item.contracts.some(contract => contract.id === row.invoice.contractId))
    return card && matches(card.customer.id, row.invoice.id)
  }
  const actionView = filter === 'all' || filter === 'exceptions' || Object.hasOwn(caseLabels, filter)
  const records = casesOf(state).filter(item => matches(item.customerId, [item.invoiceId, item.next, ...item.issues.map(issue => issue.title)].join(' ')) &&
    (!owner || item.task?.owner === owner) && (filter === 'all' ||
      (filter === 'exceptions' ? item.status === 'human' || item.status === 'bank' : item.status === filter)))
  return <>
    <Header title="אירועי גבייה" subtitle="מעקב אחר החשבוניות, התשובות מהלקוחות והפעולות שצוות הכספים צריך להשלים." />
    <div className="tabs" aria-label="תצוגת אירועי גבייה">{Object.entries(sections).map(([key, label]) =>
      <button key={key} aria-pressed={filter === key} onClick={() => { setOwner(''); setFilter(key as Filter) }}>{label}</button>)}</div>
    <section className="card work-card">
      <div className="filters">
        <label className="search"><Search size={17} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="חיפוש לקוח, חשבונית או פעולה" aria-label="חיפוש באירועי גבייה" /></label>
        <span className="filter-icon"><FilterIcon size={16} />סינון</span>
        <select aria-label="סינון לפי אזור" value={region} onChange={event => setRegion(event.target.value)}><option value="">כל האזורים</option><option>אמריקה</option><option>אירופה והמזה״ת</option><option>אסיה־פסיפיק</option></select>
        <select aria-label="סינון לפי סיכון" value={risk} onChange={event => setRisk(event.target.value)}><option value="">כל רמות הסיכון</option><option>גבוה</option><option>בינוני</option><option>נמוך</option><option>מידע חלקי</option></select>
        {actionView && <select aria-label="סינון לפי אחראי" value={owner} onChange={event => setOwner(event.target.value)}><option value="">כל האחראים</option>{owners.map(item => <option key={item}>{item}</option>)}</select>}
        {actionView && <select aria-label="סינון לפי סטטוס" value={filter} onChange={event => setFilter(event.target.value as Filter)}>
          <option value="exceptions">טיפול מהצוות ואימות בבנק</option><option value="all">כל המצבים</option>
          {Object.entries(caseLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>}
      </div>
      {actionView && <CaseTable state={state} cases={records} open={onCase} />}
      {(filter === 'pending' || filter === 'late') && <InvoiceTable rows={(filter === 'late' ? analysis.late :
        analysis.invoices.filter(row => row.balance > 0 && row.invoice.reviewed !== 'invalid')).filter(invoiceMatches)} analysis={analysis} open={onInvoice} />}
      {filter === 'risk' && <div className="table-scroll"><table className="data-table"><thead><tr>
        <th>לקוח</th><th>סיכון לתשלום</th><th>חשיבות</th><th>שווי חוזה</th><th>יתרה פתוחה</th><th>ראיה</th>
      </tr></thead><tbody>{analysis.flagged.filter(card => matches(card.customer.id)).sort((a, b) =>
        Number(b.risk === 'גבוה') - Number(a.risk === 'גבוה') || b.balance - a.balance).map((card, index) =>
        <tr key={card.customer.id}><td><CustomerLink name={card.customer.name} initials={card.customer.initials} index={index} onClick={() => onCustomer(card.customer.id)} /></td>
          <td><RiskBadge risk={card.risk} /></td><td><bdi>{card.customer.tier}</bdi></td><td><Money value={card.contractValue} /></td>
          <td><Money value={card.balance} /></td><td>{card.reasons[0] || '—'}</td></tr>)}</tbody></table>
          {!analysis.flagged.some(card => matches(card.customer.id)) && <Empty>אין לקוחות בסיכון התואמים לסינון.</Empty>}</div>}
      {filter === 'renewals' && <div className="table-scroll"><table className="data-table"><thead><tr><th>לקוח</th><th>חוזה</th><th>תאריך חידוש</th><th>זמן עד החידוש</th><th>שווי חוזה</th><th>יתרה פתוחה</th></tr></thead>
        <tbody>{analysis.renewals.filter(contract => matches(contract.customerId, contract.id)).sort((a, b) => a.renewal.localeCompare(b.renewal)).map(contract => {
          const card = analysis.cards.find(item => item.customer.id === contract.customerId)!
          const remaining = daysBetween(state.today, contract.renewal)
          return <tr key={contract.id}><td><CustomerLink name={card.customer.name} initials={card.customer.initials}
            index={analysis.cards.indexOf(card)} onClick={() => onCustomer(card.customer.id)} /></td><td><bdi>{contract.id}</bdi></td>
            <td>{formatDate(contract.renewal)}</td><td><span className={'pill ' + (remaining <= 30 ? 'high' : remaining <= 60 ? 'medium' : 'muted')}>
              {remaining === 0 ? 'היום' : remaining === 1 ? 'מחר' : `${remaining} ימים`}</span></td><td><Money value={contract.value} /></td><td><Money value={card.balance} /></td></tr>
        })}</tbody></table>{!analysis.renewals.some(contract => matches(contract.customerId, contract.id)) && <Empty>אין חידושים התואמים לסינון.</Empty>}</div>}
    </section>
  </>
}

export function CustomerCase({ id, state, analysis, back, onCase, onEditCustomer, onEditInvoice, onEditContract, checking }: {
  checking: boolean; id: string; state: State; analysis: Analysis; back: () => void; onCase: (id: string) => void;
  onEditCustomer: (customer: Customer) => void; onEditInvoice: (invoice: Invoice | undefined, customerId: string) => void;
  onEditContract: (contract: Contract | undefined, customerId: string) => void;
}) {
  const card = analysis.cards.find(item => item.customer.id === id)
  if (!card) return <Empty>תיק הלקוח לא נמצא.</Empty>
  const { customer } = card
  const receipts = state.receipts.filter(row => card.contracts.some(contract => contract.id === row.contractId) && row.date <= state.today)
  const records = casesOf(state).filter(row => row.customerId === id)
  return <>
    <Breadcrumb label="לאירועי הגבייה" onClick={back} />
    <Header title={customer.name} subtitle={customer.region + ' · תיק לקוח ' + id}>
      {checking && <button className="button secondary" onClick={() => onEditCustomer(customer)}>עריכת לקוח</button>}
    </Header>
    <div className="case-summary card"><Avatar initials={customer.initials} /><div><small>סיכון לתשלום</small><RiskBadge risk={card.risk} /></div>
      <div><small>חשיבות עסקית</small><strong dir="ltr">{customer.tier}</strong></div><div><small>שווי חוזים</small><Money value={card.contractValue} /></div>
      <div><small>יתרה פתוחה</small><Money value={card.balance} /></div><div><small>משלם</small><bdi>{customer.payer || 'חסר'}</bdi></div>
      <div><small>מקור לקוח</small><span>{customer.source === 'demo' ? 'רשומת מערכת' : 'הזנה מקומית'}</span></div></div>
    <section className="card work-card"><SectionTitle title="אירועי גבייה ללקוח" subtitle="פתיחת אירוע מציגה את הבעיה, מה בוצע ומה הלקוח ענה"><ClipboardList className="section-icon" size={18} /></SectionTitle>
      <CaseTable state={state} cases={records} open={onCase} /></section>
    <div className="case-columns">
      <section className="card detail-card"><SectionTitle title="ראיות לסיכון" subtitle="נתונים ששימשו את מנוע ההחלטה" />
        {card.reasons.length ? <ul className="evidence-list">{card.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul> : <Empty>אין סימני פיגור מתועדים.</Empty>}
        {customer.evidence && customer.evidenceDate <= state.today && <div className="callout warm"><strong>מידע לבירור אמינות</strong><p>{customer.evidence}</p><small>{customer.evidenceSource} · {formatDate(customer.evidenceDate)}</small></div>}
      </section>
      <section className="card detail-card"><SectionTitle title="חוזים וחיובים" subtitle="נתוני ההתקשרות והמשלם">{checking && <button className="button secondary" onClick={() => onEditContract(undefined, id)}><Plus size={15} />חוזה</button>}</SectionTitle>
        {card.contracts.length ? <div className="line-list">{card.contracts.map(contract => <div key={contract.id}><CalendarDays size={17} /><div>
          <strong><bdi>{contract.id}</bdi> · <Money value={contract.value} /></strong><small>חידוש {formatDate(contract.renewal)}</small></div>
          {checking && <button className="link" onClick={() => onEditContract(contract, id)}>עריכה</button>}</div>)}</div> : <Empty>אין חוזים מקושרים.</Empty>}
      </section>
    </div>
    <section className="card work-card"><SectionTitle title="חשבוניות" subtitle="יתרות מחושבות ומצב בדיקת חיוב">
      {checking && <button className="button secondary" disabled={!card.contracts.length} onClick={() => onEditInvoice(undefined, id)}><Plus size={15} />חשבונית</button>}</SectionTitle>
      <InvoiceTable rows={[...card.entries].sort((a, b) => b.invoice.issued.localeCompare(a.invoice.issued))} analysis={analysis} open={onEditInvoice} /></section>
    <section className="card detail-card"><SectionTitle title="תקבולים" subtitle="תקבולים היסטוריים ותוצאות שיוך מאומתות ממסלול הבנק" />
      {receipts.length ? <div className="line-list">{[...receipts].sort((a, b) => b.date.localeCompare(a.date)).map(receipt =>
        <div key={receipt.id}><div><strong><bdi>{receipt.id}</bdi> · <Money value={receipt.amount - receipt.refunded} /></strong><small>
          {receipt.verified ? 'מאומת' : 'ממתין לאימות'} · {receipt.invoiceId || 'טרם שויך'} · {formatDate(receipt.date)}</small></div></div>)}</div> : <Empty>אין תקבולים בתיק.</Empty>}
    </section>
  </>
}
