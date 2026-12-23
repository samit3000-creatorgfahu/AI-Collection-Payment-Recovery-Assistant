import { useViewState } from './viewHistory'
import { CaseWorkflow } from './CaseWorkflow'
import { resolvePermission, taskDeadline } from './agent'
import { canAct, collectionPolicy, type Role } from './collectionPolicy'
import { ArrowLeft, Bot, Check, CircleAlert, Download, FileText, Inbox, Landmark, Mail as MailIcon, PaymentPromise, Plus } from './SignalIcon'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Allocation, Attachment, BankEntry, CaseDocument, CaseStatus, CollectionCase } from './automationTypes'
import { caseLabels } from './automationTypes'
import { demoPayment, paymentProofsForCase, proofsForBank } from './automation'
import type { State } from './types'
import { CardLink, Empty, formatDate, Money, money, SectionTitle } from './ui'

const activityTitle = (label: string) => label === 'חסם שירות' ? 'תקלה בשירות שעליה דיווח הלקוח' : label

export const casesOf = (state: State) => Object.values(state.workflow?.cases ?? {})
export type MailInput = { id: string; address: string; body: string; subject: string; attachment?: Attachment; documentReference?: string }
export type BankInput = Parameters<typeof import('./automation').addBankEntry>[1]

const statusTone: Record<CaseStatus, string> = { working: 'blue', waiting: 'muted', bank: 'medium', human: 'high', complete: 'low' }
const icons = { working: Bot, waiting: Inbox, bank: Landmark, human: CircleAlert, complete: Check }
const notes = { working: 'צעדים מתוזמנים והשלמות', waiting: 'מחכים לתשובה או למסמך מהלקוח', bank: 'צריך לוודא שהכסף נכנס לחשבון', human: 'הצוות צריך להשלים בדיקה או החלטה', complete: 'תהליכים שנסגרו' }
export function CaseBadge({ status }: { status: CaseStatus }) { return <span className={'pill ' + statusTone[status]}><i />{caseLabels[status]}</span> }

export function CaseOverview({ state, open }: { state: State; open: (status: CaseStatus) => void }) {
  return <div className="kpi-grid">{(Object.keys(caseLabels) as CaseStatus[]).map(status => {
    const Icon = icons[status]
    return <CardLink key={status} icon={<Icon size={19} />} label={caseLabels[status]} value={casesOf(state).filter(item => item.status === status).length}
      note={notes[status]} tone={{ working: 'teal', waiting: 'sky', bank: 'orange', human: 'rose', complete: 'lavender' }[status]} onClick={() => open(status)} />
  })}</div>
}

export function lastReply(item: CollectionCase) {
  return item.mails.findLast(mail => mail.direction === 'in')
}

function caseReference(item: CollectionCase) {
  return item.invoiceId ? 'חשבונית ' + item.invoiceId : 'חוזה ' + item.contractId
}

export function CaseTable({ state, cases, open }: { state: State; cases: CollectionCase[]; open: (id: string) => void }) {
  if (!cases.length) return <Empty>אין אירועי גבייה בתצוגה זו.</Empty>
  const rank: CaseStatus[] = ['bank', 'human', 'working', 'waiting', 'complete']
  const customers = new Map(state.customers.map(customer => [customer.id, customer]))
  const tier = (item: CollectionCase) => customers.get(item.customerId)?.tier ?? 'Tier 4'
  const closedOn = (item: CollectionCase) => item.steps.at(-1)?.date ?? ''
  return <div className="table-scroll"><table className="data-table case-table"><thead><tr>
    <th>לקוח וחשבונית</th><th>דרגת לקוח (Tier)</th><th>מצב</th><th>פעולה הבאה</th><th>תשובת לקוח אחרונה</th><th><span className="sr-only">פתיחת תיק</span></th>
  </tr></thead><tbody>{[...cases].sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) ||
    (a.status === 'complete' && b.status === 'complete' ? closedOn(b).localeCompare(closedOn(a)) :
      tier(a).localeCompare(tier(b)) || (a.nextAt || state.today).localeCompare(b.nextAt || state.today))).map(item => {
    const customer = customers.get(item.customerId)
    const reply = lastReply(item)
    const outbound = item.mails.findLast(mail => mail.direction === 'out' && mail.result === 'sent')
    const pendingReply = reply && outbound && item.mails.indexOf(outbound) > item.mails.indexOf(reply)
    return <tr key={item.id}><td><button className="customer-link" onClick={() => open(item.id)}><bdi>{customer?.name || item.customerId}</bdi></button>
      <small className="table-sub">{caseReference(item)}</small></td>
      <td><bdi>{customer?.tier || '—'}</bdi></td><td><CaseBadge status={item.status} /></td><td><span className="cell-wrap">{item.next}</span>
        {item.nextAt && <small className="table-sub">{formatDate(item.nextAt)}</small>}</td>
      <td><span className="reply-preview" title={reply?.body}>{reply ? reply.body : 'לא התקבלה תשובה'}</span>
        {pendingReply && <small className="table-sub">טרם נענתה הפנייה האחרונה</small>}</td>
      <td><button className="icon-button row-action" aria-label={'פתיחת אירוע ' + (item.invoiceId || item.contractId)} onClick={() => open(item.id)}><ArrowLeft size={16} /></button></td></tr>
  })}</tbody></table></div>
}

