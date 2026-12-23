import { AutomationHistory, Check, Invoice, Landmark, ListTodo, Mail, Send } from './SignalIcon'
import type { CollectionCase } from './automationTypes'
import { formatDate } from './ui'

export function CaseWorkflow({ item }: { item?: CollectionCase }) {
  if (!item) return null
  const sent = item.mails.find(mail => mail.direction === 'out' && mail.result === 'sent')
  const received = item.mails.findLast(mail => mail.direction === 'in')
  const verified = item.steps.findLast(step => step.id.startsWith('bank-verified:'))
  const completed = item.status === 'complete'
  const closed = completed ? item.steps.findLast(step => ['financial-close', 'void'].includes(step.id))?.date ?? item.steps.at(-1)?.date : ''
  const priorReply = !!received && !!sent && received.date < sent.date
  const review = item.status === 'bank' || item.status === 'human'
  const current = completed ? 4 : review || verified ? 3 : sent ? 2 : 1
  const stages = [
    { title: 'נפתח תיק', date: item.created, done: !!item.created, Icon: Invoice },
    { title: 'נשלחה פנייה', date: sent?.date, done: !!sent, Icon: Send },
    { title: received ? priorReply ? 'תשובה קודמת' : 'התקבלה תשובה' : 'מעקב לקוח', date: received?.date, done: !!received, Icon: Mail },
    { title: review ? item.status === 'bank' ? 'אימות בבנק' : 'טיפול צוות' : verified ? 'אומת תשלום' : 'בדיקה', date: verified?.date, done: !!verified, Icon: item.status === 'human' ? ListTodo : Landmark },
    { title: completed ? 'התיק נסגר' : 'השלמת טיפול', date: closed, done: completed, Icon: Check },
  ]
  return <section className="signal-workflow" aria-label="התקדמות תיק הגבייה">
    <div className="workflow-record">
      <strong>{item.invoiceId ? 'חשבונית' : 'חוזה'} <bdi>{item.invoiceId || item.contractId}</bdi></strong>
      <span>{item.outreachPaused ? 'פניות מושהות' : item.next}</span>
      {item.nextAt && !completed && <small>מעקב {formatDate(item.nextAt)}</small>}
    </div>
    <ol className="workflow-stages" dir="ltr">
      {stages.map(({ title, date, done, Icon }, index) => {
        const active = index === current && !completed
        return <li key={index} dir="rtl" className={active ? `current${review ? ' blocked' : ''}` : done ? 'done' : ''}
          aria-current={active ? 'step' : undefined}>
          <span className="workflow-node">{done && !active ? <Check size={17} /> :
            active && index === 2 ? <AutomationHistory size={17} /> : <Icon size={17} />}</span>
          <strong>{title}</strong>
          {date ? <small>{formatDate(date)}</small> : active && item.nextAt ? <small>{formatDate(item.nextAt)}</small> :
            <small>{active ? 'השלב הנוכחי' : 'בהמשך'}</small>}
        </li>
      })}
    </ol>
  </section>
}

