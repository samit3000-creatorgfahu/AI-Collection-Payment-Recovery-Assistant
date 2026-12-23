import { useViewState } from './viewHistory'
import { ArrowLeft, Clock, Filter as FilterIcon, ListChecks } from './SignalIcon'
import { useRef } from 'react'
import { operationalSummary, regions, tiers, type Exposure } from './analytics'
import type { Invoice, State } from './types'
import { Empty, formatDate, Header, Money, SectionTitle } from './ui'

const invoiceCount = (count: number) => count === 1 ? 'חשבונית אחת' : count + ' חשבוניות'

type Bucket = { key: string; label: string; amount: number; rows: Exposure[] }

function ExposureChart({ title, subtitle, groups, current, inspect, tone }: {
  title: string; subtitle: string; groups: Bucket[]; current: string; inspect: (key: string) => void; tone: string
}) {
  const maximum = Math.max(1, ...groups.map(group => group.amount))
  return <section className="card detail-card insight-card">
    <SectionTitle title={title} subtitle={subtitle} />
    <ul className="exposure-bars" aria-label={title}>{groups.map(group => <li key={group.key}>
      <button type="button" className="exposure-bar" aria-pressed={current === group.key}
        disabled={!group.rows.length} onClick={() => inspect(group.key)}>
        <span>{group.label}<small>{invoiceCount(group.rows.length)}</small></span>
        <strong><Money value={group.amount} /></strong>
        <span className="insight-track" aria-hidden="true"><i className={'chart-tone-' + tone} style={{ width: group.amount / maximum * 100 + '%' }} /></span>
      </button>
    </li>)}</ul>
  </section>
}

export default function InsightsPage({ state, openCustomer, openCase, openInvoice }: {
  state: State; openCustomer: (id: string) => void; openCase: (id: string) => void; openInvoice: (invoice: Invoice, customerId: string) => void
}) {
  const [region, setRegion] = useViewState('region', '')
  const [tier, setTier] = useViewState('tier', '')
  const [selected, select] = useViewState('selected', '')
  const detail = useRef<HTMLElement>(null)
  const insight = operationalSummary(state, region, tier)
  const top = insight.ranking[0]
  const actions = insight.actions.filter(group => group.key !== 'monitor' && group.rows.length > 0)
  const active = [...insight.aged, ...insight.actions].find(group => group.key === selected)
  const displayed = active?.rows ?? insight.rows
  const inspect = (key: string) => {
    select(key)
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }))
  }
  const open = (row: Exposure) => row.item ? openCase(row.item.id) : openInvoice(row.invoice, row.customer.id)
  return <>
    <Header title="ניתוח ותובנות" subtitle="מצב הגבייה והצעדים הבאים לצוות הכספים" />
    <section className="card detail-card insight-scope">
      <SectionTitle title="תמונת מצב" subtitle={'נכון ל־' + formatDate(state.today)}><FilterIcon className="section-icon" size={18} /></SectionTitle>
      <div className="inline-actions insight-filters">
        <label className="field"><span>אזור</span><select aria-label="אזור" value={region} onChange={event => { setRegion(event.target.value); select('') }}>
          <option value="">כל האזורים</option>{regions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label className="field"><span>חשיבות לקוח</span><select aria-label="חשיבות לקוח" value={tier} onChange={event => { setTier(event.target.value); select('') }}>
          <option value="">כל הדרגות</option>{tiers.map(item => <option key={item}>{item}</option>)}</select></label>
        <span>{insight.customers.length} לקוחות · {insight.rows.length} חשבוניות פתוחות</span>
      </div>
      <div className="insight-headlines">
        <article><small>יתרה פתוחה</small><strong><Money value={insight.total} /></strong></article>
        <article><small>מתוכה בפיגור</small><strong><Money value={insight.overdue} /></strong><span>{invoiceCount(insight.lateCount)}</span></article>
        <article><small>הלקוח עם היתרה הגבוהה ביותר</small>{top ? <>
          <button className="link" onClick={() => openCustomer(top.customer.id)}><bdi>{top.customer.name}</bdi><ArrowLeft size={15} /></button>
          <span><Money value={top.amount} /></span></> : <strong>—</strong>}</article>
      </div>
    </section>
    <section className="card detail-card"><SectionTitle title="המלצות לפעולה" subtitle="בחרו המלצה כדי לפתוח את החשבוניות הרלוונטיות." >
      <ListChecks className="section-icon" size={21} />
    </SectionTitle>
      {actions.length ? <ol className="insight-recommendations">{actions.map(group => <li key={group.key}>
        <div><strong>{group.action}</strong><p>{group.detail}</p></div>
        <div><strong><Money value={group.amount} /></strong><small>יתרה פתוחה</small></div>
        <button className="button secondary" onClick={() => inspect(group.key)}>
          {invoiceCount(group.rows.length)} <ArrowLeft size={15} />
        </button>
      </li>)}</ol> : <Empty>אין פעולות שדורשות קדימות בקבוצה שנבחרה.</Empty>}
      {insight.followup && <div className="insight-next"><Clock size={17} /><div><strong>הבדיקה המתוזמנת הקרובה</strong>
        <p>{formatDate(insight.followup.item!.nextAt)} · {insight.followup.item!.next}</p></div>
        <button className="link" onClick={() => open(insight.followup!)}><bdi>{insight.followup.customer.name}</bdi><ArrowLeft size={15} /></button></div>}
    </section>
    <div className="case-columns insight-layout">
      <ExposureChart title="יתרה בפיגור לפי ימי איחור" subtitle="הסכום ומספר החשבוניות בכל קבוצת איחור."
        groups={insight.aged} current={selected} inspect={inspect} tone="gold" />
      <ExposureChart title="יתרה פתוחה לפי הצעד הבא" subtitle="כל חשבונית משויכת לקבוצה אחת לפי הטיפול הנדרש."
        groups={insight.actions} current={selected} inspect={inspect} tone="mint" />
    </div>
    <section ref={detail} className="card work-card insight-detail">
      <SectionTitle title={active?.label ?? 'חשבוניות בקבוצה'} subtitle={`${invoiceCount(displayed.length)} · לפי יתרה פתוחה`}>
        {active && <button className="button secondary" onClick={() => select('')}>כל החשבוניות</button>}
      </SectionTitle>
      {displayed.length ? <div className="table-scroll"><table className="data-table" aria-label="חשבוניות לניתוח"><thead><tr>
        <th>לקוח וחשבונית</th><th>יתרה פתוחה</th><th>ימי פיגור</th><th>הצעד הבא</th>
      </tr></thead><tbody>{displayed.map(row => <tr key={row.invoice.id}><td><button className="link" onClick={() => open(row)}>
        <bdi>{row.customer.name}</bdi><ArrowLeft size={14} /></button><small className="table-sub"><bdi>{row.invoice.id}</bdi></small></td>
        <td><Money value={row.balance} /></td><td>{row.overdue || '—'}</td><td><span className="cell-wrap">
          {row.item?.task?.request || row.item?.next || 'מעקב במועד הפירעון'}{row.item?.task?.owner ? ' · ' + row.item.task.owner : ''}
        </span></td></tr>)}</tbody></table></div> : <Empty>אין חשבוניות פתוחות בקבוצה שנבחרה.</Empty>}
    </section>
  </>
}