export function RecentActivity({ state, open }: { state: State; open: (id: string) => void }) {
  const events = casesOf(state).flatMap(item => item.steps.filter(step => step.actor === 'מערכת' &&
    !['תיק גבייה נפתח', 'נשמר עדכון פנימי למנהל הלקוח'].includes(step.title)).map(step => ({ item, step })))
    .sort((a, b) => b.step.date.localeCompare(a.step.date)).slice(0, 5)
  if (!events.length) return <Empty>פעולות אוטומטיות יופיעו כאן לאחר ההרצה.</Empty>
  return <div className="activity-list">{events.map(({ item, step }) => {
    const business = state.customers.find(customer => customer.id === item.customerId)?.name || item.customerId
    return <div key={item.id + ':' + step.id}>
      <span className="activity-icon"><Bot size={17} /></span>
      <button className="link activity-case-link" onClick={() => open(item.id)}>
        <bdi>{business}</bdi><small>{caseReference(item)}</small>
      </button>
      <div><strong>{activityTitle(step.title)}</strong><p dir="auto">{step.detail}</p></div>
    </div>
  })}</div>
}

function escape(text: string) {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}
function download(doc: CaseDocument, state: State) {
  const invoices = doc.caseIds.map(id => state.workflow?.cases[id]?.invoiceId).filter(Boolean).join(', ')
  const bank = state.workflow?.bank.find(bank => bank.documentId === doc.id)
  const invoice = state.invoices.find(invoice => invoice.id === doc.reference)
  const name = bank?.payer || invoice?.billingName || ''
  const text = '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>' + escape(doc.title) +
    '</title><style>body{font:18px Arial;max-width:650px;margin:64px auto;padding:20px;color:#172840}p{line-height:1.6}</style>' +
    '<h1>' + escape(doc.title) + '</h1><p>Vicarius · מסמך תרגול</p><p>תאריך: ' + escape(doc.date) +
    '</p><p>ישות משלמת: ' + escape(name) + '</p><p>חשבוניות: <bdi>' + escape(invoices) +
    '</bdi></p><p>אסמכתה: <bdi>' + escape(doc.reference ?? '') + '</bdi></p><p>סכום: <bdi>' +
    (doc.amount === undefined ? '—' : money(doc.amount)) + '</bdi></p>' +
    (bank ? '<p>תאריך תנועת בנק: ' + escape(bank.date) + '</p><p>שיוכים: ' +
      bank.allocations.map(part => '<bdi>' + escape(part.invoiceId) + ' · ' + money(part.amount) + '</bdi>').join(', ') + '</p>' : '') + '</html>'
  const file = doc.file?.blob || new Blob([text], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = doc.file?.name || (doc.reference || doc.id) + '.html'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function DocButton({ doc, state }: { doc: CaseDocument; state: State }) {
  return <button className="link document-link" onClick={() => download(doc, state)}><Download size={15} />{doc.title}</button>
}

function PaymentDetails({ state, item }: { state: State; item: CollectionCase }) {
  const finance = state.workflow?.finance[item.invoiceId]
  const invoice = state.invoices.find(row => row.id === item.invoiceId)
  const customer = state.customers.find(row => row.id === item.customerId)
  if (!invoice) return null
  const proofs = paymentProofsForCase(state, item)
  const activeVoucher = item.issues.some(issue => issue.kind === 'payment' && !issue.resolved)
  const blocked = item.issues.some(issue => !issue.resolved && ['billing', 'entity', 'service', 'deferral'].includes(issue.kind))
  return <section className="card detail-card payment-details">
    <SectionTitle title="פרטי תשלום ואסמכתה" subtitle="העברה בנקאית"><Landmark className="section-icon" size={20} /></SectionTitle>
    <dl className="task-grid">
      <div><dt>העסק המשלם</dt><dd><bdi>{customer?.payer || 'טרם הוגדר'}</bdi></dd></div>
      <div><dt>יתרה פתוחה · USD</dt><dd>{finance ? <Money value={finance.balance} /> : '—'}</dd></div>
      <div><dt>מוטב וחשבון להעברה</dt><dd><bdi>{demoPayment.beneficiary} · {demoPayment.account}</bdi></dd></div>
      <div><dt>מה לציין בהערת ההעברה</dt><dd><bdi>{invoice.id}</bdi></dd></div>
    </dl>
    {proofs.length ? <div className="line-list">{proofs.map(doc => <div key={doc.id}><FileText size={17} />
      <div><strong>אסמכתה שנקלטה</strong><small><bdi>{doc.reference}</bdi> · {formatDate(doc.date)}</small></div><DocButton doc={doc} state={state} /></div>)}</div> :
      <p className="form-note">{activeVoucher ? 'חסר קובץ אסמכתה עם מספר העברה.' : 'טרם צורפה אסמכתת העברה מהמשלם.'}</p>}
    <p className="form-note">{blocked ? 'הגבייה בהמתנה לבירור החסם.' :
      activeVoucher ? 'להמשך בדיקת ההעברה, יש לצרף קובץ ולציין מספר העברה, שם משלם, תאריך וסכום.' :
        'אחרי ההעברה, המשלם מתבקש להשיב למייל עם קובץ אסמכתה, מספר העברה, שם משלם, תאריך וסכום.'}</p>
  </section>
}

export function CollectionDetail({ state, item, openCustomer, reply, compose, addBank, selectBank, resolve, simulate, role }: {
  role: Role;
  state: State; item: CollectionCase; openCustomer: () => void; reply: () => void; compose: () => void; addBank: () => void;
  selectBank: (id: string) => void; resolve: (taskId: string, result: string, accepted: boolean) => Promise<void>;
  simulate: (kind: 'bounce' | 'support') => Promise<void>
}) {
  const [selected, selectIssue] = useViewState('selected', '')
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const task = item.task
  const observation = item.observations?.at(-1)
  const finance = state.workflow?.finance[item.invoiceId]
  const permitted = task && canAct(role, resolvePermission(task, finance?.balance ?? 0, collectionPolicy(state).materialApprovalAmount), task)
  const openBlocker = item.issues.findLast(issue => !issue.resolved && issue.kind !== 'silence')
  const lastAction = item.steps.findLast(step => step.actor === 'מערכת')
  const latestMail = item.mails.at(-1)
  const reason = task?.reason || (openBlocker && activityTitle(openBlocker.title)) ||
    (item.status === 'complete' ? 'הטיפול הסתיים' :
      item.status === 'bank' ? 'נדרשת בדיקה של פרטי ההעברה מול הבנק' :
      latestMail?.direction === 'out' && latestMail.result === 'sent'
        ? latestMail.strategy?.kind === 'clarify' ? 'שתי תזכורות נותרו ללא מענה וללא תקבול מאומת' : 'טרם התקבלה תשובה לפנייה האחרונה'
        : lastAction?.title || item.next)
  const currentIssue = item.issues.find(issue => issue.id === selected)
  const mails = selected ? item.mails.filter(mail => mail.issueId === selected || mail.issueIds?.includes(selected)) : item.mails
  const attached = new Set(mails.flatMap(mail => mail.documents))
  const documents = Object.values(state.workflow?.documents ?? {}).filter(doc => doc.caseIds.includes(item.id) && (!selected || attached.has(doc.id)))
  const steps = selected ? item.steps.filter(step => step.issueId === selected) : item.steps
  const replyMail = mails.findLast(mail => mail.direction === 'in')
  const lastOut = mails.findLast(mail => mail.direction === 'out' && mail.result === 'sent')
  const awaitingLatest = !!lastOut && mails.indexOf(lastOut) > (replyMail ? mails.indexOf(replyMail) : -1)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn(); setResult('') } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }

  return <>
    <section className="card detail-card"><SectionTitle title={'אירוע גבייה · ' + caseReference(item)} />
      <div className="inline-actions">
      <button className="button secondary" onClick={openCustomer}>לפרטי הלקוח</button>
      {item.status !== 'complete' && item.invoiceId && canAct(role, 'outreach') &&
        <button className="button secondary" onClick={compose}><MailIcon size={16} />ניסוח מייל ללקוח</button>}
      <button className="button primary" disabled={!item.invoiceId} onClick={reply}><Inbox size={17} />הזנת תשובת לקוח</button>
      </div>
    </section>
    <div className="case-summary card automation-summary"><div><small>מצב הטיפול</small><CaseBadge status={item.status} /></div>
      <div><small>יתרה לפי מערכת הכספים</small>{finance ? <Money value={finance.balance} /> : <strong>—</strong>}</div>
      <div><small>צעד הבא</small><strong>{item.next}</strong></div>
      <div><small>מועד מעקב</small><strong>{formatDate(task ? taskDeadline(item) : item.nextAt)}</strong></div>
      <div><small>הסיבה למצב הנוכחי</small><span>{reason}</span></div>
      <div><small>פעולת המערכת האחרונה</small><span>{lastAction ? activityTitle(lastAction.title) : 'טרם תועדה פעולה'}</span></div>
      <div><small>נדרשת מעורבות צוות</small><strong>{task?.owner || (item.status === 'bank' ? 'כספים' : 'הטיפול ממשיך במערכת')}</strong></div>
    </div>
    <CaseWorkflow item={item} />
    <section className="card detail-card issue-panel"><SectionTitle title="בעיות ומה נעשה בכל אחת" subtitle="בחר בעיה כדי לראות את הפעולות והמיילים המקושרים אליה" />
      {item.issues.length ? <><div className="tabs issue-tabs"><button aria-pressed={!selected} onClick={() => selectIssue('')}>כל הטיפול</button>
        {item.issues.map(issue => <button key={issue.id} aria-pressed={selected === issue.id} onClick={() => selectIssue(issue.id)}>
          {activityTitle(issue.title)} <span className={'pill ' + (issue.resolved ? 'low' : 'medium')}>{issue.resolved ? 'טופלה' : 'פתוחה'}</span></button>)}</div>
        {currentIssue && <div className="issue-note"><strong>{activityTitle(currentIssue.title)}</strong><p>{currentIssue.tried}</p>
          {currentIssue.resolved && <p><strong>תוצאה</strong> · {currentIssue.resolved}</p>}</div>}</> :
        <p className="issue-note">טרם נפתח בירור ממוקד. היסטוריית הגבייה מופיעה למטה.</p>}
    </section>
    {task && <section className="card detail-card human-card"><SectionTitle title={item.status === 'bank' ? 'ממתין לאימות בבנק' : 'מה הצוות צריך לעשות'} subtitle={task.assignee ? task.owner + ' · ' + task.assignee : task.owner}>
      <span className="kpi-icon orange">{item.status === 'bank' ? <Landmark size={18} /> : <CircleAlert size={18} />}</span></SectionTitle>
      <dl className="task-grid"><div><dt>הבעיה</dt><dd>{activityTitle(item.issues.find(issue => issue.id === task.issueId)?.title ?? '—')}</dd></div>
        <div><dt>מה כבר נוסה</dt><dd>{item.issues.find(issue => issue.id === task.issueId)?.tried}</dd></div>
        <div><dt>מועד טיפול</dt><dd>{formatDate(taskDeadline(item))}</dd></div><div><dt>למה נעצר</dt><dd>{task.reason}</dd></div><div><dt>מה נדרש</dt><dd>{task.request}</dd></div></dl>
      {task.transfers?.length ? <div className="inline-actions">{task.transfers.map(id => <button key={id} className="button primary" onClick={() => selectBank(id)}>
        <Landmark size={16} />פתיחת תנועה <bdi>{state.workflow?.bank.find(bank => bank.id === id)?.reference}</bdi></button>)}</div> :
        task.kind === 'payment' ? <button className="button primary" onClick={reply}>צירוף אסמכתה מהמשלם</button> :
        (['contact', 'delivery', 'missing'].includes(task.kind) || (['personal', 'silence'].includes(task.kind) && task.owner === 'תפעול')) ? <button className="button primary" onClick={openCustomer}>לפרטי הלקוח ולרשומות</button> :
          <form onSubmit={event => { event.preventDefault(); void run(() => resolve(task.id, result, true)) }}>
            <label className="field"><span>{task.kind === 'plan' ? 'מועדים וסכומים לפריסה, שורה לכל תשלום' : 'תוצאת הפעולה'}</span>
              {task.kind === 'plan' ? <textarea required dir="ltr" rows={3} value={result} onChange={event => setResult(event.target.value)} placeholder="2027-01-10 2500" /> :
                <input required value={result} onChange={event => setResult(event.target.value)} />}</label>
            {!permitted && <p className="form-note">נדרש תפקיד מורשה להשלמת המשימה.</p>}
            <div className="inline-actions"><button className="button primary" disabled={!permitted || busy || !result.trim()}>
              {task.kind === 'plan' ? 'אישור פריסת תשלומים' : task.kind === 'deferral' ? 'אישור הדחייה' : 'שמירה והמשך אוטומטי'}</button>
              {['deferral', 'plan'].includes(task.kind) && <button className="button secondary" type="button" disabled={!permitted || busy || (task.kind !== 'plan' && !result.trim())}
                onClick={() => void run(() => resolve(task.id, result || 'בקשת פריסת התשלומים נדחתה', false))}>דחיית הבקשה</button>}</div>
          </form>}
    </section>}
    {observation && <details className="card detail-card operations-settings"><summary>ראיות והחלטת הסיווג האחרונה</summary>
      <p>{observation.source === 'model' ? 'מודל מקומי' : observation.source === 'fallback' ? 'כללים עסקיים לאחר כשל במודל' : 'כללים עסקיים'}
        {observation.confidence !== undefined ? ` · ביטחון המודל ${Math.round(observation.confidence * 100)}%` : ''}</p>
      {observation.rationale && <p dir="auto">{observation.rationale}</p>}
      <ul className="evidence-list">{observation.evidence.map((quote, index) => <li key={index} dir="auto">{quote}</li>)}</ul>
      <small><bdi>{observation.messageId}</bdi></small>
    </details>}
    {!!item.decisions?.length && <details className="card detail-card operations-settings">
      <summary>החלטות מתועדות בתיק</summary><div className="line-list">{[...item.decisions].reverse().map(decision => <div key={decision.id}>
        <div><strong>{decision.next}</strong><small>{formatDate(decision.date)} · {decision.owner || 'כללים עסקיים'}</small>
          <small dir="auto">{decision.evidence.join(' · ')}</small></div><Money value={decision.amount} />
      </div>)}</div>
    </details>}
    {item.paymentPlan && <section className="card detail-card"><SectionTitle title="פריסת תשלומים מאושרת"><PaymentPromise size={18} className="section-icon" /></SectionTitle>
      <div className="line-list">{item.paymentPlan.payments.map(part => <div key={part.date}><strong>{formatDate(part.date)}</strong><Money value={part.amount} /></div>)}</div>
    </section>}
    <PaymentDetails state={state} item={item} />
    <div className="case-columns automation-detail"><section id="case-correspondence" className="card detail-card"><SectionTitle title="התכתבות עם הלקוח" subtitle="מיילים נכנסים, פניות שיצאו וניסיונות מסירה"><MailIcon className="section-icon" size={20} /></SectionTitle>
      <div className={'reply-summary callout ' + (!replyMail ? 'warm' : '')}>
        <div><strong>{replyMail ? 'תשובת הלקוח האחרונה' : 'לא התקבלה תשובה'}</strong>
          {replyMail ? <p dir="auto">{replyMail.body}</p> : <p>{lastOut ? 'נשלחה הודעה וממתינים לתגובת הלקוח.' : 'טרם נרשמה תשובת לקוח לטיפול המוצג.'}</p>}
          {replyMail && awaitingLatest && <small>לפנייה האחרונה טרם התקבלה תשובה.</small>}</div>
      </div>
      {mails.length ? <div className="mail-thread">{[...mails].reverse().map(mail => <article key={mail.id}>
        <div className="mail-meta"><span className={'pill ' + (mail.direction === 'in' ? 'blue' : mail.result === 'bounced' ? 'high' : 'low')}>
          {mail.direction === 'in' ? 'התקבל מהלקוח' : mail.result === 'bounced' ? 'המסירה נכשלה' : 'נשלח'}</span>
          <small>{formatDate(mail.date)}</small></div><strong dir="auto">{mail.subject}</strong><small className="mail-address"><bdi>{mail.address}</bdi></small>
        <p dir="auto">{mail.body}</p>{mail.documents.map(id => {
          const doc = state.workflow?.documents[id]
          return doc && <DocButton key={id} doc={doc} state={state} />
        })}</article>)}</div> : <Empty>אין מיילים לטיפול המוצג.</Empty>}
    </section><section className="card detail-card"><SectionTitle title="מה המערכת עשתה" subtitle="החלטות, ביצוע ותוצאות לפי סדר ההתרחשות"><Bot className="section-icon" size={21} /></SectionTitle>
      {!steps.length && <Empty>אין פעולות לתצוגה.</Empty>}
      <div className="timeline automation-timeline">{[...steps].reverse().map(step => <article key={step.id}>
        <span className="timeline-dot" /><div><small>{formatDate(step.date)} · {step.authorizedBy || step.actor}</small>
          <strong>{activityTitle(step.title)}</strong><p dir="auto">{step.detail}</p></div></article>)}</div>
      </section></div>
    <section className="card detail-card"><SectionTitle title="מסמכים שנשמרו" subtitle="מסמכי חיוב, אסמכתאות מהלקוח וקבלות"><FileText className="section-icon" size={20} /></SectionTitle>
      {documents.length ? <div className="line-list">{documents.map(doc => <div key={doc.id}><span className="pill muted">{doc.kind}</span><DocButton doc={doc} state={state} /></div>)}</div> :
        <Empty>טרם נשמרו מסמכים בתיק.</Empty>}
    </section>
    <section className="card detail-card"><SectionTitle title="בקרות תרחיש" subtitle="הוספת אירועים לתיק ובדיקת מסלולי טיפול" />
      <div className="inline-actions"><button className="button secondary" disabled={!item.invoiceId} onClick={addBank}><Landmark size={16} />הוספת תנועת בנק</button>
        <button className="button secondary" disabled={busy || !item.invoiceId || item.status === 'complete'} onClick={() => void run(() => simulate('bounce'))}>דימוי מייל שחזר</button>
        {state.workflow?.support[item.id]?.status === 'open' && <button className="button secondary" disabled={busy} onClick={() => void run(() => simulate('support'))}>קליטת עדכון מהתמיכה שהתקלה נפתרה</button>}</div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  </>
}

