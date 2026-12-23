import { useViewState } from './viewHistory'
import { strategyLabels } from './feedback'
import { useMemo } from 'react'
import { historicalMetrics } from './historicalMetrics'
import { managementFacts } from './agent'
import { daysBetween, shift } from './engine'
import { Empty, formatDate, Money, SectionTitle } from './ui'
import { owners, type State } from './types'

export function ManagementMetrics({ state, openCase, openCustomer, openInvoice, openOperations }: {
  state: State; openCase: (id: string) => void; openCustomer: (id: string) => void;
  openInvoice: (id: string) => void; openOperations: () => void;
}) {
  const [range, setRange] = useViewState('range', 30)
  const [age, setAge] = useViewState('age', '')
  const start = shift(state.today, 1 - range)
  const facts = useMemo(() => managementFacts(state, start, state.today), [state, start])
  const history = useMemo(() => historicalMetrics(state, start), [state, start])
  const strategies = Object.entries(strategyLabels).map(([id, label]) => {
    const attempts = Object.values(state.operationalMemory ?? {}).flatMap(memory => memory.attempts).filter(attempt =>
      attempt.strategy === id && attempt.date >= start && attempt.date <= state.today)
    const judged = attempts.filter(attempt => attempt.mature && attempt.delivery === 'sent')
    return { id, label, sent: attempts.filter(attempt => attempt.delivery === 'sent').length, judged: judged.length,
      replies: judged.filter(attempt => attempt.response).length, recovery: judged.filter(attempt => attempt.recovered > 0).length }
  })
  const selected = facts.ages.find(row => row.label === age)
  const percentage = (count: number, total: number) => total > 0 ? Math.round(count / total * 100) + '%' : 'אין די מידע'
  const customers = new Map(state.customers.map(customer => [customer.id, customer]))
  const contracts = new Map(state.contracts.map(contract => [contract.id, contract]))
  const openRow = (invoiceId: string) => state.workflow?.cases[invoiceId] ? openCase(invoiceId) : openInvoice(invoiceId)
  const issues = new Map<string, typeof facts.disputes>()
  for (const row of facts.disputes) {
    for (const kind of new Set(row.blockers.filter(issue => ['billing', 'service', 'entity'].includes(issue.kind)).map(issue => issue.kind))) {
      issues.set(kind, [...(issues.get(kind) ?? []), row])
    }
  }
  return <>
    <section className="card detail-card"><SectionTitle title="מדדי גבייה ותפעול" subtitle={`סכומים בדולר ארה״ב · ${formatDate(start)} עד ${formatDate(state.today)}`}>
      <label className="field ops-role"><span>טווח למדדי פעילות</span><select value={range} onChange={event => setRange(Number(event.target.value))}>
        <option value={30}>30 ימים</option><option value={90}>90 ימים</option><option value={365}>365 ימים</option></select></label>
    </SectionTitle>
    <dl className="task-grid management-indicators">
      <div><dt>תקבולים מאומתים ששויכו</dt><dd><Money value={facts.verified} /> · {facts.verifiedCount} רשומות</dd></div>
      <div><dt>התחייבויות שקוימו עד המועד</dt><dd>{percentage(facts.commitments.filter(item => item.kept).length, facts.commitments.length)}</dd></div>
      <div><dt>שיעור גבייה מיתרות באיחור בתחילת התקופה</dt><dd>{percentage(facts.recovery.verified, facts.recovery.opening)}</dd>
        <small><Money value={facts.recovery.verified} /> מתוך <Money value={facts.recovery.opening} /></small></div>
      <div><dt>שיעור יתרות באיחור</dt><dd>{percentage(facts.report.overdue, facts.report.balance)}</dd></div>
      <div><dt>יתרות בתיקים עם מחלוקת</dt><dd><Money value={facts.disputed} /> · {facts.disputes.length} תיקים</dd></div>
      <div><dt>זמן ממוצע לסגירת מחלוקת</dt><dd>{facts.resolvedDays === undefined ? 'אין די מידע' : facts.resolvedDays.toFixed(1) + ' ימים'}</dd></div>
      <div><dt>תיקים ששולמו ונסגרו ללא פעולת עובד</dt><dd>{percentage(facts.automatic, facts.completed)}</dd></div>
      <div><dt>פעילות בתקופה</dt><dd>{facts.automated} מיילים · {facts.human} פעולות צוות · {facts.failures} כשלי מסירה</dd></div>
      <div><dt>תחזית קודמת מול תקבולים מאומתים</dt><dd>{facts.forecastCheck ?
        <><Money value={facts.forecastCheck.expected} /> בתחזית · <Money value={facts.forecastCheck.verified} /> התקבלו</> : 'אין תחזית קודמת בטווח'}</dd>
        {facts.forecastCheck && <small>מהיום שאחרי {formatDate(facts.forecastCheck.date)} ועד תאריך העבודה</small>}</div>
      {history ? <>
        <div><dt>ימי מכירות פתוחות (DSO)</dt><dd>{history.dso === undefined ? 'אין חיובי מכירות בטווח' : history.dso.toFixed(1) + ' ימים'}</dd></div>
        <div><dt>יעילות גבייה (CEI)</dt><dd>{history.cei === undefined ? 'אין יתרה בת־גבייה בטווח' : history.cei.toFixed(1) + '%'}</dd></div>
      </> : <div><dt>DSO / CEI</dt><dd>אין די מידע על מכירות ויתרות פתיחה לתקופה</dd></div>}
    </dl>
    {history && <details><summary>נתוני המקור של DSO ו־CEI</summary>
      <p>יתרת פתיחה <Money value={history.opening} /> · מכירות בחשבוניות <Money value={history.sales} /> · חיובים בניכוי זיכויים <Money value={history.netSales} /> · יתרת סגירה <Money value={history.closing} /> · מסגירה, טרם באיחור <Money value={history.current} /></p>
      <p>DSO הוא ממוצע יתרות הפתיחה והסגירה חלקי חיובים ממוצעים ליום. CEI מודד כמה מהסכום שניתן היה לגבות בתקופה נסגר. המדדים מבוססים על ספר החשבוניות הסינתטי.</p>
    </details>}
    <p className="form-note">שיעור האיחור והיתרות במחלוקת מוצגים ליום העבודה. התחייבות נספרת לפי מועד היעד ונבדקת מול תשלומים שאומתו עד אותו יום. תקבולים מוצגים בניכוי החזרים.</p>
    {!!facts.commitments.length && <details><summary>תיקים שנכללו במדד ההתחייבויות</summary><div className="line-list">
      {facts.commitments.map(promise => <div key={promise.item.id + ':' + promise.messageId}><button className="link" onClick={() => openCase(promise.item.id)}><bdi>{promise.item.invoiceId}</bdi></button>
        <span>{formatDate(promise.date)} · {promise.kept ? 'קוימה' : 'טרם שולמה במלואה במועד'}</span><Money value={promise.amount} /></div>)}
    </div></details>}
    </section>
    <details className="card detail-card enterprise-disclosure"><summary>תוצאות פניות לפי אסטרטגיה</summary>
      <p>{range > 90 && 'היסטוריית הפניות מוגבלת ל־90 הימים האחרונים. '}נבדקו רק פניות שחלון המעקב שלהן הסתיים. תקבול ששויך לחשבונית נספר פעם אחת בחלון של הפנייה האחרונה שקדמה לו. המספרים מתארים מה נצפה, בלי לייחס את התקבול לפנייה.</p>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>אסטרטגיה</th><th>נשלחו</th><th>חלון מעקב הסתיים</th><th>התקבלה תשובה</th><th>נצפה תקבול מאומת</th></tr></thead>
        <tbody>{strategies.map(row => <tr key={row.id}><td>{row.label}</td><td>{row.sent}</td><td>{row.judged}</td>
          <td>{row.replies} · {percentage(row.replies, row.judged)}</td><td>{row.recovery} · {percentage(row.recovery, row.judged)}</td></tr>)}</tbody></table></div>
    </details>
    <section className="card detail-card"><SectionTitle title="יתרות לפי גיל החוב" subtitle="לחיצה על קבוצת ימים פותחת את רשומות החשבוניות." />
      <div className="aging-rows">{facts.ages.map(bucket => <div key={bucket.label}><button className="link" aria-pressed={age === bucket.label} onClick={() => setAge(age === bucket.label ? '' : bucket.label)}>{bucket.label}</button><Money value={bucket.value} /></div>)}</div>
      {selected && <><h3>{selected.label}</h3>{selected.records.length ? <div className="line-list">{selected.records.map(row => <div key={row.invoice.id}>
        <button className="link" onClick={() => openRow(row.invoice.id)}><bdi>{customers.get(contracts.get(row.invoice.contractId)?.customerId || '')?.name} · {row.invoice.id}</bdi></button>
        <Money value={row.balance} /></div>)}</div> : <Empty>אין יתרות בקבוצה זו.</Empty>}</>}
    </section>
    <div className="case-columns">
      <section className="card detail-card"><SectionTitle title="ריכוז יתרות לפי לקוח" subtitle="חמש היתרות הגבוהות ביום העבודה." />
        <div className="line-list">{facts.concentration.map(record => <div key={record.customer.id}>
          <button className="link" onClick={() => openCustomer(record.customer.id)}><bdi>{record.customer.name}</bdi></button>
          <span>{record.risk} · {percentage(record.balance, facts.report.balance)}</span><Money value={record.balance} />
        </div>)}</div>
      </section>
      <section className="card detail-card"><SectionTitle title="משימות פתוחות לפי מחלקה"><button className="link" onClick={openOperations}>למרכז התפעול</button></SectionTitle>
        <div className="line-list">{owners.map(owner => {
          const assigned = facts.rows.filter(row => row.item.status !== 'complete' && row.item.task?.owner === owner)
          const late = assigned.filter(row => row.deadline && row.deadline < state.today).length
          return <div key={owner}><strong>{owner}</strong><span>{assigned.length} פתוחות · {late} באיחור</span></div>
        })}</div>
      </section>
    </div>
    <section className="card detail-card"><SectionTitle title="חסמים חוזרים והשפעה כספית" subtitle="ממצאים מתוך התיקים. סכום עשוי להשתייך ליותר מסוג חסם אחד." />
      {issues.size ? <div className="line-list">{[...issues].map(([kind, rows]) => <div key={kind}><div>
        <strong>{kind === 'billing' ? 'פערים בחיוב' : kind === 'service' ? 'תקלות שירות' : 'בירור פרטי הישות'}</strong>
        <small>{rows.length} תיקים · עד {Math.max(...rows.flatMap(row => row.blockers.filter(issue => issue.kind === kind)
          .map(issue => daysBetween(issue.date, state.today))))} ימים פתוחים</small>
        <small>{kind === 'billing' ? 'בדקו אילו פרטי חיוב חוזרים בתיקים.' : kind === 'service' ? 'בדקו מול הצלחת לקוח את מצב הקריאות המעכבות גבייה.' : 'השוו את פרטי המשלם למסמכים שאושרו.'}</small>
        <div className="inline-actions">{rows.slice(0, 4).map(row => <button className="link" key={row.item.id} onClick={() => openCase(row.item.id)}><bdi>{row.item.invoiceId}</bdi></button>)}</div>
      </div><Money value={rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100} /></div>)}</div> : <Empty>אין כרגע מחלוקות פתוחות בקטגוריות שנמדדו.</Empty>}
    </section>
    {!!facts.deterioration.length && <section className="card detail-card"><SectionTitle title="שינוי בדפוסי התשלום"
      subtitle="השוואת שני התשלומים האחרונים לשניים שקדמו להם. סיבת השינוי דורשת בירור." />
      <div className="line-list">{facts.deterioration.map(item => <div key={item.customer.id}>
        <div><button className="link" onClick={() => openCustomer(item.customer.id)}><bdi>{item.customer.name}</bdi></button>
          <small>האיחור הממוצע התארך ב־{item.change} ימים. בדקו את רצף החשבוניות עם איש הקשר.</small>
          <div className="inline-actions">{item.evidence.map(row => <button className="link" key={row.invoice.id} onClick={() => openRow(row.invoice.id)}><bdi>{row.invoice.id}</bdi></button>)}</div></div>
      </div>)}</div>
    </section>}
  </>
}
