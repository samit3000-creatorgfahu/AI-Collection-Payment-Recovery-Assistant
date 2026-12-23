import { useViewState } from './viewHistory'
import { Activity, ArrowLeft, Bot, CalendarDays, ChevronLeft, CircleAlert, ClipboardList, Company, Database, Flag, Send, Wallet } from './SignalIcon'
import { type ReactNode } from 'react'
import { approvals } from './approval'
import { operationalCases } from './agent'
import { buildForecast } from './forecast'
import { PortfolioMonitor } from './PortfolioMonitor'
import type { PortfolioFilter } from './portfolio'
import { analyze, daysBetween, shift } from './engine'
import { CardLink, Empty, formatDate, Header, Money, money, SectionTitle } from './ui'
import { CaseBadge, RecentActivity, casesOf } from './Collection'
import type { CaseStatus } from './automationTypes'
import type { State } from './types'

type Analysis = ReturnType<typeof analyze>
export type Filter = 'all' | 'pending' | 'late' | 'risk' | 'exceptions' | 'renewals' | CaseStatus | PortfolioFilter
export type OpenWork = (filter: Filter) => void

const months = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳']
function monthly(state: State) {
  const end = new Date(state.today + 'T00:00:00Z')
  return Array.from({ length: 6 }, (_, i) => {
    const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5 + i, 1))
    const prefix = date.toISOString().slice(0, 7)
    const billed = state.invoices.filter(item => item.issued <= state.today && item.issued.startsWith(prefix) && item.reviewed !== 'invalid')
      .reduce((sum, item) => sum + item.amount - item.credit, 0)
    const collected = state.receipts.filter(item => item.date <= state.today && item.date.startsWith(prefix) && item.verified &&
      state.invoices.some(invoice => invoice.id === item.invoiceId && invoice.reviewed !== 'invalid'))
      .reduce((sum, item) => sum + item.amount - item.refunded, 0)
    return { label: months[date.getUTCMonth()], billed, collected }
  })
}

function CashTrend({ state }: { state: State }) {
  const history = monthly(state)
  const max = Math.max(20000, ...history.flatMap(item => [item.billed, item.collected]))
  const tick = Math.ceil(max / 4 / 10000) * 10000
  const ceiling = tick * 4
  return <section className="card chart-card">
    <SectionTitle title="חיובים ותקבולים" subtitle="חיובים וגבייה בפועל לפי חודש"><Activity size={19} className="section-icon" /></SectionTitle>
    <div className="chart-legend"><span><i className="chart-dark" />חיובים</span><span><i className="chart-mint" />תקבולים מאומתים</span></div>
    <div className="cash-chart" dir="ltr" role="img" aria-label={'תרשים חיובים ותקבולים. ' + history.map(item => `${item.label}: חיובים ${money(item.billed)}, תקבולים ${money(item.collected)}`).join('. ')}>
      <div className="y-labels">{[4, 3, 2, 1, 0].map(level => <span key={level}>${level * tick / 1000}k</span>)}</div>
      <div className="bars-area"><div className="chart-grid"><i /><i /><i /><i /><i /></div>
        <div className="bar-groups">{history.map(item => <div className="bar-group" key={item.label}><div className="bar-pair">
          <i className="chart-dark" title={money(item.billed)} style={{ height: item.billed / ceiling * 100 + '%' }} />
          <i className="chart-mint" title={money(item.collected)} style={{ height: item.collected / ceiling * 100 + '%' }} />
        </div><span>{item.label}</span></div>)}</div>
      </div>
    </div>
  </section>
}

function UpcomingReceipts({ state, onForecast }: { state: State; onForecast: () => void }) {
  const estimate = buildForecast(state, 6, 'schedule')
  const days = Array.from({ length: 7 }, (_, offset) => {
    const date = shift(state.today, offset)
    return { date, amount: estimate.timeline.find(row => row.date === date)?.incoming ?? 0 }
  })
  const ceiling = Math.max(1000, Math.ceil(Math.max(...days.map(day => day.amount)) / 4000) * 4000)
  return <section className="card signal-receipts"><SectionTitle title="תקבולים צפויים" subtitle="חשבוניות והתחייבויות עם מועד תשלום">
    <Database size={21} className="section-icon" />
  </SectionTitle>
  <div className="signal-receipts-body">
    <div className="signal-receipts-total"><small>סך הכול · 7 ימים</small><strong><Money value={estimate.inflow} /></strong>
      <button className="link" onClick={onForecast}>לתכנון תזרים <ChevronLeft size={14} /></button>
    </div>
    <div className="signal-chart" dir="ltr" role="img"
      aria-label={days.map(day => formatDate(day.date) + ' ' + money(day.amount)).join(' · ')}>
      <div className="signal-chart-scale">{[1, 0.75, 0.5, 0.25, 0].map(part => <small key={part}>{money(part * ceiling)}</small>)}</div>
      <div className="signal-chart-drawing">
        <div className="signal-chart-lines" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <div className="signal-chart-bars">{days.map(day => <div key={day.date}>
          <div><i style={{ height: 100 * day.amount / ceiling + '%' }} title={money(day.amount)} /></div>
          <small>{day.date.slice(8)}/{day.date.slice(5, 7)}</small>
        </div>)}</div>
      </div>
    </div>
  </div></section>
}

