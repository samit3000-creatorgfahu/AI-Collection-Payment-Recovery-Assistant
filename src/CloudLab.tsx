import { useRef, useState } from 'react'
import type { Command } from './cloudCommand'
import type { State } from './types'
import { roleLabels, type Role } from './collectionPolicy'
import { ApprovalCenter } from './ApprovalCenter'
import { formatDate, Money } from './ui'
import { DocButton } from './Collection'
import { NightReport, type ClockStatus } from './NightReport'
import { analyze } from './engine'
const url = import.meta.env.VITE_LAB_URL
const apikey = import.meta.env.VITE_LAB_PUBLISHABLE
type Run = { clock?: ClockStatus; state?: State; role: Role; revision: number }
export function CloudLab() {
  const token = useRef('')
  const [run, set] = useState<Run>(),
    [pending, busy] = useState(false),
    [error, fail] = useState(''),
    [focus, open] = useState('')
  if (!url || !apikey) return null
  const state = run?.state,
    item = state?.workflow?.cases[focus]
  const call = async (command: Command | { kind: 'clock'; enabled: boolean }, credentials?: FormData) => {
    busy(true)
    fail('')
    try {
      if (credentials) {
        const auth = await fetch(url + '/auth/v1/token?grant_type=password', {
          method: 'POST',
          headers: { apikey, 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(credentials)),
        })
        if (!auth.ok) throw Error('הכניסה נכשלה. נדרש חשבון בדיקה מאומת.')
        token.current = (await auth.json()).access_token
      }
      const response = await fetch(url + '/functions/v1/company', {
        method: 'POST',
        headers: { apikey, Authorization: 'Bearer ' + token.current, 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, revision: run?.revision ?? 0 }),
      })
      if (response.status === 401 || response.status === 403) {
        token.current = ''
        set(undefined)
        throw Error('נדרשת כניסה מחדש עם הרשאה לסביבת השרת.')
      }
      if (!response.ok) throw Error('הפעולה לא אושרה או שהמידע השתנה. יש לרענן מהשרת.')
      const next: Run = await response.json()
      for (const doc of Object.values(next.state?.workflow?.documents ?? {}))
        if (doc.file) doc.file.blob = new Blob([doc.file.blob], { type: 'text/plain' })
      set(next)
    } catch (e) {
      fail((e as Error).message)
      throw e
    } finally {
      busy(false)
    }
  }
  return (
    <details
      className="card detail-card lab"
      open={new URLSearchParams(location.search).get('night') === '1'}
    >
      <summary>חברה בשרת · דוח לילה ואישורים</summary>
      <p>הרצה נפרדת של 12 לקוחות. אין העברת נתונים מהתיק המקומי. כל פעולה בחלון הזה נבדקת בשרת.</p>
      {!run ? (
        <form
          className="inline-actions"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            void call({ kind: 'read' }, new FormData(form)).catch(() => {})
            form.reset()
          }}
        >
          <label>
            דוא״ל <input required type="email" name="email" autoComplete="username" />
          </label>
          <label>
            סיסמה <input required type="password" name="password" autoComplete="current-password" />
          </label>
          <button disabled={pending} className="button primary">
            כניסה לסביבת השרת
          </button>
        </form>
      ) : (
        <>
          <div className="inline-actions">
            <strong>
              {roleLabels[run.role]} · גרסה {run.revision}
            </strong>
            <button
              className="button secondary"
              disabled={pending}
              onClick={() => call({ kind: 'read' }).catch(() => {})}
            >
              רענון מהשרת
            </button>
            {!state ? (
              <button
                className="button primary"
                disabled={pending}
                onClick={() => call({ kind: 'start' }).catch(() => {})}
              >
                הקמת חברה סינתטית
              </button>
            ) : (
              [1, 7].map((days) => (
                <button
                  key={days}
                  disabled={pending}
                  className="button primary"
                  onClick={() => call({ kind: 'advance', days }).catch(() => {})}
                >
                  {days === 1 ? 'יום בשרת' : 'שבוע בשרת'}
                </button>
              ))
            )}
            <button
              className="link"
              disabled={pending}
              onClick={() => {
                void fetch(url + '/auth/v1/logout?scope=local', {
                  method: 'POST',
                  headers: { apikey, Authorization: 'Bearer ' + token.current },
                }).catch(() => {})
                token.current = ''
                set(undefined)
                open('')
              }}
            >
              התנתקות
            </button>
          </div>
          {run.clock && (
            <NightReport
              clock={run.clock}
              state={state}
              busy={pending}
              toggle={() => call({ kind: 'clock', enabled: !run.clock!.enabled }).catch(() => {})}
              open={open}
            />
          )}
          {state && (
            <>
              <h2>
                {formatDate(state.today)} · יתרות פתוחות <Money value={analyze(state).balance} />
              </h2>
              <ApprovalCenter
                state={state}
                role={run.role}
                pending={pending}
                openCase={(id) => {
                  open(id)
                  requestAnimationFrame(() =>
                    document.getElementById('night-case')?.scrollIntoView({ block: 'center' }),
                  )
                }}
                decide={(r, command) =>
                  call({ kind: 'decide', id: r.id, fingerprint: r.fingerprint, command })
                }
              />
              {item && (
                <article id="night-case">
                  <h3>
                    {item.id} · {item.next}
                  </h3>
                  {item.mails.map((m) => (
                    <p key={m.id} dir="auto">
                      {formatDate(m.date)} ·{' '}
                      {m.direction === 'in' ? 'התקבל' : m.result === 'bounced' ? 'חזר' : 'נשלח'} · {m.address}{' '}
                      · {m.subject} · {m.body}
                    </p>
                  ))}
                  {Object.values(state.workflow!.documents)
                    .filter((d) => d.caseIds.includes(item.id))
                    .map((doc) => (
                      <DocButton key={doc.id} doc={doc} state={state} />
                    ))}
                </article>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </details>
  )
}
