import { useViewState } from './viewHistory'
import { CalendarRange, ChevronLeft, ChevronRight } from './SignalIcon'
import { useRef } from 'react'
import type { Inflow } from './forecast'
import { buildReceiptsCalendar, calendarLabels, calendarTitle, moveCalendar, type CalendarView } from './cashCalendar'
import { validDate } from './engine'
import type { Invoice, State } from './types'
import { Empty, formatDate, Header, Money, SectionTitle } from './ui'

const sourceLabel: Record<Inflow['source'], string> = {
  promise: 'התחייבות מהלקוח', due: 'מועד תשלום בחשבונית', future: 'חשבונית מתוזמנת',
  verification: 'בהמתנה לאימות בבנק', uncertain: 'נדרש בירור',
}
type ReceiptsCalendar = ReturnType<typeof buildReceiptsCalendar>
const bucketKey = (row: { start: string; end: string }) => row.start + '/' + row.end

function CalendarTable({ title, rows, selected, select }: { title: string; rows: ReceiptsCalendar['buckets'];
  selected: string; select: (key: string) => void }) {
  return <section className="card work-card">
    <SectionTitle title={title} subtitle="לחצו על תקופה כדי לראות את פירוט התקבולים." />
    <div className="table-scroll"><table className="data-table calendar-table forecast-ledger" aria-label={title}><thead><tr>
      <th>תקופה</th><th>התקבל ואומת</th><th>צפוי להתקבל</th>
    </tr></thead><tbody>{rows.map(row => {
      const key = bucketKey(row)
      return <tr key={key} className={selected === key ? 'calendar-selected' : ''}>
        <td><button className="link" aria-pressed={selected === key} onClick={() => select(selected === key ? '' : key)}>{row.title}</button></td>
        <td><Money value={row.received} /></td><td><Money value={row.incoming} /></td>
      </tr>
    })}</tbody></table></div>
  </section>
}

