import { useViewState } from './viewHistory'
import {buildForecast} from './forecast'
import {money} from './ui'
import { AutomationHistory, Bot, Dispute, Landmark, ListTodo } from './SignalIcon'
import { useState, type FormEvent, type ReactNode } from 'react'
import { decisionLabels, operationalCases, type ControlCommand, type OperationalCase } from './agent'
import { canAct, collectionPolicy, roleLabels, type CollectionPolicy, type Role } from './collectionPolicy'
import { CaseBadge } from './Collection'
import { daysBetween, shift } from './engine'
import { Empty, formatDate, Header, Money, SectionTitle } from './ui'
import { owners, type Owner, type State } from './types'

type OpenCase = (id: string) => void
type OperationTab = 'agent' | 'tasks' | 'blockers' | 'payments' | 'assistant'
const tabs: Record<OperationTab, string> = {
  agent: 'פעילות הסוכן', tasks: 'המשימות לצוות', blockers: 'מחלוקות וחסמים', payments: 'תשלומים והתאמות', assistant: 'עוזר גבייה',
}
const tabIcons = { agent: AutomationHistory, tasks: ListTodo, blockers: Dispute, payments: Landmark, assistant: Bot }
const sourceLabels = { rules: 'כללים עסקיים', model: 'מודל מקומי', fallback: 'כללים לאחר כשל במודל' }
export const observationSource = (source: keyof typeof sourceLabels) => sourceLabels[source]

function CaseLink({ row, open }: { row: OperationalCase; open: OpenCase }) {
  return <><button className="link" onClick={() => open(row.item.id)}><bdi>{row.customer?.name || row.item.customerId}</bdi></button>
    <small className="table-sub"><bdi>{row.item.invoiceId || row.item.contractId}</bdi></small></>
}

export function PolicyForm({ state, role, save }: { state: State; role: Role; save: (value: CollectionPolicy) => Promise<void> }) {
  const configuration = collectionPolicy(state)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    try {
      await save({ reminderDays: Number(data.get('reminderDays')), maxReminders: Number(data.get('maxReminders')),
        preDueDays: Number(data.get('preDueDays')), adaptiveGraceDays: Number(data.get('adaptiveGraceDays')), materialApprovalAmount: Number(data.get('materialApprovalAmount')) })
    } catch (error) { setError((error as Error).message) }
  }
  return <details className="card detail-card operations-settings">
    <summary>מדיניות פניות ואישורים</summary>
    <form className="ops-policy" onSubmit={event => void submit(event)}>
      <label className="field"><span>ימים בין פניות</span><input name="reminderDays" type="number" min="1" max="30" defaultValue={configuration.reminderDays} required /></label>
      <label className="field"><span>פניות מעקב לפני הסלמה</span><input name="maxReminders" type="number" min="1" max="8" defaultValue={configuration.maxReminders} required /></label>
      <label className="field"><span>חלון פנייה מוקדמת לחשבון בסיכון</span><input name="preDueDays" type="number" min="0" max="30" defaultValue={configuration.preDueDays} required /></label>
      <label className="field"><span>סף אישור מנהלים לפריסה או דחייה (USD)</span><input name="materialApprovalAmount" type="number" min="0" max="100000000" defaultValue={configuration.materialApprovalAmount} required /></label>
      <label className="field"><span>ימים נוספים אחרי פנייה ממוקדת</span><input name="adaptiveGraceDays" type="number" min="0" max="7" defaultValue={configuration.adaptiveGraceDays ?? 0} required /></label>
      <button type="submit" className="button secondary" disabled={!canAct(role, 'policy')}>שמירת מדיניות</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
  </details>
}

