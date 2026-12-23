import { useViewState } from './viewHistory'
import { useState } from 'react'
import { cashStudy, modes, type Mode, type Assumptions } from './planning'
import { shift } from './engine'
import { Header, Money, formatDate } from './ui'
import type { State } from './types'
export type Desk = {
  state: State
  open: (id: string) => void
  customer: (id: string) => void
  save: (fn: (s: State) => State, msg?: string) => Promise<void>
}
export function Planning({ state, open, customer, save }: Desk) {
  const [mode, setMode] = useViewState<Mode>('mode', 'expected')
  const [end, setEnd] = useViewState('end', shift(state.today, 29))
  const [who, setWho] = useViewState('who', state.customers[0]?.id ?? '')
  const [offset, setOffset] = useViewState('offset', 30),
    [percent, setPercent] = useViewState('percent', 15)
  const [plan, set] = useViewState<Assumptions>('plan', state.assumptions ?? { floor: 0, entries: [] })
  const [error, alert] = useState('')
  let report, issue
  try {
    report = cashStudy(state, end, plan, who, offset, percent)
  } catch (e) {
    issue = (e as Error).message
  }
  const result = report?.rows.find((r) => r.mode === mode)
  const base = report?.rows[1].total ?? 0
  return (
    <div className="lab">
      <Header
        title="תכנון פיננסי"
        subtitle="בדיקת רגישות לתזמון גבייה בדולר · התרחישים אינם משנים חשבוניות או תנאי תשלום"
      />
      <section className="card detail-card">
        <div className="inline-actions">
          {[7, 14, 30, 60, 90].map((d) => (
            <button
              className="button secondary"
              key={d}
              aria-pressed={end === shift(state.today, d - 1)}
              onClick={() => setEnd(shift(state.today, d - 1))}
            >
              {d} ימים
            </button>
          ))}
          <label>
            עד וכולל{' '}
            <input
              type="date"
              min={state.today}
              max={shift(state.today, 365)}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        <details>
          <summary>הנחות ידניות · יתרת פתיחה, רף מזומן ותנועות נוספות</summary>
          <div className="inline-actions">
            <label>
              מזומן זמין{' '}
              <input
                type="number"
                placeholder="לא נמסר"
                value={plan.opening ?? ''}
                onChange={(e) =>
                  set({ ...plan, opening: e.target.value === '' ? undefined : +e.target.value })
                }
              />
            </label>
            <label>
              רף מזומן{' '}
              <input
                type="number"
                value={plan.floor}
                onChange={(e) => set({ ...plan, floor: +e.target.value })}
              />
            </label>
          </div>
          <p>הוצאות בסימן מינוס, הכנסות נוספות בסימן פלוס. אין לכלול שוב תקבולי לקוחות.</p>
          {plan.entries.map((entry, i) => (
            <div className="inline-actions" key={i}>
              {(['label', 'date', 'amount'] as const).map((k) => (
                <label key={k}>
                  {{ label: 'תיאור', date: 'תאריך', amount: 'סכום' }[k]}{' '}
                  <input
                    type={k === 'amount' ? 'number' : k === 'date' ? 'date' : 'text'}
                    value={entry[k]}
                    onChange={(e) =>
                      set({
                        ...plan,
                        entries: plan.entries.map((v, j) =>
                          i === j ? { ...v, [k]: k === 'amount' ? +e.target.value : e.target.value } : v,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <button
                className="link"
                onClick={() => set({ ...plan, entries: plan.entries.filter((_, j) => j !== i) })}
              >
                הסרה
              </button>
            </div>
          ))}
          <div className="inline-actions">
            <button
              className="button secondary"
              onClick={() =>
                set({ ...plan, entries: [...plan.entries, { label: 'שכר', date: end, amount: 0 }] })
              }
            >
              הוספת תנועה
            </button>
            <button
              className="button primary"
              disabled={!!issue}
              onClick={() =>
                save((s) => ({ ...s, assumptions: plan }), 'ההנחות נשמרו בסביבת העבודה').catch((e) =>
                  alert(e.message),
                )
              }
            >
              שמירת הנחות
            </button>
          </div>
        </details>
        <div className="inline-actions">
          <label>
            לקוח לתרחיש{' '}
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            שינוי בימים{' '}
            <input
              type="number"
              min="-90"
              max="90"
              value={offset}
              onChange={(e) => {
                setOffset(+e.target.value)
                setMode('custom')
              }}
            />
          </label>
          <label>
            גבייה מחוב באיחור (%){' '}
            <input
              type="number"
              min="0"
              max="100"
              value={percent}
              onChange={(e) => {
                setPercent(+e.target.value)
                setMode('improve')
              }}
            />
          </label>
        </div>
        {(issue || error) && <p role="alert">{issue || error}</p>}
      </section>
      {report && result && (
        <>
          <section className="card detail-card">
            <h2>השוואת תרחישים</h2>
            <p>
              בסיס ההשוואה הוא התחזית לפי הרגלי תשלום. כשיש לפחות שלושה תשלומים, לחיובים ללא התחייבות נוסף
              חציון האיחור עד 90 יום. אחרת נשמר מועד הפירעון. סכומים ללא תאריך מוצגים בנפרד. תרחיש הגבייה
              הנוספת מוציא מחלוקות ותשלומים בבירור.
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>תרחיש לפירוט</th>
                    <th>תקבולים צפויים</th>
                    <th>שינוי מהבסיס</th>
                    <th>ירידה ראשונה מתחת לרף</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((r) => (
                    <tr key={r.mode}>
                      <td>
                        <button
                          className="link"
                          aria-pressed={mode === r.mode}
                          onClick={() => setMode(r.mode)}
                        >
                          {modes[r.mode]}
                        </button>
                      </td>
                      <td>
                        <Money value={r.total} />
                      </td>
                      <td>
                        <Money value={r.total - base} />
                      </td>
                      <td>
                        {plan.opening === undefined
                          ? 'חסרה יתרת פתיחה'
                          : r.short
                            ? formatDate(r.short.date)
                            : 'אין חריגה'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card detail-card">
            <h2>
              {modes[mode]} · <Money value={result.total} />
            </h2>
            {plan.opening === undefined ? (
              <p>התחזית כוללת תקבולים בלבד. להערכת נזילות הזינו יתרת פתיחה והוצאות.</p>
            ) : (
              <>
                <p>יתרה חזויה לפי ההנחות שהוזנו בלבד, בסוף כל יום עם תנועה.</p>
                {result.short && (
                  <p role="alert" className="error">
                    פער של <Money value={plan.floor - result.short.cash!} /> ב־{formatDate(result.short.date)}
                    . צוות הכספים צריך לבדוק הקדמת תקבולים או דחיית התחייבויות לפני מועד זה.
                  </p>
                )}
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>מועד</th>
                        <th>תקבולים</th>
                        <th>תנועות ידניות</th>
                        <th>יתרה</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.timeline.map((t) => (
                        <tr key={t.date}>
                          <td>{formatDate(t.date)}</td>
                          <td>
                            <Money value={t.incoming} />
                          </td>
                          <td>
                            <Money value={t.extra} />
                          </td>
                          <td>
                            <Money value={t.cash!} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {[result.within, report.excluded].map((list, i) => (
              <details key={i} open={!i}>
                <summary>
                  {i ? 'ללא מועד ודאי בתחזית הבסיס' : 'חשבוניות בתרחיש'} · {list.length}
                </summary>
                <div className="line-list">
                  {list.map((f, j) => (
                    <div key={j}>
                      <button
                        className="link"
                        onClick={() =>
                          state.workflow?.cases[f.invoiceId] ? open(f.invoiceId) : customer(f.customerId)
                        }
                      >
                        <bdi>
                          {f.name} · {f.invoiceId}
                        </bdi>
                      </button>
                      <span>
                        {f.detail}
                        {'original' in f && f.original
                          ? ' · מועד בסיס ' + formatDate(String(f.original))
                          : ''}
                      </span>
                      <span>{formatDate(f.date)}</span>
                      <Money value={f.amount} />
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
