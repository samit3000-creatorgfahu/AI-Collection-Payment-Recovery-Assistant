import { useViewState } from './viewHistory'
import { useState } from 'react'
import { draftProofRequest } from './emailDraft'
import { approvals, type Approval, type ApprovalCommand } from './approval'
import { canAct, roleLabels, type Role } from './collectionPolicy'
import { ListChecks } from './SignalIcon'
import type { State } from './types'
import { Empty, formatDate, Header, Money, SectionTitle } from './ui'

const outcomes = {
  bank: ['שיוך התקבול והפקת קבלה לאחר אימות הראיות.', 'התנועה לא תשויך. תיפתח בקשה לפרטי העברה נוספים לפי מצב התיק.'],
  plan: ['פריסת התשלום ששונתה או אושרה תישמר ותישלח ללקוח.', 'תנאי התשלום הנוכחיים יישארו בתוקף והלקוח יקבל עדכון.'],
  deferral: ['מועד הפירעון והמעקב יתעדכנו והמועד החדש יישלח ללקוח.', 'מועד הפירעון הנוכחי יישאר בתוקף והלקוח יקבל עדכון.'],
}
function ApprovalReview({ state, item, role, pending, decide, openCase }: {
  state: State; item: Approval; role: Role; pending: boolean;
  decide: (item: Approval, command: ApprovalCommand) => Promise<void>; openCase: (id: string) => void;
}) {
  const [proposal, setProposal] = useState(item.proposal)
  const [note, setNote] = useState('')
  const [command, setCommand] = useState<ApprovalCommand['action']>('approve')
  const [error, setError] = useState('')
  const optional = command === 'reassign' ? 'שם האחראי החדש' : command === 'request' ? 'המידע החסר' : 'נימוק להחלטה'
  const bank = item.kind === 'bank' ? state.workflow?.bank.find(entry => entry.id === item.id) : undefined
  const linkedCase = state.workflow?.cases[item.caseId]
  const preview = command === 'reject' && bank && linkedCase?.paymentReported && note.trim()
    ? draftProofRequest(note, linkedCase, item.customer, bank.reference, true) : undefined
  const allowed = canAct(role, command === 'reassign' ? 'route' : item.authority)
  return <section className="card detail-card">
    <SectionTitle title={item.title} subtitle={item.reason}><ListChecks size={22} /></SectionTitle>
    <dl className="signal-detail-values">
      <div><dt>לקוח</dt><dd><bdi>{item.customer}</bdi></dd></div>
      <div><dt>סכום מושפע</dt><dd><Money value={item.amount} /></dd></div>
      <div><dt>אחראי</dt><dd>{item.assignee}</dd></div>
      <div><dt>מועד לטיפול</dt><dd>{formatDate(item.deadline)}</dd></div>
    </dl>
    <div className="inline-actions">{item.caseIds.map(id => <button key={id} className="link" onClick={() => openCase(id)}>לתיק <bdi>{id}</bdi></button>)}</div>
    <details open className="enterprise-disclosure"><summary>ראיות והשלכות</summary>
      <ul>{item.evidence.map((evidence, index) => <li key={index}><bdi>{evidence}</bdi></li>)}</ul>
      <p>{item.authority === 'material' ? 'נדרש אישור מנהלים כי הסכום הגיע לסף הסמכות.' :
        'נדרשת החלטת כספים על סמך הראיות והנתונים העדכניים.'}</p>
      <p><strong>אישור</strong> · {outcomes[item.kind][0]}</p><p><strong>דחייה</strong> · {outcomes[item.kind][1]}</p>
      {item.kind === 'deferral' && <p>מועד מבוקש · {formatDate(item.proposal)}</p>}
    </details>
    {item.blocked && <p className="error" role="status">אישור מושהה · {item.blocked} אפשר לבדוק את השיוך מתוך התיק.</p>}
    <form className="enterprise-controls" onSubmit={event => {
      event.preventDefault()
      setError('')
      void decide(item, { action: command, note, proposal }).then(() => setNote('')).catch(reason => setError(reason.message))
    }}>
      <label>החלטה<select aria-label="החלטה" value={command} onChange={event => setCommand(event.target.value as ApprovalCommand['action'])}>
        <option value="approve">אישור</option><option value="reject">דחייה</option><option value="request">בקשת מידע</option><option value="reassign">שינוי שיוך</option>
      </select></label>
      {command === 'approve' && item.kind === 'plan' && <label>מועדים וסכומים לאישור<textarea dir="ltr" rows={3} required value={proposal} onChange={event => setProposal(event.target.value)} /></label>}
      {command === 'approve' && item.kind === 'deferral' && <label>מועד תשלום לאישור<input required type="date" min={state.today} value={proposal} onChange={event => setProposal(event.target.value)} /></label>}
      <label>{optional}<input required placeholder={command === 'reject' ? 'לדוגמה, הסכום בתנועה אינו תואם' : undefined} maxLength={command === 'reassign' ? 80 : 500} value={note} onChange={event => setNote(event.target.value)} /></label>
      {preview && <details className="enterprise-disclosure"><summary>תצוגה מקדימה של המייל ללקוח</summary>
        <p><bdi>{preview.subject}</bdi></p><p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{preview.body}</p></details>}
      <div className="inline-actions"><button className="button primary" disabled={pending || !allowed || (command === 'approve' && !!item.blocked)}>{item.kind === 'bank' && command === 'reject' ? 'אישור דחיית ההתאמה' : 'שמירת החלטה'}</button></div>
      {!allowed && <p className="muted">נדרש תפקיד עם הרשאה לפעולה זו.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  </section>
}

export function ApprovalCenter({ state, role, setRole, pending, decide, openCase }: {
  state: State; role: Role; setRole?: (role: Role) => void; pending: boolean;
  decide: (item: Approval, command: ApprovalCommand) => Promise<void>; openCase: (id: string) => void;
}) {
  const requests = approvals(state)
  const [selected, setSelected] = useViewState('selected', '')
  const item = requests.find(request => request.id === selected) ?? requests[0]
  const history = [...(state.approvalHistory ?? [])].reverse()
  const latest = history[0]
  const rejected = latest?.action === 'reject' ? state.workflow?.bank.find(bank => bank.id === latest.requestId && bank.status === 'rejected') : undefined
  const rejectedCase = rejected && latest.cases.find(id => state.workflow?.cases[id]?.mails.some(mail => mail.id === 'bank-rejected-mail:' + rejected.id))
  const rejectionMail = rejectedCase ? state.workflow?.cases[rejectedCase]?.mails.find(mail => mail.id === 'bank-rejected-mail:' + rejected!.id) : undefined
  const followupCase = rejected ? rejectedCase ?? latest.cases[0] : undefined
  const customerName = state.customers.find(customer => customer.id === state.workflow?.cases[followupCase ?? '']?.customerId)?.name
  return <>
    <Header title="מרכז אישורים" subtitle="בדיקת ראיות, שינוי תנאי תשלום ואימות תקבולים.">
      {setRole?<label className="enterprise-role">תפקיד מקומי<select value={role} onChange={event => setRole(event.target.value as Role)}>
        {Object.entries(roleLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>:<strong>{roleLabels[role]}</strong>}
    </Header>
    {rejected && <section className="card detail-card" aria-label="תוצאת דחיית התאמת הבנק">
      <SectionTitle title="התאמת הבנק נדחתה" subtitle={customerName} />
      {rejectionMail?.result === 'sent' ? <p>נשלח מייל אל <bdi>{rejectionMail.address}</bdi> · <bdi>{rejectionMail.subject}</bdi>.</p> :
        <p>אין מייל יוצא מתועד. אפשר לראות בתיק מה נדרש להמשך.</p>}
      <p>החשבונית נשארה פתוחה. קבלה מופקת רק לאחר אימות של תקבול.</p>
      {followupCase && <button className="button secondary" onClick={() => {
        openCase(followupCase)
        requestAnimationFrame(() => document.getElementById('case-correspondence')?.scrollIntoView({ block: 'start' }))
      }}>פתיחת התיק וההתכתבות</button>}
    </section>}
    <div className="enterprise-grid">
      <section className="card work-card"><SectionTitle title="בקשות פתוחות" subtitle={requests.length + ' בקשות לפי מועד טיפול וסכום'} />
        {requests.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>לקוח ובקשה</th><th>סכום</th><th>מועד</th></tr></thead>
          <tbody>{requests.map(entry => <tr key={entry.id} className={entry.id === item?.id ? 'signal-selected' : ''}><td>
            <button className="link" aria-pressed={entry.id === item?.id} onClick={() => setSelected(entry.id)}><bdi>{entry.customer}</bdi></button>
            <small className="table-sub">{entry.title}</small></td><td><Money value={entry.amount} /></td><td>{formatDate(entry.deadline)}</td></tr>)}</tbody></table></div> :
          <Empty>אין בקשות שממתינות להחלטה.</Empty>}</section>
      {item && <ApprovalReview key={item.id + item.fingerprint} state={state} item={item} role={role} pending={pending} decide={decide} openCase={openCase} />}
    </div>
    <section className="card work-card"><SectionTitle title="יומן החלטות" />
      {history.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>תאריך</th><th>אחראי</th><th>פעולה ותוצאה</th><th>תיק</th></tr></thead>
        <tbody>{history.map(entry => <tr key={entry.id}><td>{formatDate(entry.date)}</td><td>{entry.actor}</td>
          <td>{entry.effect}<small className="table-sub">{entry.note}</small>
            {entry.proposal && <small className="table-sub" dir="ltr" style={{ whiteSpace: 'pre-line' }}>{entry.proposal}</small>}</td><td><button className="link" onClick={() => openCase(entry.cases[0])}><bdi>{entry.cases[0]}</bdi></button></td></tr>)}</tbody></table></div> : <Empty>החלטות שיתקבלו יופיעו כאן.</Empty>}</section>
  </>
}
