import { portfolio } from './portfolio'
import type { OpenWork } from './Dashboard'
import type { State } from './types'
import { Activity, ChevronLeft } from './SignalIcon'
import { Money } from './ui'

export function PortfolioMonitor({ state, open }: { state: State; open: OpenWork }) {
  const groups = portfolio(state)
  return <section className="portfolio-monitor" aria-labelledby="portfolio-monitor-title">
    <header><Activity size={23} /><div><h2 id="portfolio-monitor-title">מצב תיקי הגבייה</h2>
      <p>יתרות בחשבוניות שבטיפול ותקבולים בתיקים שנסגרו ב־30 הימים האחרונים</p></div></header>
    <div className="portfolio-stages">{groups.slice(0, 6).map(group =>
      <button key={group.id} onClick={() => open(group.id)}>
        <span>{group.label}</span><strong>{group.count}</strong><Money value={group.amount} />
        <ChevronLeft size={15} />
      </button>)}</div>
    <div className="portfolio-warnings"><span>התראות · עשויות לכלול תיקים שכבר נספרו למעלה</span>
      {groups.slice(6).map(group => <button key={group.id} onClick={() => open(group.id)}>
        {group.label} <strong>{group.count}</strong> · <Money value={group.amount} />
      </button>)}</div>
  </section>
}