function DialogForm({ children, submit, button, pending }: { children: ReactNode; submit: (data: FormData) => Promise<void>; button: string; pending: boolean }) {
  const [error, setError] = useState('')
  const go = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError('')
    try { await submit(new FormData(event.currentTarget)) } catch (error) { setError((error as Error).message) }
  }
  return <form onSubmit={go}><div className="modal-body">{children}{error && <p className="error" role="alert">{error}</p>}</div>
    <div className="modal-footer"><button className="button primary" disabled={pending}>{button}</button></div></form>
}
const value = (data: FormData, key: string) => String(data.get(key) ?? '').trim()
const field = (label: string, name: string, type = 'text', initial = '', required = false) =>
  <label className="field"><span>{label}</span><input type={type} name={name} defaultValue={initial} required={required}
    step={type === 'number' ? '0.01' : undefined} min={type === 'number' ? '0.01' : undefined} /></label>

export function MailForm({ state, item, submit, pending }: { state: State; item: CollectionCase; submit: (input: MailInput) => Promise<void>; pending: boolean }) {
  const customer = state.customers.find(customer => customer.id === item.customerId)
  return <DialogForm pending={pending} button="קליטת מייל והמשך אוטומטי" submit={async data => {
    const file = data.get('file')
    await submit({ id: crypto.randomUUID(), address: value(data, 'address'), subject: value(data, 'subject'), body: value(data, 'body'),
      documentReference: value(data, 'documentReference'), attachment: file instanceof File && file.name && file.size ? { name: file.name, blob: file } : undefined })
  }}>
    <div className="fields-grid">{field('מייל השולח', 'address', 'email', customer?.contact, true)}{field('נושא', 'subject', 'text', 'Re: ' + item.invoiceId)}</div>
    <label className="field"><span>תוכן תשובת הלקוח</span><textarea required rows={5} name="body" placeholder="למשל: שילמנו. אסמכתה: WIRE-4829" /></label>
    <label className="field"><span>קובץ מצורף (אופציונלי)</span><input type="file" name="file" /></label>
    {field('מספר ההעברה כפי שמופיע באסמכתה', 'documentReference')}
    <p className="form-note">בדיווח על העברה, צרפו קובץ אסמכתה וציינו את מספר ההעברה במייל או בשדה שמעל. התיק עובר לאימות כשהאסמכתה תואמת לתנועת בנק.</p>
  </DialogForm>
}