export default function Dashboard({ state, analysis, onOpen, onCase, onCustomer, onApprovals, controls }: {
  state: State; analysis: Analysis; onOpen: OpenWork; onCase: (id: string) => void;
  onCustomer: (id: string) => void; onApprovals: () => void; controls: ReactNode
}) {
  const [selectedId, setSelectedId] = useViewState('selectedId', '')
  const active = operationalCases(state).filter(row => row.item.status !== 'complete')
  const visible = active.slice(0, 4)
  const selected = visible.find(row => row.item.id === selectedId) ?? visible[0]
  const needsAttention = active.filter(row => row.item.task).length
  const pending = approvals(state).length
  const outreach = active.flatMap(row => row.item.mails).filter(mail => mail.direction === 'out' && mail.result === 'sent' && mail.date === state.today).length
  const customer = selected?.customer
  const customerInvoices = customer ? analysis.cards.find(card => card.customer.id === customer.id)?.open.length ?? 0 : 0
  return <>
    <Header title="מרכז עבודה" subtitle="משימות, אישורים והפעולות האחרונות של סוכן הגבייה.">{controls}</Header>
    <div className="kpi-grid signal-scorecards">
      <CardLink icon={<ClipboardList size={24} />} label="אישורים פתוחים" value={pending}
        note="שינוי תנאים או אימות תקבול" tone="orange" onClick={onApprovals} />
      <CardLink icon={<Send size={24} />} label="מיילים שנשלחו היום" value={outreach}
        note="מיילים בתיקים פעילים" tone="sky" onClick={() => document.getElementById('work-activity')?.scrollIntoView({ block: 'start' })} />
      <CardLink icon={<CircleAlert size={24} />} label="מקרים לטיפול" value={needsAttention}
        note="משימות צוות ואימותי בנק" tone="rose" onClick={() => onOpen('exceptions')} />
      <CardLink icon={<Bot size={24} />} label="תיקי גבייה פעילים" value={active.length}
        note="תיקים שהטיפול בהם טרם הסתיים" tone="sky" onClick={() => onOpen('all')} />
    </div>
    <PortfolioMonitor state={state} open={onOpen} />
    <div className="signal-command-layout">
      <section className="card work-card signal-priority"><SectionTitle title="תור גבייה מועדף"><ClipboardList size={22} className="section-icon" /></SectionTitle>
        {visible.length ? <div className="table-scroll"><table className="data-table signal-queue"><thead><tr>
          <th scope="col">לקוח</th><th scope="col">יתרה בתיק</th><th scope="col">מצב</th><th scope="col">הפעולה הבאה</th>
        </tr></thead><tbody>{visible.map(row => <tr key={row.item.id} className={selected?.item.id === row.item.id ? 'signal-selected' : ''}>
          <td><button className="signal-queue-pick" aria-pressed={selected?.item.id === row.item.id} onClick={() => setSelectedId(row.item.id)}>
            <Company size={17} /><bdi>{row.customer?.name || row.item.customerId}</bdi>
          </button></td><td><Money value={row.amount} /></td><td><CaseBadge status={row.item.status} /></td>
          <td><button className="signal-queue-next" onClick={() => onCase(row.item.id)}>
            <span>{row.item.next}</span><ChevronLeft size={13} /></button></td>
        </tr>)}</tbody></table></div> : <Empty>אין תיקי גבייה פעילים.</Empty>}
      </section>
      {selected && <aside className="card signal-customer" aria-label="פרטי התיק הנבחר">
        <SectionTitle title={customer?.name || selected.item.customerId} subtitle={selected.item.invoiceId || selected.item.contractId}>
          <Company size={23} className="section-icon" />
        </SectionTitle>
        <dl className="signal-detail-values">
          <div><dt>יתרה פתוחה בתיק</dt><dd><Money value={selected.amount} /></dd></div>
          <div><dt>מועד תשלום</dt><dd>{formatDate(selected.view?.due || '')}</dd></div>
          <div><dt>ימי איחור</dt><dd>{selected.overdue}</dd></div>
          <div><dt>חשבוניות פתוחות ללקוח</dt><dd>{customerInvoices}</dd></div>
        </dl>
        <h3>הפעולה הבאה</h3>
        <div className="signal-next"><Send size={20} /><div><strong>{selected.item.next}</strong>
          <small>{selected.item.task?.assignee || selected.item.task?.owner || (selected.item.nextAt ? formatDate(selected.item.nextAt) : 'מעקב בתיק')}</small></div>
        </div>
        <div className="inline-actions"><button className="button primary" onClick={() => onCase(selected.item.id)}>פתיחת תיק גבייה</button>
          {customer && <button className="button secondary" onClick={() => onCustomer(customer.id)}>פרטי לקוח</button>}</div>
      </aside>}
    </div>
    <section id="work-activity" className="card work-card activity-card"><SectionTitle title="עבודה אוטומטית אחרונה" subtitle="מיילים, החלטות ועדכונים אחרונים">
      <button className="button secondary" onClick={() => onOpen('all')}>לכל אירועי הגבייה <ArrowLeft size={15} /></button>
    </SectionTitle><RecentActivity state={state} open={onCase} /></section>
  </>
}


