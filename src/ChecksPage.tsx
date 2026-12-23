import { ArrowLeft, CalendarRange, Plus } from './SignalIcon'
import { checks, extendedChecks } from './checks'
import { CaseBadge } from './Collection'
import type { State } from './types'
import { Header, SectionTitle } from './ui'

export default function ChecksPage({ state, open, forecast, intake, addExtended }: {
  state: State; open: (id: string) => void; forecast: () => void; intake: () => void; addExtended: () => void
}) {
  return <>
    <Header title="סביבת בדיקה" subtitle="כאן אפשר להתנסות בתרחישי גבייה. השינויים נשארים בסביבת הבדיקה עד שחוזרים לנתוני העבודה.">
      <button className="button secondary" onClick={intake}><Plus size={17} />הזנת נתונים</button>
    </Header>
    <section className="card work-card"><SectionTitle title="מסלולי גבייה" subtitle="הבדיקה מתבצעת בסביבה נפרדת. אפשר לערוך ולהתקדם בלי לשנות את נתוני העבודה.">
      <div className="inline-actions"><button className="button secondary" onClick={forecast}><CalendarRange size={16} />בדיקת תכנון תזרים</button>
        <button className="button secondary" onClick={addExtended}>טעינת תרחישים מתקדמים</button></div></SectionTitle>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>מה לבדוק</th><th>עסק וחשבונית</th><th>מצב נוכחי</th><th>איפה לבדוק</th></tr></thead>
        <tbody>{[...checks, ...extendedChecks.filter(check => state.invoices.some(invoice => invoice.id === check.invoice))].map(check => {
          const item = state.workflow?.cases[check.invoice]
          const customer = item && state.customers.find(row => row.id === item.customerId)
          return <tr key={check.invoice}><td><strong>{check.name}</strong></td><td>{item ? <button className="link" onClick={() => open(item.id)}>
            <bdi>{customer?.name || item.customerId}</bdi><ArrowLeft size={14} /></button> : '—'}
            <small className="table-sub"><bdi>{check.invoice}</bdi></small></td><td>{item ? <CaseBadge status={item.status} /> : 'טרם נפתח'}</td>
            <td><span className="cell-wrap">{check.evidence}</span></td></tr>
        })}</tbody>
      </table></div>
    </section>
  </>
}
