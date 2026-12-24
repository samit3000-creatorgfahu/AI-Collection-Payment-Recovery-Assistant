import type { State } from './types'
import { approvals } from './approval'
import { formatDate } from './ui'
export type ClockStatus = { enabled: boolean; due: string; last: string | null; attempts: number }
const stamp = (at: string) =>
  new Intl.DateTimeFormat('he-IL', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Jerusalem',
  }).format(new Date(at))
// Group by the day on which each shift started, including its post-midnight hours.
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
})
export function shiftKey(at: string) {
  const [date, hour] = local.format(new Date(at)).split(' ')
  if (Number(hour) >= 7 && Number(hour) < 22) return 'day-' + date
  return Number(hour) < 7 ? new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10) : date
}
export function NightReport({
  state,
  clock,
  busy,
  toggle,
  open,
}: {
  state?: State
  clock: ClockStatus
  busy: boolean
  toggle: () => void
  open: (id: string) => void
}) {
  const recent = (state?.nights ?? []).slice().reverse()
  const current = recent.filter((t) => shiftKey(t.at) === shiftKey(recent[0].at))
  const count = (k: 'sent' | 'replies' | 'deposits' | 'handoffs' | 'failed') =>
    current.reduce((n, t) => n + t[k], 0)
  const pending = state ? approvals(state) : []
  return (
    <section className="night-report">
      <div className="inline-actions">
        <h2>שעון השרת · {clock.enabled ? 'פעיל' : 'מושהה'}</h2>
        <button className="button secondary" disabled={busy} onClick={toggle}>
          {clock.enabled ? 'השהיית לילות' : 'הפעלת לילות'}
        </button>
      </div>
      <p>בכל שעה עגולה מ־22:00 עד 06:00 שעון ישראל עובר יום בחברה הסינתטית, גם כשהמחשב כבוי.</p>
      <small>
        עדכון אחרון {clock.last ? stamp(clock.last) : 'טרם בוצע'}{' '}
        {clock.enabled && ' · הרצה הבאה ' + stamp(clock.due)}
      </small>
      {clock.enabled && Date.parse(clock.due) < Date.now() - 300000 && (
        <p role="alert">ההרצה מתעכבת. יש לרענן מהשרת לבדיקת העדכון.</p>
      )}
      {!!recent.length && (
        <>
          <h3>
            סיכום פעילות · {stamp(current.at(-1)!.at)} – {stamp(current[0].at)}
          </h3>
          <div className="case-summary">
            {(
              [
                ['מיילים שנשלחו', count('sent')],
                ['תשובות מלקוחות', count('replies')],
                ['תנועות שנקלטו', count('deposits')],
                ['פעולות צוות', count('handoffs')],
                ['בקשות פתוחות כעת', pending.length],
              ] as const
            ).map(([label, n]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <p>
            תנועת בנק עדיין מחייבת בדיקת התאמה. במרכז האישורים למטה מופיעות הבקשות הפתוחות מכל התקופות, כולל
            אלו שחסרות בהן ראיות.
          </p>
          {count('failed') > 0 && <p role="alert">כשלים במסירה או בעיבוד · {count('failed')}</p>}
          <details>
            <summary>יומן הרצות בשרת · עד 36 הרצות</summary>
            {recent.map((t) => (
              <details key={t.at}>
                <summary>
                  {stamp(t.at)} · יום בחברה {formatDate(t.date)} · {t.activity.length} פעולות
                </summary>
                {t.activity.map((a, i) => (
                  <p key={i}>
                    <button
                      className="link"
                      onClick={() => {
                        open(a.caseId)
                        requestAnimationFrame(() =>
                          document.getElementById('night-case')?.scrollIntoView({ block: 'center' }),
                        )
                      }}
                    >
                      <bdi>
                        {
                          state?.customers.find((c) => c.id === state.workflow?.cases[a.caseId]?.customerId)
                            ?.name
                        }{' '}
                        · {a.caseId}
                      </bdi>
                    </button>{' '}
                    · {a.text}
                  </p>
                ))}
                {!t.activity.length && <p>לא התקבלו אירועים חדשים ביום זה</p>}
              </details>
            ))}
          </details>
        </>
      )}
    </section>
  )
}
