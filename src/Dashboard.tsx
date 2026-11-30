import { Activity, ArrowLeft, CalendarDays, CircleAlert, Flag, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { analyze, daysBetween } from './engine'
import { CardLink, Header, Money, money, SectionTitle } from './ui'
import { CaseOverview, RecentActivity, casesOf } from './Collection'
import type { CaseStatus } from './automationTypes'
import type { State } from './types'

type Analysis = ReturnType<typeof analyze>
export type Filter = 'all' | 'pending' | 'late' | 'risk' | 'exceptions' | 'renewals' | CaseStatus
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

function Aging({ state, analysis, onOpen }: { state: State, analysis: Analysis, onOpen: OpenWork }) {
  const ages = [
    { label: 'מועד התשלום טרם עבר', color: 'sage', valid: (age: number) => age <= 0 },
    { label: '1–14 ימים', color: 'gold', valid: (age: number) => age > 0 && age <= 14 },
    { label: '15–30 ימים', color: 'peach', valid: (age: number) => age > 14 && age <= 30 },
    { label: '31+ ימים', color: 'red', valid: (age: number) => age > 30 },
  ].map(item => ({ ...item, value: analysis.invoices.filter(row => row.invoice.reviewed !== 'invalid' && row.balance > 0 &&
    item.valid(daysBetween(row.due, state.today))).reduce((sum, row) => sum + row.balance, 0) }))
  return <section className="card aging-card">
    <SectionTitle title="יתרות לפי זמן האיחור" subtitle="כמה כסף טרם שולם וכמה זמן עבר ממועד התשלום" />
    <div className="aging-total"><Money value={analysis.balance} /><span>כל הסכומים שטרם שולמו</span></div>
    <div className="segments" aria-hidden="true">{ages.filter(a => a.value > 0).map(item => <i key={item.label} className={item.color}
      style={{ flexGrow: item.value }} />)}</div>
    <div className="aging-rows">{ages.map(item => <div key={item.label}><span><i className={item.color} />{item.label}</span><Money value={item.value} /></div>)}</div>
    <button className="link aging-link" onClick={() => onOpen('late')}>לחשבוניות באיחור <ArrowLeft size={15} /></button>
  </section>
}

export default function Dashboard({ state, analysis, onOpen, onCase, controls }: {
  state: State, analysis: Analysis, onOpen: OpenWork, onCase: (id: string) => void, controls: ReactNode
}) {
  return <>
    <Header title="סקירת גבייה" subtitle="תיקי הגבייה שהמערכת מנהלת והפעולות האחרונות שביצעה" >{controls}</Header>
    <CaseOverview state={state} open={onOpen} />
    <section className="card work-card activity-card"><SectionTitle title="עבודה אוטומטית אחרונה" subtitle="מיילים, החלטות ועדכונים אחרונים">
      <button className="button secondary" onClick={() => onOpen('all')}>לכל אירועי הגבייה <ArrowLeft size={15} /></button>
    </SectionTitle><RecentActivity state={state} open={onCase} /></section>
    <div className="kpi-grid financial-kpis">
      <CardLink icon={<Wallet size={19} />} label="יתרות פתוחות" value={<Money value={analysis.balance} />} note={`${money(analysis.overdue)} מתוכם טרם שולמו אחרי המועד`} tone="teal" onClick={() => onOpen('pending')} />
      <CardLink icon={<CircleAlert size={19} />} label="חשבוניות באיחור" value={analysis.late.length} note="מועד התשלום עבר ונשאר חוב" tone="orange" onClick={() => onOpen('late')} />
      <CardLink icon={<Flag size={19} />} label="לקוחות בסיכון" value={analysis.flagged.length} note={`${analysis.flagged.filter(card => card.risk === 'גבוה').length} בסיכון גבוה`} tone="rose" onClick={() => onOpen('risk')} />
      <CardLink icon={<Activity size={19} />} label="חריגות לטיפול" value={casesOf(state).filter(item => ['human', 'bank'].includes(item.status)).length} note="בירורים ואישורים פתוחים" tone="lavender" onClick={() => onOpen('exceptions')} />

    </div>
    <RenewalSummary state={state} analysis={analysis} onOpen={onOpen} />
    <div className="chart-layout"><CashTrend state={state} /><Aging state={state} analysis={analysis} onOpen={onOpen} /></div>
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

export function ManagerDashboard({ state, analysis, onOpen, forecast, insights }: {
  state: State; analysis: Analysis; onOpen: OpenWork; forecast: () => void; insights: () => void
}) {
  const exceptions = casesOf(state).filter(item => item.status === 'human' || item.status === 'bank').length
  const overdueShare = analysis.balance > 0 ? Math.round(analysis.overdue / analysis.balance * 100) : 0
  const priorityRenewals = analysis.renewals.filter(contract => daysBetween(state.today, contract.renewal) <= 30).length
  return <>
    <Header title="סקירת מנהלים" subtitle="מצב הגבייה, חשיפה לחובות והחלטות לתקופה הקרובה" />
    <div className="kpi-grid manager-kpis">
      <CardLink icon={<Wallet size={19} />} label="יתרות פתוחות" value={<Money value={analysis.balance} />} note="כל הסכומים שטרם שולמו" tone="teal" onClick={() => onOpen('pending')} />
      <CardLink icon={<CircleAlert size={19} />} label="יתרה באיחור" value={<Money value={analysis.overdue} />} note={`${overdueShare}% מהיתרה הפתוחה עברו את מועד התשלום`} tone="orange" onClick={() => onOpen('late')} />
      <CardLink icon={<Flag size={19} />} label="ממתין לצוות הכספים או לאימות בבנק" value={exceptions} note="אירועים שמחכים לבדיקה או החלטה" tone="rose" onClick={() => onOpen('exceptions')} />
    </div>
    <section className="card detail-card"><SectionTitle title="מה דורש תשומת לב" />
      <div className="manager-actions">
        <div><p>{analysis.late.length ? <><Money value={analysis.overdue} /> טרם שולמו אחרי המועד, ב־{analysis.late.length} חשבוניות.</> : 'אין חשבוניות שחלף מועד התשלום שלהן.'}</p><button className="link" onClick={insights}>לניתוח והמלצות</button></div>
        <div><p>{priorityRenewals ? `${priorityRenewals} חוזים עומדים להתחדש ב־30 הימים הקרובים.` : 'אין חידושי חוזים ב־30 הימים הקרובים.'}</p><button className="link" onClick={() => onOpen('renewals')}>לפירוט חידושים</button></div>
        <div><p>לפי מועדי פירעון והתחייבויות לתשלום, אפשר לראות כמה כסף צפוי להיכנס בכל תקופה.</p><button className="link" onClick={forecast}>לתחזית התקבולים</button></div>
      </div>
    </section>
    <div className="chart-layout"><CashTrend state={state} /><Aging state={state} analysis={analysis} onOpen={onOpen} /></div>
  </>
}