export default function CashForecast({ state, overdue, openLate, openCase, openCustomer, openInvoice }: {
  state: State; overdue: number; openLate: () => void; openCase: (id: string) => void; openCustomer: (id: string) => void;
  openInvoice: (invoice: Invoice, customerId: string) => void;
}) {
  const [view, setView] = useViewState<CalendarView>('view', 'year')
  const [anchor, setAnchor] = useViewState('anchor', state.today)
  const [bucket, setBucket] = useViewState('bucket', '')
  const detail = useRef<HTMLElement>(null)
  const forecast = buildReceiptsCalendar(state, view, anchor)
  const selected = [...forecast.quarters, ...forecast.buckets].find(row => bucketKey(row) === bucket)
  const visible = (row: { date: string }) => !selected || (row.date >= selected.start && row.date <= selected.end)
  const select = (key: string) => {
    setBucket(key)
    if (key) requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }))
  }
  const changeView = (next: CalendarView) => {
    if (selected) setAnchor(selected.start)
    setView(next)
    setBucket('')
  }
  const recordLink = (item: Inflow) => {
    if (state.workflow?.cases[item.invoiceId]) openCase(item.invoiceId)
    else {
      const invoice = state.invoices.find(row => row.id === item.invoiceId)
      if (invoice) openInvoice(invoice, item.customerId)
      else openCustomer(item.customerId)
    }
  }
  const rows = (items: Inflow[], empty: string, showDate = true) => items.length ? <div className="table-scroll"><table className="data-table forecast-records"><thead><tr>
    <th>לקוח וחשבונית</th><th>סכום</th>{showDate && <th>מועד צפוי</th>}<th>בסיס התחזית</th></tr></thead><tbody>{items.map(item => <tr key={item.invoiceId + ':' + item.date + ':' + item.source}>
      <td><button className="link" onClick={() => recordLink(item)}><bdi>{item.name}</bdi></button><small className="table-sub"><bdi>{item.invoiceId}</bdi></small></td>
      <td><Money value={item.amount} /></td>{showDate && <td>{formatDate(item.date)}</td>}<td><strong>{sourceLabel[item.source]}</strong><small className="table-sub">{item.detail}</small></td>
    </tr>)}</tbody></table></div> : <Empty>{empty}</Empty>
  return <>
    <Header title="תכנון תזרים" subtitle="תקבולים מאומתים ותחזית גבייה לפי חשבוניות והתחייבויות לקוחות" />
    <section className="card detail-card forecast-settings">
      <SectionTitle title="תקופת תכנון" subtitle={`מ־${formatDate(forecast.start)} עד ${formatDate(forecast.through)}`}><CalendarRange className="section-icon" size={20} /></SectionTitle>
      <div className="calendar-controls">
        <div className="tabs" aria-label="תצוגת תקופה">{Object.entries(calendarLabels).map(([key, label]) => <button
          key={key} aria-pressed={view === key} onClick={() => changeView(key as CalendarView)}>{label}</button>)}</div>
        <div className="calendar-navigation">
          <button className="icon-button" aria-label="לתקופה הקודמת" onClick={() => { setAnchor(moveCalendar(view, anchor, -1)); setBucket('') }}><ChevronRight size={19} /></button>
          <strong>{calendarTitle(view, anchor)}</strong>
          <button className="icon-button" aria-label="לתקופה הבאה" onClick={() => { setAnchor(moveCalendar(view, anchor, 1)); setBucket('') }}><ChevronLeft size={19} /></button>
        </div>
        <label className="field calendar-date"><span>מעבר לתאריך</span><input type="date" value={anchor} onChange={event => {
          if (validDate(event.target.value)) { setAnchor(event.target.value); setBucket('') }
        }} /></label>
      </div>
    </section>
    <div className="forecast-cards">
      <div className="card forecast-stat"><span>צפוי להתקבל בתקופה</span><strong><Money value={forecast.expected} /></strong><small>{forecast.inflows.length} חשבוניות עם מועד צפוי</small></div>
      <div className="card forecast-stat"><span>התקבל ואומת בתקופה</span><strong><Money value={forecast.received} /></strong><small>תשלומים מאומתים ששויכו לחשבוניות</small></div>
      <button className="card forecast-stat forecast-drill" onClick={openLate}><span>יתרה באיחור נכון ל־{formatDate(state.today)}</span><strong><Money value={overdue} /></strong><small>לחשבוניות שעבר מועד התשלום שלהן</small></button>
    </div>
    {!!forecast.quarters.length && <CalendarTable title="סיכום לפי רבעון" rows={forecast.quarters} selected={bucket} select={select} />}
    <CalendarTable title={view === 'month' ? 'פירוט שבועי' : 'פירוט חודשי'} rows={forecast.buckets} selected={bucket} select={select} />
    <section ref={detail} className="card work-card calendar-movements">
      <SectionTitle title="תקבולים לפי לקוח" subtitle={selected?.title || calendarTitle(view, anchor)}>
        {selected && <button className="button secondary" onClick={() => select('')}>חזרה לכל התקופה</button>}
      </SectionTitle>
      {rows(forecast.inflows.filter(visible), 'אין חשבוניות עם מועד תשלום צפוי בטווח שנבחר.')}
    </section>
    {(view === 'month' || selected) && <section className="card work-card"><SectionTitle title="תנועות לפי יום" />
      {forecast.days.some(visible) ? <div className="table-scroll"><table className="data-table forecast-ledger" aria-label="תנועות לפי יום">
        <thead><tr><th>תאריך</th><th>התקבל ואומת</th><th>צפוי להתקבל</th></tr></thead><tbody>{forecast.days.filter(visible).map(row =>
          <tr key={row.date}><td>{formatDate(row.date)}</td><td><Money value={row.received} /></td><td><Money value={row.expected} /></td></tr>)}</tbody>
      </table></div> : <Empty>אין תקבולים לתקופה שנבחרה.</Empty>}
    </section>}
    <section className="card work-card"><SectionTitle title="תקבולים ללא מועד ודאי" subtitle={`יתרות שדורשות אימות או בירור נכון ל־${formatDate(state.today)}`} />
      {rows(forecast.excluded, 'אין יתרות שממתינות לאימות או לבירור מועד התשלום.', false)}
    </section>
  </>
}