function parseAllocations(text: string): Allocation[] {
  return text.split(/[\n,]/).map(row => row.trim()).filter(Boolean).map(row => {
    const [invoiceId, rawAmount, extra] = row.split('=').map(part => part.trim())
    if (extra !== undefined || !invoiceId || !rawAmount || !/^\d+(?:\.\d{1,2})?$/.test(rawAmount) || Number(rawAmount) <= 0) {
      throw new Error('יש לרשום כל שיוך בפורמט INV-2401=2500, אחד בכל שורה.')
    }
    return { invoiceId, amount: Number(rawAmount) }
  })
}

export function BankForm({ state, invoiceId, submit, pending }: { state: State; invoiceId?: string; submit: (input: BankInput) => Promise<void>; pending: boolean }) {
  const item = invoiceId ? state.workflow?.cases[invoiceId] : undefined
  const customer = item && state.customers.find(row => row.id === item.customerId)
  const balance = invoiceId ? state.workflow?.finance[invoiceId]?.balance : undefined
  return <DialogForm pending={pending} button="קליטת תנועת בנק" submit={async data => {
    const amount = Number(value(data, 'amount'))
    const allocations = parseAllocations(value(data, 'allocations'))
    await submit({ id: crypto.randomUUID(), reference: value(data, 'ref'), date: value(data, 'date'), payer: value(data, 'payer'),
      currency: value(data, 'currency'), amount, allocations: allocations.length || !invoiceId ? allocations : [{ invoiceId, amount }],
      failNext: data.has('fail') })
  }}>
    <div className="fields-grid">{field('אסמכתת הבנק', 'ref', 'text', item?.paymentReference, true)}
      {field('מועד קבלת התנועה', 'date', 'date', state.today, true)}{field('שם המשלם בתנועת הבנק', 'payer', 'text', customer?.payer, true)}
      {field('סכום התנועה', 'amount', 'number', balance && balance > 0 ? String(balance) : '', true)}
      {field('מטבע הבנק', 'currency', 'text', 'USD', true)}</div>
    <label className="field"><span>הקצאה לחשבוניות (אופציונלי)</span><textarea rows={2} name="allocations" dir="ltr" placeholder="INV-2401=2500" /></label>
    <label className="check"><input type="checkbox" name="fail" />תרחיש של כשל זמני במסירת קבלה</label>
    <p className="form-note">התנועה תופיע בבנק ותמתין לאימות נפרד.</p>
  </DialogForm>
}

