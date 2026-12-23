import { useViewState } from './viewHistory'
import type { ReactNode } from 'react'
import { buildForecast } from './forecast'
import { strategyLabels } from './feedback'
import { matchesPortfolio, portfolioLabels, type PortfolioFilter } from './portfolio'
import { CalendarDays, ClipboardList, Invoice as InvoiceIcon, Filter as FilterIcon, Plus, Search } from './SignalIcon'
import type { Filter } from './Dashboard'
import { CaseTable, casesOf, DocButton } from './Collection'
import { caseLabels } from './automationTypes'
import { analyze, daysBetween } from './engine'
import { Avatar, Breadcrumb, CustomerLink, Empty, formatDate, Header, Money, money, RiskBadge, SectionTitle } from './ui'
import { owners, type Contract, type Customer, type Invoice, type State } from './types'

type Analysis = ReturnType<typeof analyze>
export const sections: Partial<Record<Filter, string>> = { all: 'כל אירועי הגבייה', exceptions: 'נדרש טיפול מהצוות', complete: 'היסטוריית אירועים', pending: 'יתרות פתוחות', late: 'חשבוניות באיחור',
  risk: 'לקוחות בסיכון', renewals: 'חידושי חוזים' }

export function InvoiceTable({ rows, analysis, open }: { rows: Analysis['invoices'], analysis: Analysis,
  open: (invoice: Invoice, customerId: string) => void }) {
  if (!rows.length) return <Empty>אין חשבוניות להצגה.</Empty>
  return <div className="table-scroll"><table className="data-table"><thead><tr>
    <th><span className="tab-with-icon"><InvoiceIcon size={14} />חשבונית</span></th><th>לקוח</th><th>פירעון</th><th>יתרה</th><th>פיגור</th><th>מקור</th><th><span className="sr-only">עריכה</span></th>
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
  const [query, setQuery] = useViewState('query', '')
  const [region, setRegion] = useViewState('region', '')
  const [risk, setRisk] = useViewState('risk', '')
  const [owner, setOwner] = useViewState('owner', '')
  const allMatches = analysis.cards.filter(card => (!region || card.customer.region === region) && (!risk || card.risk === risk))
  const match = (value: string) => !query.trim() || value.toLowerCase().includes(query.trim().toLowerCase())
  const ids = new Set(allMatches.map(card => card.customer.id))
  const matches = (id: string, term = '') => ids.has(id) &&
    match(allMatches.find(card => card.customer.id === id)?.customer.name + ' ' + term)
  const invoiceMatches = (row: Analysis['invoices'][number]) => {
    const card = allMatches.find(item => item.contracts.some(contract => contract.id === row.invoice.contractId))
    return card && matches(card.customer.id, row.invoice.id)
  }
  const portfolioView = Object.hasOwn(portfolioLabels, filter)
  const actionView = portfolioView || filter === 'all' || filter === 'exceptions' || Object.hasOwn(caseLabels, filter)
  const records = casesOf(state).filter(item => matches(item.customerId, [item.invoiceId, item.next, ...item.issues.map(issue => issue.title)].join(' ')) &&
    (!owner || item.task?.owner === owner) && (filter === 'all' ||
      (portfolioView ? matchesPortfolio(state, item, filter as PortfolioFilter) : filter === 'exceptions' ? item.status === 'human' || item.status === 'bank' : item.status === filter)))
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
          {Object.entries({ ...caseLabels, ...portfolioLabels }).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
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

export function CustomerDirectory({ analysis, open }: { analysis: Analysis; open: (id: string) => void }) {
  const [query, setQuery] = useViewState('query', '')
  const [onlyOpen, setOnlyOpen] = useViewState('onlyOpen', false)
  const customers = analysis.cards.filter(card =>
    (!onlyOpen || card.balance > 0) && (card.customer.name + ' ' + card.customer.id).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.balance - a.balance || a.customer.name.localeCompare(b.customer.name))
  return <>
    <Header title="לקוחות" subtitle="יתרות, אירועי גבייה והיסטוריית טיפול לפי לקוח." />
    <section className="card work-card">
      <div className="filters"><label className="search"><Search size={17} /><input aria-label="חיפוש לקוח"
        placeholder="חיפוש לפי שם או מזהה" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={onlyOpen} onChange={event => setOnlyOpen(event.target.checked)} />עם יתרה פתוחה בלבד</label>
      </div>
      {customers.length ? <div className="table-scroll"><table className="data-table"><thead><tr>
        <th>לקוח</th><th>יתרה פתוחה</th><th>יתרה באיחור</th><th>סיכון</th><th>אזור</th>
      </tr></thead><tbody>{customers.map((card, index) => <tr key={card.customer.id}>
        <td><CustomerLink name={card.customer.name} initials={card.customer.initials} index={index} onClick={() => open(card.customer.id)} /></td>
        <td><Money value={card.balance} /></td><td><Money value={card.late.reduce((sum, row) => sum + row.balance, 0)} /></td>
        <td><RiskBadge risk={card.risk} /></td><td>{card.customer.region}</td>
      </tr>)}</tbody></table></div> : <Empty>אין לקוחות התואמים לסינון.</Empty>}
    </section>
  </>
}

export function CustomerCase({ id, state, analysis, back, onCase, onEditCustomer, onEditInvoice, onEditContract, checking, active, casePanel }: {
  checking: boolean; id: string; state: State; analysis: Analysis; back: () => void; onCase: (id: string) => void;
  onEditCustomer: (customer: Customer) => void; onEditInvoice: (invoice: Invoice | undefined, customerId: string) => void;
  onEditContract: (contract: Contract | undefined, customerId: string) => void; active?: string; casePanel?: ReactNode;
}) {
  const [eventLimit, setEventLimit] = useViewState('eventLimit', 12)
  const card = analysis.cards.find(item => item.customer.id === id)
  if (!card) return <Empty>תיק הלקוח לא נמצא.</Empty>
  const { customer } = card
  const memory = state.operationalMemory?.[id]
  const receipts = state.receipts.filter(row => card.contracts.some(contract => contract.id === row.contractId) && row.date <= state.today)
  const records = casesOf(state).filter(row => row.customerId === id)
  const current = records.filter(row => row.status !== 'complete')
  const awaitingStaff = current.filter(row => row.task || row.status === 'bank')
  const recordIds = new Set(records.map(item => item.id))
  const documents = Object.values(state.workflow?.documents ?? {}).filter(document => document.caseIds.some(caseId => recordIds.has(caseId)))
    .sort((a, b) => b.date.localeCompare(a.date))
  const expected = buildForecast(state, 90, 'schedule').inflows.filter(row => row.customerId === id)
  const earliest = [...expected].sort((a, b) => a.date.localeCompare(b.date))[0]
  const timeline = records.flatMap(item => {
    const steps = item.steps.flatMap((entry, position) => {
      if (/^(?:in:|out:|classify:|attachment:)/.test(entry.id)) return []
      return [{ id: item.id + ':' + entry.id, date: entry.date, order: position, caseId: item.id, title: entry.title,
        actor: entry.authorizedBy || entry.actor, detail: entry.detail, docs: [] as string[] }]
    })
    const mail = item.mails.map((entry, index) => ({
      id: item.id + ':mail:' + entry.id, date: entry.date, order: item.steps.findIndex(step => step.id ===
        (entry.direction === 'in' ? 'in:' : 'out:') + entry.id) >= 0 ? item.steps.findIndex(step => step.id ===
        (entry.direction === 'in' ? 'in:' : 'out:') + entry.id) : index,
      caseId: item.id, title: entry.subject,
      actor: (entry.direction === 'in' ? 'התקבל' : entry.result === 'bounced' ? 'מסירה נכשלה' : 'נשלח') + ' · ' + entry.address,
      detail: entry.body, docs: entry.documents,
    }))
    const decisions = (item.decisions ?? []).map((entry, index) => ({
      id: entry.id, date: entry.date, order: item.steps.length + index, caseId: item.id,
      title: 'החלטת מערכת · ' + entry.next, actor: entry.owner || 'כללים עסקיים',
      detail: 'ראיות: ' + entry.evidence.join(' · '), docs: [] as string[],
    }))
    return [...steps, ...mail, ...decisions]
  })
  for (const receipt of receipts.filter(row => row.verified)) {
    const linked = records.find(item => item.invoiceId === receipt.invoiceId)
    if (linked?.steps.some(step => step.id.startsWith('bank-verified:') &&
      receipt.id === step.id.slice('bank-verified:'.length) + ':' + receipt.invoiceId)) continue
    timeline.push({ id: 'history:' + receipt.id, date: receipt.date, order: 0, caseId: linked?.id || '', title: 'תקבול מאומת',
      actor: 'ספר התקבולים', detail: money(receipt.amount - receipt.refunded) + ' · ' + receipt.invoiceId, docs: [] })
  }
  timeline.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order || a.id.localeCompare(b.id))
  return <>
    <Breadcrumb label="לרשימת הלקוחות" onClick={back} />
    <Header title={customer.name} subtitle={customer.region + ' · תיק לקוח ' + id}>
      {checking && <button className="button secondary" onClick={() => onEditCustomer(customer)}>עריכת לקוח</button>}
    </Header>
    <div className="case-summary card">
      <div><small>יתרה פתוחה</small><Money value={card.balance} /></div>
      <div><small>יתרה באיחור</small><Money value={card.late.reduce((sum, row) => sum + row.balance, 0)} /></div>
      <div><small>תקבול צפוי ראשון</small>{earliest ? <><Money value={earliest.amount} /><small>{formatDate(earliest.date)} · תחזית</small></> : <span>אין מועד צפוי</span>}</div>
      <div><small>נדרש צוות או אישור</small><strong>{awaitingStaff.length}</strong></div>
      <div><small>סיכון לתשלום</small><RiskBadge risk={card.risk} /></div>
    </div>
    {casePanel || <section className="card work-card"><SectionTitle title="מה דורש טיפול" subtitle="אירועים פעילים, תשובה אחרונה והפעולה הבאה."><ClipboardList className="section-icon" size={18} /></SectionTitle>
      <CaseTable state={state} cases={current} open={onCase} /></section>}
    <div className="customer-sections">
      {casePanel && <details className="card detail-card customer-records"><summary>אירועים נוספים ללקוח</summary>
        <div><CaseTable state={state} cases={records.filter(item => item.id !== active)} open={onCase} /></div></details>}
      {!casePanel && records.some(r=>r.status==='complete') && <details className="card detail-card customer-records"><summary>אירועי גבייה שהסתיימו</summary><CaseTable state={state} cases={records.filter(r=>r.status==='complete')} open={onCase}/></details>}
      {!casePanel && <details className="card detail-card customer-timeline" open>
        <summary>ציר הזמן של הלקוח <span className="pill muted">{timeline.length}</span></summary>
        {timeline.length ? <div className="line-list customer-event-list">
          {timeline.slice(0, eventLimit).map(entry => <div key={entry.id}>
            <details><summary dir="auto">{entry.title}</summary><small dir="auto">{entry.actor}</small>
              <p className="timeline-body" dir="auto">{entry.detail}</p>
              {entry.docs.flatMap(docId => state.workflow?.documents[docId] ? [<DocButton key={docId} doc={state.workflow.documents[docId]} state={state} />] : [])}
            </details>
            <div><small>{formatDate(entry.date)}</small>{entry.caseId && <button className="link" onClick={() => onCase(entry.caseId)}><bdi>{entry.caseId}</bdi></button>}</div>
          </div>)}
          {timeline.length > eventLimit && <button className="button secondary" onClick={() => setEventLimit(limit => limit + 20)}>טעינת אירועים קודמים</button>}
        </div> : <Empty>אין פעילות מתועדת ללקוח.</Empty>}
      </details>}
      <details className="card detail-card customer-records"><summary>חשבוניות, תחזית תקבולים והתחייבויות</summary>
        <div><SectionTitle title="חשבוניות">{checking && <button className="button secondary" disabled={!card.contracts.length} onClick={() => onEditInvoice(undefined, id)}><Plus size={15} />חשבונית</button>}</SectionTitle>
          <InvoiceTable rows={[...card.entries].sort((a, b) => b.invoice.issued.localeCompare(a.invoice.issued))} analysis={analysis} open={onEditInvoice} /></div>
        {!!expected.length && <div><SectionTitle title="תקבולים צפויים ב־90 הימים הקרובים" subtitle="לפי מועדי פירעון או התחייבויות" />
          <div className="line-list">{expected.map((row, index) => <div key={row.invoiceId + ':' + row.date + ':' + index}>
            <bdi>{row.invoiceId}</bdi><span>{formatDate(row.date)}</span><Money value={row.amount} /></div>)}</div></div>}
        {!!records.some(item => item.promise || item.paymentPlan) && <div><SectionTitle title="התחייבויות פעילות" />
          <div className="line-list">{records.filter(item => item.promise || item.paymentPlan).map(item => <div key={item.id}>
            <button className="link" onClick={() => onCase(item.id)}><bdi>{item.invoiceId}</bdi></button>
            <span>{item.paymentPlan ? 'פריסה מאושרת' : formatDate(item.promise!)}</span></div>)}</div></div>}
      </details>
      <details className="card detail-card customer-records"><summary>חוזים, מסמכים ואנשי קשר</summary>
        <div className="case-summary"><Avatar initials={customer.initials} /><div><small>חשיבות עסקית</small><bdi>{customer.tier}</bdi></div>
          <div><small>משלם</small><bdi>{customer.payer || 'חסר'}</bdi></div>
          <div><small>איש קשר לגבייה</small><bdi>{customer.contact || 'חסר'}</bdi></div>
          {customer.industry && <div><small>ענף</small><bdi>{customer.industry}</bdi></div>}</div>
        <div><SectionTitle title="חוזים וחיובים">{checking && <button className="button secondary" onClick={() => onEditContract(undefined, id)}><Plus size={15} />חוזה</button>}</SectionTitle>
          <div className="line-list">{card.contracts.map(contract => <div key={contract.id}><CalendarDays size={17} /><div>
            <strong><bdi>{contract.id}</bdi> · <Money value={contract.value} /></strong><small>חידוש {formatDate(contract.renewal)}{contract.terms ? ' · תנאי תשלום: ' + contract.terms + ' ימים' : ''}</small></div>
            {checking && <button className="link" onClick={() => onEditContract(contract, id)}>עריכה</button>}</div>)}</div></div>
        {!!documents.length && <div><SectionTitle title="מסמכים" /><div className="line-list">{documents.map(document => <div key={document.id}>
          <span>{document.kind}</span><DocButton doc={document} state={state} /><small>{formatDate(document.date)}</small></div>)}</div></div>}
      </details>
      <details className="card detail-card customer-records"><summary>מה נלמד מהטיפול בחשבון</summary>
        {!!card.reasons.length && <ul className="evidence-list">{card.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
        {customer.evidence && customer.evidenceDate <= state.today && <p>{customer.evidence} · {customer.evidenceSource}</p>}
        {memory ? <>
          <p>{memory.payments.length} חשבוניות שנפרעו ב־365 הימים האחרונים · {memory.promises.filter(promise => promise.state === 'kept').length} התחייבויות שקוימו · {memory.promises.filter(promise => promise.state === 'missed').length} התחייבויות שלא קוימו</p>
          <div className="line-list">{memory.channels.map(channel => <div key={channel.address}><bdi>{channel.address}</bdi>
            <span>{channel.sent} פניות · תשובות ב־{channel.distinctResponses} תיקים · {channel.matureSilence} פניות ללא מענה או תקבול עד המעקב</span></div>)}</div>
          {memory.attempts.filter(attempt => attempt.strategy !== 'standard').map(attempt => <p key={attempt.key}>
            <button className="link" onClick={() => onCase(attempt.caseId)}>{strategyLabels[attempt.strategy]}</button> · {formatDate(attempt.date)}
            {' · '}{attempt.response ? 'התקבלה תשובה' : 'טרם התקבלה תשובה'}{' · '}תקבולים שנצפו בחלון <Money value={attempt.recovered} /></p>)}
        </> : <Empty>תוצאות פניות יופיעו לאחר עיבוד אירועי הגבייה.</Empty>}
      </details>
    </div>
  </>
}