function RenewalSummary({ state, analysis, onOpen }: { state: State; analysis: Analysis; onOpen: OpenWork }) {
  const upcoming = analysis.renewals.map(contract => daysBetween(state.today, contract.renewal))
  const bands = [
    { title: 'דחוף', time: 'עד 30 יום', count: upcoming.filter(day => day <= 30).length, tone: 'high' },
    { title: 'להיערך', time: '31–60 יום', count: upcoming.filter(day => day > 30 && day <= 60).length, tone: 'medium' },
    { title: 'במעקב', time: 'מעל 60 יום', count: upcoming.filter(day => day > 60).length, tone: 'muted' },
  ]
  return <section className="card detail-card">
    <SectionTitle title="חידושי חוזים" subtitle="חידושים בשלושת החודשים הקרובים לפי הזמן שנותר">
      <button className="button secondary" onClick={() => onOpen('renewals')}><CalendarDays size={16} />לכל החידושים</button>
    </SectionTitle>
    <div className="renewal-bands">{bands.map(band => <div key={band.title}>
      <span className={'pill ' + band.tone}>{band.title}</span><span>{band.time}</span><strong>{band.count}</strong>
    </div>)}</div>
  </section>
}

export function ManagerDashboard({ state, analysis, onOpen, forecast, insights, children }: {
  state: State; analysis: Analysis; onOpen: OpenWork; forecast: () => void; insights: () => void; children: ReactNode
}) {
  const exceptions = casesOf(state).filter(item => item.status === 'human' || item.status === 'bank').length
  const notYetOverdue = analysis.balance - analysis.overdue
  const overdueShare = analysis.balance > 0 ? Math.round(analysis.overdue / analysis.balance * 100) : 0
  const priorityRenewals = analysis.renewals.filter(contract => daysBetween(state.today, contract.renewal) <= 30).length
  return <>
    <Header title="סקירת מנהלים" subtitle="מצב הגבייה, חשיפה לחובות והחלטות לתקופה הקרובה" />
    <div className="kpi-grid manager-kpis">
      <CardLink icon={<Wallet size={19} />} label="סך היתרות לתשלום" value={<Money value={analysis.balance} />} note={`${money(notYetOverdue)} שמועד התשלום שלהם טרם עבר`} tone="teal" onClick={() => onOpen('pending')} />
      <CardLink icon={<CircleAlert size={19} />} label="מתוך הסך · יתרה באיחור" value={<Money value={analysis.overdue} />} note={`${overdueShare}% מסך היתרות לתשלום`} tone="orange" onClick={() => onOpen('late')} />
      <CardLink icon={<Flag size={19} />} label="ממתין לצוות הכספים או לאימות בבנק" value={exceptions} note="אירועים שמחכים לבדיקה או החלטה" tone="rose" onClick={() => onOpen('exceptions')} />
    </div>
    <section className="card detail-card"><SectionTitle title="מה דורש תשומת לב" />
      <div className="manager-actions">
        <div><p>{analysis.late.length ? analysis.late.length === 1 ? 'חשבונית אחת עברה את מועד התשלום.' : `${analysis.late.length} חשבוניות עברו את מועד התשלום.` : 'אין חשבוניות שחלף מועד התשלום שלהן.'}</p><button className="link" onClick={insights}>לניתוח והמלצות</button></div>
        <div><p>{priorityRenewals ? `${priorityRenewals} חוזים עומדים להתחדש ב־30 הימים הקרובים.` : 'אין חידושי חוזים ב־30 הימים הקרובים.'}</p><button className="link" onClick={() => onOpen('renewals')}>לפירוט חידושים</button></div>
        <div><p>לפי מועדי פירעון והתחייבויות לתשלום, אפשר לראות כמה כסף צפוי להיכנס בכל תקופה.</p><button className="link" onClick={forecast}>לתחזית התקבולים</button></div>
      </div>
    </section>
    {children}
    <div className="chart-layout"><CashTrend state={state} /><UpcomingReceipts state={state} onForecast={forecast} /></div>
    <RenewalSummary state={state} analysis={analysis} onOpen={onOpen} />
  </>
}