function RouteForm({ row, done, submit }: { row: OperationalCase; done: () => void; submit: (command: ControlCommand) => Promise<void> }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const task = row.item.task!
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPending(true)
    setError('')
    const fields = new FormData(event.currentTarget)
    try {
      await submit({ kind: 'route', caseId: row.item.id, taskId: task.id, route: { owner: String(fields.get('owner')) as Owner,
        assignee: String(fields.get('assignee')).trim() || undefined, deadline: String(fields.get('deadline')), escalation: fields.has('escalate') } })
      done()
    } catch (error) { setError((error as Error).message) }
    finally { setPending(false) }
  }
  return <section className="card detail-card"><SectionTitle title="שיוך או הסלמת משימה" subtitle={task.request} />
    <form className="ops-policy" onSubmit={event => void save(event)}>
      <label className="field"><span>מחלקה אחראית</span><select name="owner" defaultValue={task.owner}>{owners.map(owner => <option key={owner}>{owner}</option>)}</select></label>
      <label className="field"><span>איש צוות</span><input name="assignee" maxLength={80} defaultValue={task.assignee} /></label>
      <label className="field"><span>מועד טיפול</span><input name="deadline" type="date" defaultValue={row.deadline} required /></label>
      <label className="check"><input type="checkbox" name="escalate" />סימון כהסלמה</label>
      <button className="button primary" disabled={pending}>שמירת אחריות</button>
      <button type="button" className="button secondary" onClick={done}>ביטול</button>
    </form>{error && <p className="error" role="alert">{error}</p>}
  </section>
}

type Answer = { question: string; text: string; ids: string[]; command?: ControlCommand; result?: string }
function answerQuestion(rows: OperationalCase[], question: string, context: string[], role: Role): Answer {
  const normalized = question.toLowerCase()
  const directlyNamed = rows.filter(row => [row.item.invoiceId, row.customer?.name].some(value => value && normalized.includes(value.toLowerCase())))
  const useContext = /\b(it|that case|this case)\b|בתיק הזה|אותו תיק|עליו|אותו|הזה/.test(normalized)
  const selected = directlyNamed.length ? directlyNamed : useContext ? rows.filter(row => context.includes(row.item.id)) : []
  const pause = /השה[הא]|עצור פניות|\bpause\b/.test(normalized)
  const resume = /חדש פניות|המשך פניות|\bresume\b/.test(normalized)
  if (pause || resume) {
    if (!canAct(role, 'outreach')) return { question, text: 'התפקיד הנבחר אינו מורשה לשנות את מצב הפניות.', ids: [] }
    if (selected.length !== 1 || selected[0].item.status === 'complete' || pause === resume) {
      return { question, text: 'בחרו תיק פתוח אחד. אפשר לציין שם חברה ומספר חשבונית.', ids: selected.map(row => row.item.id) }
    }
    const target = selected[0]
    return { question, text: (pause ? 'השהיית פניות שגרתיות' : 'חידוש פניות שגרתיות') + ' בתיק ' + (target.item.invoiceId || target.item.id) + ' ממתינה לאישור.',
      ids: [target.item.id], command: { kind: pause ? 'pause' : 'resume', caseId: target.item.id } }
  }
  if (selected.length) {
    return { question, text: selected.map(row => {
      const reason = row.item.task?.reason || row.blockers[0]?.tried || row.item.next
      const owner = row.item.task?.assignee || row.item.task?.owner || 'מעקב המערכת'
      const date = row.deadline ? ' · ' + formatDate(row.deadline) : ''
      return [row.item.invoiceId, row.customer?.name, reason, owner + date].filter(Boolean).join(' · ')
    }).join('\n'), ids: selected.map(row => row.item.id) }
  }
  const active = rows.filter(row => row.item.status !== 'complete')
  const filters: [RegExp, (row: OperationalCase) => boolean, string][] = [
    [/בנק|אימות|bank|verification/, row => row.item.status === 'bank', 'תיקים הממתינים לאימות בבנק'],
    [/הבטח|התחייב|promise/, row => !!row.item.promise || !!row.missed, 'תיקים עם התחייבות או התחייבות שהוחמצה'],
    [/מחלוק|חסם|dispute|blocker/, row => !!row.blockers.length, 'תיקים עם חסם פתוח'],
    [/דחו|חשוב|היום|לטיפול|משימ|urgent|priority|task|overdue|איחור/, row => !!row.item.task || !!row.overdue, 'תיקי טיפול לפי סדר עדיפות'],
  ]
  const filter = filters.find(entry => entry[0].test(normalized))
  if (!filter) return { question, text: 'אפשר לשאול על תיקים דחופים, מחלוקות, התחייבויות או אימות בבנק, או לציין שם חברה ומספר חשבונית. אפשר לבקש להשהות או לחדש פניות לתיק.', ids: [] }
  const matching = active.filter(filter[1])
  return { question, text: matching.length ? filter[2] + ' · ' + matching.length + '. מוצגים עד שישה תיקים.' : 'אין כרגע תיקים שמתאימים לשאלה.',
    ids: matching.slice(0, 6).map(row => row.item.id) }
}

