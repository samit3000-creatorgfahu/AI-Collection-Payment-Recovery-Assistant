import { useState } from 'react'
import { staff, nextBusinessDay, type Workforce } from './workforce'
import { simulate, intervene } from './simulation'
import { formatDate, Money } from './ui'
import type { Desk } from './PlanningDesk'
import type { Role } from './collectionPolicy'
export function TeamPanel({
  state,
  save,
  open,
  setRole,
  pending,
}: Desk & { setRole: (r: Role) => void; pending: boolean }) {
  const w = state.simulation?.team
  const [error, fail] = useState(''),
    [q, search] = useState(''),
    [id, pick] = useState(''),
    [body, type] = useState('')
  if (!w) return null
  const write = (patch: Partial<Workforce>) =>
    save((s) => ({
      ...s,
      simulation: { ...s.simulation!, team: { ...s.simulation!.team!, ...patch } },
    })).catch((e) => fail(e.message))
  const day = () => save((s) => simulate(s, nextBusinessDay(s.today))).catch((e) => fail(e.message))
  const person = staff.find((a) => a.name === w.manual)
  const client = state.customers.find((c) => c.id === w.manual)
  const items = Object.values(state.workflow!.cases).filter(
    (i) => i.status !== 'complete' && (client ? i.customerId === client.id : w.portfolio[i.id] === w.manual),
  )
  const item = items.find((i) => i.id === id) ?? items[0]
  const send = (kind: 'reply' | 'payment' | 'partial') =>
    save((s) => intervene(s, item.id, kind, body), 'האירוע נקלט')
      .then(() => {
        type('')
        fail('')
      })
      .catch((e) => fail(e.message))
  const logs = w.log
    .slice()
    .reverse()
    .filter((m) =>
      [
        m.date,
        m.channel,
        m.from,
        m.to,
        m.text,
        m.caseId,
        state.customers.find((c) => c.id === state.workflow?.cases[m.caseId]?.customerId)?.name,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
  return (
    <section className="lab">
      <div className="card detail-card">
        <h2>
          חדר פעילות · <bdi>{w.hour}:00</bdi>
        </h2>
        <p>
          הצוות פועל בימים שני עד שישי בשעות 09:00–17:00. הסוכנים פועלים לפי כללים. אישור כספי נשאר בידי
          המשתמש.
        </p>
        <div className="inline-actions">
          <button
            className="button secondary"
            disabled={pending || state.simulation?.running}
            onClick={() => (w.hour >= 16 ? day() : write({ hour: w.hour + 1 }))}
          >
            קידום שעה
          </button>
          <button className="button secondary" disabled={pending || state.simulation?.running} onClick={day}>
            יום עסקים הבא
          </button>
          <label>
            מהירות{' '}
            <select value={w.speed} onChange={(e) => write({ speed: +e.target.value })}>
              {[1000, 2500, 5000, 10000].map((n) => (
                <option value={n} key={n}>
                  יום בכל {n / 1000} שניות
                </option>
              ))}
            </select>
          </label>
          <label>
            שליטה בתפקיד{' '}
            <select
              value={w.manual}
              onChange={(e) => {
                const manual = e.target.value
                pick('')
                type('')
                const job = staff.find((a) => a.name === manual)?.job
                setRole(
                  (!manual ? 'admin' : !job ? 'collector' : job === 'executive' ? 'manager' : job) as Role,
                )
                write({ manual })
              }}
            >
              <option value="">תצפית · החזרת שליטה לצוות</option>
              <optgroup label="עובדים">
                {staff.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name} · {a.area}
                  </option>
                ))}
              </optgroup>
              <optgroup label="לקוחות">
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>
        {client && (
          <>
            <p>
              כסף זמין אצל הלקוח <Money value={w.wallets[client.id].cash} /> · תגובות אוטומטיות של לקוח זה
              מושהות
            </p>
            {item ? (
              <>
                <select
                  aria-label="בחירת חשבונית ללקוח"
                  value={item.id}
                  onChange={(e) => pick(e.target.value)}
                >
                  {items.map((i) => (
                    <option key={i.id}>{i.id}</option>
                  ))}
                </select>
                <p dir="auto">{item.mails.findLast((m) => m.result === 'sent')?.body ?? 'טרם נשלח מייל'}</p>
                <textarea
                  aria-label="תגובה בשם הלקוח"
                  value={body}
                  maxLength={1000}
                  onChange={(e) => type(e.target.value)}
                />
                <div className="inline-actions">
                  <button
                    disabled={pending || !body.trim()}
                    className="button primary"
                    onClick={() => send('reply')}
                  >
                    שליחת תשובה
                  </button>
                  <button
                    className="button secondary"
                    disabled={pending || !w.wallets[client.id].cash}
                    onClick={() => send('payment')}
                  >
                    העברה עד גובה הכסף הזמין
                  </button>
                  <button
                    className="button secondary"
                    disabled={pending || !w.wallets[client.id].cash}
                    onClick={() => send('partial')}
                  >
                    העברת חצי מהיתרה
                  </button>
                </div>
              </>
            ) : (
              <p>אין תיק פעיל ללקוח</p>
            )}
          </>
        )}
        {person && (
          <>
            <p>הסוכן שנבחר מושהה. אפשר להמשיך דרך מרכז העבודה או מסך הניהול.</p>
            <div className="group-list">
              {items.map((i) => (
                <button key={i.id} onClick={() => open(i.id)}>
                  {i.id} · {i.next}
                </button>
              ))}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <details>
          <summary>זמינות ועומס עובדים</summary>
          {staff.map((a) => (
            <div className="inline-actions" key={a.name}>
              <strong>
                {a.name} · {a.area}
              </strong>
              <span>
                {w.log.filter((m) => m.from === a.name && m.date === state.today).length} מתוך {a.quota}{' '}
                פעולות היום
              </span>
              <button
                className="link"
                disabled={w.manual === a.name}
                onClick={() =>
                  write({
                    disabled: w.disabled.includes(a.name)
                      ? w.disabled.filter((x) => x !== a.name)
                      : [...w.disabled, a.name],
                  })
                }
              >
                {w.disabled.includes(a.name) ? 'הפעלה' : 'השהיה'}
              </button>
            </div>
          ))}
        </details>
        <details open>
          <summary>שיחות והעברות בין צוותים · {logs.length}</summary>
          <input
            aria-label="חיפוש פעילות"
            placeholder="שם, תיק, ערוץ או תאריך"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <div className="line-list">
            {logs.slice(0, 50).map((m) => (
              <div key={m.id}>
                <small>
                  {formatDate(m.date)} · {m.hour}:00
                </small>
                <strong>
                  {m.from} ← {m.to}
                </strong>
                <span>
                  {m.channel} · {m.text}
                </span>
                <button className="link" onClick={() => open(m.caseId)}>
                  {m.caseId}
                </button>
              </div>
            ))}
          </div>
        </details>
      </div>
    </section>
  )
}