export function BankCheck({ bank, state, decide, allocate, pending }: { bank: BankEntry; state: State; pending: boolean;
  decide: (accepted: boolean, note: string) => Promise<void>; allocate: (parts: Allocation[]) => Promise<void> }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const proofs = proofsForBank(state, bank)
  const suggest = bank.allocations.length ? bank.allocations : casesOf(state).filter(item => item.invoiceId && item.paymentReference === bank.reference)
    .map(item => ({ invoiceId: item.invoiceId, amount: bank.amount }))
  const safe = async (fn: () => Promise<void>) => {
    setError('')
    try { await fn() } catch (error) { setError((error as Error).message) }
  }
  return <><div className="modal-body">
    <dl className="task-grid"><div><dt>מקור</dt><dd>בנק</dd></div><div><dt>משלם</dt><dd><bdi>{bank.payer}</bdi></dd></div>
      <div><dt>סכום שהופיע בתנועה</dt><dd><bdi>{bank.amount.toLocaleString('en-US')} {bank.currency}</bdi></dd></div>
      <div><dt>מועד תנועה</dt><dd>{formatDate(bank.date)}</dd></div><div><dt>מצב אימות</dt><dd>{bank.status === 'seen' ? proofs.length ? 'ממתינה לאימות' : 'ממתינה לאסמכתה' : bank.status === 'verified' ? 'אומתה' : 'נדחתה'}</dd></div>
      <div><dt>שיוך מוצע</dt><dd>{suggest.map(part => part.invoiceId + ' · ' + money(part.amount)).join(', ') || 'לא נמצא שיוך'}</dd></div></dl>
    <div className={'callout ' + (proofs.length ? '' : 'warm')}>
      {proofs.length ? <div><strong>קבצים מהמשלם שתואמים למספר ההעברה</strong>
        {proofs.map(doc => <div key={doc.id}><DocButton doc={doc} state={state} /></div>)}</div> :
        <span>{bank.status === 'seen' ? 'יש לצרף לתיק קובץ אסמכתה מהמשלם עם מספר העברה תואם לפני אימות קבלת הכסף.' : 'אין קובץ אסמכתה מקושר לתנועה זו.'}</span>}
    </div>
    {bank.status === 'seen' && <>
      {editing ? <form className="allocation-editor" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        void safe(async () => { await allocate(parseAllocations(value(data, 'parts'))); setEditing(false) })
      }}><label className="field"><span>שיוכים, אחד בכל שורה</span><textarea rows={3} name="parts" dir="ltr"
        defaultValue={suggest.map(part => part.invoiceId + '=' + part.amount).join('\n')} /></label>
        <button className="button secondary" disabled={pending}>שמירת שיוך</button></form> :
        <button className="link" onClick={() => setEditing(true)}>עדכון שיוך במקרה של אי־התאמה</button>}
      <label className="field bank-note"><span>הערת בדיקה</span><input value={note} onChange={event => setNote(event.target.value)} /></label>
    </>}
    {bank.bankNote && <p className="form-note">{bank.bankNote}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>{bank.status === 'seen' && <div className="modal-footer"><button className="button primary" disabled={pending || editing || !proofs.length} onClick={() => void safe(() => decide(true, note))}>
    <Check size={17} />אישור שהכסף התקבל בבנק</button>
    <button className="button secondary" disabled={pending} onClick={() => void safe(() => decide(false, note))}>דחיית ההתאמה</button></div>}</>
}

export function BankDesk({ state, add, open }: { state: State; add: () => void; open: (id: string) => void }) {
  const banks = state.workflow?.bank ?? []
  return <section className="card detail-card"><SectionTitle title="תנועות בנק" subtitle="קליטת תנועות, אימות ושיוך לחשבוניות">
    <button className="button secondary" onClick={add}><Plus size={16} />תנועת בנק</button></SectionTitle>
    {!banks.length && <Empty>טרם נקלטו תנועות בנק בתרחיש.</Empty>}
    <div className="line-list">{banks.map(bank => <div key={bank.id}><Landmark size={18} /><div><strong><bdi>{bank.reference}</bdi> · <bdi>{bank.amount.toLocaleString('en-US')} {bank.currency}</bdi></strong>
      <small>{bank.status === 'seen' ? !bank.allocations.length ? 'ממתינה לשיוך' : proofsForBank(state, bank).length ? 'ממתינה לאימות' : 'ממתינה לאסמכתה מהמשלם' : bank.status === 'verified' ? 'אומתה' : 'נדחתה'}</small></div>
      <button className="link" onClick={() => open(bank.id)}>פרטי תנועה</button></div>)}</div>
  </section>
}