function Assistant({ rows, role, control, open,state }: { state: State; rows: OperationalCase[]; role: Role; control: (command: ControlCommand) => Promise<void>; open: OpenCase }) {
  const [question, setQuestion] = useState('')
  const [answers, setAnswers] = useState<Answer[]>([])
  const [pending, setPending] = useState(false)
  const send = (query: string) => {
    if (!query.trim()) return
    let answer = answerQuestion(rows, query.trim(), answers.at(-1)?.ids ?? [], role)
    if(!answer.command && /חודש הבא|next month|טעויות חיוב|שגיאות חיוב|billing errors|מחלקה.*עיכוב/i.test(query)){
      const active=rows.filter(r=>r.item.status!=='complete'&&r.amount>0)
      if(/חודש הבא|next month/i.test(query)){
       const next=shift(state.today.slice(0,7)+'-01',32).slice(0,7)
       const flows=buildForecast(state,65,'schedule').inflows.filter(f=>f.date.startsWith(next))
       answer={question:query,text:'צפי לפי פירעון והתחייבויות בחודש '+next+' · '+money(flows.reduce((n,f)=>n+f.amount,0))+' · לא כולל חוב ללא מועד ודאי. לפירוט מלא עברו לתכנון תזרים.',ids:[...new Set(flows.map(f=>f.invoiceId).filter(id=>state.workflow?.cases[id]))].slice(0,6)}
      }else{
       const byTeam=query.includes('מחלקה')
       const totals=new Map<string,number>()
       for(const r of active)if(r.item.task&&r.overdue)totals.set(r.item.task.owner,(totals.get(r.item.task.owner)??0)+r.amount)
       const owner=[...totals].sort((a,b)=>b[1]-a[1])[0]?.[0]
       const affected=active.filter(r=>byTeam?owner&&r.item.task?.owner===owner&&r.overdue:r.blockers.some(b=>b.kind==='billing')).sort((a,b)=>b.amount-a.amount)
       answer={question:query,text:affected.length?(byTeam?'החשיפה הגבוהה ביותר באיחור משויכת ל'+owner+'. שיוך אינו הוכחה לגורם העיכוב.':'בירורי חיוב פתוחים, טרם הוכחה טעות.')+' יתרה '+money(affected.reduce((n,r)=>n+r.amount,0)):'אין רשומות תואמות.',ids:affected.slice(0,6).map(r=>r.item.id)}
      }
    }
    setAnswers(items => [...items.map(item => item.command ? { ...item, command: undefined, result: 'ההצעה הוחלפה בשאלה חדשה.' } : item), answer])
    setQuestion('')
  }
  const confirm = async (index: number, command: ControlCommand) => {
    if (pending) return
    setPending(true)
    let result: string
    try { await control(command); result = 'הפעולה נשמרה ביומן התיק.' }
    catch (error) { result = (error as Error).message }
    finally { setPending(false) }
    setAnswers(items => items.map((item, i) => i === index ? { ...item, command: undefined, result } : item))
  }
  return <section className="card detail-card"><SectionTitle title="עוזר גבייה" subtitle="תשובות המבוססות על רשומות התיקים. פעולות מתבצעות לאחר אישור ובהתאם לתפקיד." />
    <div className="inline-actions">{['אילו תיקים דחופים היום?', 'אילו תיקים מחכים לאימות בבנק?', 'איפה יש מחלוקות פתוחות?', 'כמה צפוי בחודש הבא?', 'כמה כסף מעוכב בגלל טעויות חיוב?', 'לאיזו מחלקה משויך העיכוב הגדול ביותר?'].map(query =>
      <button className="button secondary" key={query} onClick={() => send(query)} disabled={pending}>{query}</button>)}</div>
    <div className="assistant-dialogue" aria-live="polite">{answers.map((answer, index) => <article key={index}>
      <strong dir="auto">{answer.question}</strong><p className="assistant-answer" dir="auto">{answer.text}</p>
      {!!answer.ids.length && <div className="inline-actions">{answer.ids.map(id => {
        const row = rows.find(candidate => candidate.item.id === id)
        return row && <button className="link" key={id} onClick={() => open(id)}><bdi>{row.customer?.name} · {row.item.invoiceId || row.item.id}</bdi></button>
      })}</div>}
      {answer.command && <div className="inline-actions"><button className="button primary" disabled={pending} onClick={() => void confirm(index, answer.command!)}>אישור הפעולה</button>
        <button className="button secondary" disabled={pending} onClick={() => setAnswers(items => items.map((item, i) => i === index ? { ...item, command: undefined, result: 'ההצעה בוטלה.' } : item))}>ביטול</button></div>}
      {answer.result && <p role="status">{answer.result}</p>}
    </article>)}</div>
    <form className="assistant-form" onSubmit={event => { event.preventDefault(); send(question) }}>
      <label className="field"><span>שאלה או בקשת פעולה</span><input value={question} maxLength={300} onChange={event => setQuestion(event.target.value)} placeholder="מה מעכב את INV-2401?" /></label>
      <button className="button primary" disabled={!question.trim() || pending}>שליחה לעוזר</button>
    </form>
  </section>
}

export function CollectionOperations({ state, role, setRole, control, toggle, evaluate, open, bank, checking, model, setModel }: {
  state: State; role: Role; setRole: (role: Role) => void; control: (command: ControlCommand) => Promise<void>;
  toggle: () => Promise<void>; evaluate: () => Promise<void>;
  open: OpenCase; bank: ReactNode; checking: boolean; model: boolean; setModel: (value: boolean) => void;
}) {
  const [tab, setTab] = useViewState<OperationTab>('tab', 'agent')
  const [filter, setFilter] = useViewState('filter', '')
  const [owner, setOwner] = useViewState('owner', '')
  const [taskSearch, setTaskSearch] = useViewState('taskSearch', '')
  const [taskSort, setTaskSort] = useViewState('taskSort', 'priority')
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const rows = operationalCases(state)
  const active = rows.filter(row => row.item.status !== 'complete')
  const tasks = active.filter(row => row.item.task && (!owner || row.item.task.owner === owner) &&
    [row.customer?.name, row.item.invoiceId, row.item.task.request, row.item.task.assignee].join(' ').toLowerCase().includes(taskSearch.trim().toLowerCase()))
  if (taskSort === 'deadline') tasks.sort((a, b) => a.deadline.localeCompare(b.deadline) || b.priority - a.priority)
  if (taskSort === 'amount') tasks.sort((a, b) => b.amount - a.amount || b.priority - a.priority)
  const blockers = active.filter(row => row.blockers.length)
  const actions = rows.flatMap(row => row.item.steps.filter(step => step.id.startsWith('out:') || step.id.startsWith('worker:') ||
    step.id.startsWith('control:') || step.id.includes(':late:') || /נכשל|כשל מסירה/.test(step.title)).map(step => ({ row, step })))
    .sort((a, b) => b.step.date.localeCompare(a.step.date))
  const failed = new Set(actions.filter(({ step }) => /נכשל|כשל מסירה/.test(step.title)).map(({ row }) => row.item.id))
  const route = tasks.find(row => row.item.id === editing)
  const run = async (action: () => Promise<void>) => {
    setError('')
    setPending(true)
    try { await action() } catch (error) { setError((error as Error).message) } finally { setPending(false) }
  }
  return <>
    <Header title="מרכז תפעול הגבייה" subtitle={`תיקי גבייה, משימות והחלטות לפי הרשומות נכון ל־${formatDate(state.today)}`}>
      <label className="field ops-role"><span>תפקיד בסימולציה</span><select value={role} onChange={event => setRole(event.target.value as Role)}>
        {Object.entries(roleLabels).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
    </Header>
    <div className="tabs ops-tabs" aria-label="סביבות תפעול">{Object.entries(tabs).map(([id, title]) => {
      const Icon = tabIcons[id as OperationTab]
      return <button className="tab-with-icon" key={id} aria-pressed={tab === id}
        onClick={() => { setTab(id as OperationTab); setError('') }}><Icon size={17} />{title}</button>
    })}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {tab === 'agent' && <>
      <section className="card detail-card">
        <SectionTitle title={state.auto ? 'הטיפול האוטומטי פעיל' : 'הטיפול האוטומטי מושהה'} subtitle="הטיפול מתקדם בעת שינוי ברשומות או בקידום שעון העבודה. משלוח המיילים מקומי." />
        <div className="inline-actions">
          <button className="button primary" disabled={pending || !canAct(role, 'policy')} onClick={() => void run(toggle)}>
            {state.auto ? 'השהיית הסוכן' : 'חידוש הסוכן'}</button>
          <button className="button secondary" disabled={pending || !state.auto || !canAct(role, 'outreach')} onClick={() => void run(evaluate)}>בדיקה מחדש של תיקים</button>
          {checking && <label className="check"><input type="checkbox" checked={model} onChange={event => setModel(event.target.checked)} />
            ניתוח תשובות באמצעות מודל מקומי</label>}
        </div>
      </section>
      <section className="card work-card"><SectionTitle title="צעד הבא בתיקים" subtitle="תעדוף לפי יתרה, מועד, חסם, חשיבות והתחייבויות שלא קוימו." />
        <div className="filters"><select aria-label="מצב הפעילות" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">כל התיקים הפעילים</option><option value="scheduled">מתוזמנים</option><option value="blocked">דורשים טיפול</option>
          <option value="failed">נרשם כשל</option><option value="processing">בטיפול המערכת</option><option value="paused">פניות מושהות</option><option value="complete">הושלמו</option></select></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>עסק וחשבונית</th><th>יתרה</th><th>צעד הבא</th><th>מקור ההחלטה</th><th>פעולה</th></tr></thead><tbody>
          {(filter === 'complete' ? rows.filter(row => row.item.status === 'complete') : active.filter(row => filter === 'scheduled' ? !!row.deadline && !row.item.task :
            filter === 'blocked' ? !!row.item.task : filter === 'failed' ? failed.has(row.item.id) : filter === 'processing' ? row.item.status === 'working' : filter === 'paused' ? !!row.item.outreachPaused : true)).map(row => {
            const last = row.item.observations?.at(-1)
            const decision = row.item.decisions?.at(-1)
            return <tr key={row.item.id}><td><CaseLink row={row} open={open} /></td><td><Money value={row.amount} /></td>
              <td><span className="cell-wrap">{decision?.next || row.item.next}</span>{row.deadline && <small className="table-sub">{formatDate(row.deadline)}</small>}</td>
              <td>{last ? observationSource(last.source) : 'כללים עסקיים'}
                {last?.confidence !== undefined && <small className="table-sub">ביטחון המודל {Math.round(last.confidence * 100)}%</small>}
                {decision && <small className="table-sub">{decisionLabels[decision.action]} · {decision.evidence.length} רשומות מקושרות</small>}</td>
              <td>{row.item.status !== 'complete' && <button className="link" disabled={pending || !canAct(role, 'outreach')}
                onClick={() => void run(() => control({ kind: row.item.outreachPaused ? 'resume' : 'pause', caseId: row.item.id }))}>
                {row.item.outreachPaused ? 'חידוש פניות' : 'השהיית פניות'}</button>}</td></tr>
          })}</tbody></table></div>
      </section>
      <section className="card work-card"><SectionTitle title="תוצאות פעילות אחרונות" subtitle="פעולות שנרשמו ביומן, כולל פניות, כשלים והתערבויות." />
        <div className="line-list">{actions.slice(0, 10).map(({ row, step }) => <div key={row.item.id + ':' + step.id}>
          <div><strong>{step.title}</strong><small>{formatDate(step.date)} · {step.actor}</small><small className="cell-wrap" dir="auto">{step.detail}</small></div><CaseLink row={row} open={open} />
        </div>)}</div>{!actions.length && <Empty>עדיין אין פעולות להצגה.</Empty>}
      </section>
    </>}
    {tab === 'tasks' && <>
      <section className="card work-card"><SectionTitle title="משימות שממתינות לצוות" subtitle="המשימות מסודרות לפי דחיפות והשפעה כספית." />
        <div className="filters"><input type="search" aria-label="חיפוש משימות" placeholder="חיפוש לקוח, חשבונית או משימה" value={taskSearch} onChange={event => setTaskSearch(event.target.value)} />
          <select aria-label="מיון משימות" value={taskSort} onChange={event => setTaskSort(event.target.value)}>
            <option value="priority">לפי עדיפות</option><option value="deadline">לפי מועד טיפול</option><option value="amount">לפי יתרה</option>
          </select><select aria-label="מחלקה אחראית"  value={owner} onChange={event => setOwner(event.target.value)}>
          <option value="">כל המחלקות</option>{owners.map(value => <option key={value}>{value}</option>)}</select></div>
        {tasks.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>עסק ותיק</th><th>פעולה נדרשת</th><th>אחריות ומועד</th><th>יתרה בתיק</th><th>ניהול משימה</th></tr></thead>
          <tbody>{tasks.map(row => <tr key={row.item.id}><td><CaseLink row={row} open={open} /></td><td className="ops-task-detail"><strong className="cell-wrap">{row.item.task!.request}</strong><small className="table-sub cell-wrap">{row.item.task!.reason}</small></td>
            <td>{row.item.task!.owner}{row.item.task!.assignee && <small className="table-sub">{row.item.task!.assignee}</small>}
              <small className="table-sub">{formatDate(row.deadline)}{row.item.taskRoute?.escalation ? ' · הוסלמה' : ''}</small></td><td><Money value={row.amount} /></td>
            <td><button className="link" onClick={() => open(row.item.id)}>לטיפול בתיק</button>{canAct(role, 'route') && <button className="link ops-secondary-link" onClick={() => setEditing(row.item.id)}>שיוך או הסלמה</button>}</td></tr>)}</tbody></table></div> :
          <Empty>אין משימות פתוחות למחלקה שנבחרה.</Empty>}
      </section>
      {route && <RouteForm key={route.item.task!.id} row={route} done={() => setEditing('')} submit={control} />}
    </>}
    {tab === 'blockers' && <section className="card work-card"><SectionTitle title="מחלוקות וחסמים פתוחים" subtitle="היתרה משויכת לתיק. לתיק יכולים להיות כמה חסמים." />
      {blockers.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>תיק</th><th>סיבה וראיות</th><th>זמן פתוח</th><th>אחראי</th><th>יתרה בתיק</th></tr></thead><tbody>
        {blockers.flatMap(row => row.blockers.map(issue => <tr key={row.item.id + ':' + issue.id}><td><CaseLink row={row} open={open} /></td>
          <td className="ops-task-detail"><strong>{issue.title}</strong><small className="table-sub cell-wrap">{issue.tried}</small></td><td>{daysBetween(issue.date, state.today)} ימים</td>
          <td>{row.item.task?.issueId === issue.id ? row.item.task.assignee || row.item.task.owner : <CaseBadge status={row.item.status} />}</td><td><Money value={row.amount} /></td></tr>))}
      </tbody></table></div> : <Empty>אין חסמים פתוחים.</Empty>}
    </section>}
    {tab === 'payments' && <>
      <section className="card work-card"><SectionTitle title="דיווחי תשלום בבירור" subtitle="דיווח לקוח מקושר לתיק. הכנסה בפועל נקבעת אחרי אימות ושיוך." />
        {rows.some(row => row.item.paymentReported && row.item.status !== 'complete') ? <div className="line-list">
          {active.filter(row => row.item.paymentReported || row.item.status === 'bank').map(row => <div key={row.item.id}>
            <div><CaseLink row={row} open={open} /><small><bdi>{row.item.paymentReference}</bdi></small></div><CaseBadge status={row.item.status} /><Money value={row.amount} />
          </div>)}</div> : <Empty>אין דיווחים פתוחים.</Empty>}
      </section>{bank}
    </>}
    {tab === 'assistant' && <Assistant state={state} rows={rows} role={role} control={control} open={open} />}
  </>
}

