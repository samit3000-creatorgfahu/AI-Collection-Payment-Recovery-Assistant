import { useViewState } from './viewHistory'
import { useState } from 'react'
import { operationalCases } from './agent'
import { cents } from './engine'
import { canAct, type Role } from './collectionPolicy'
import { DocButton } from './Collection'
import { Header, Money, formatDate } from './ui'
import type { Desk } from './PlanningDesk'
import type { State } from './types'

export type Follow = {
  id: string
  caseId: string
  date: string
  label: string
  amount: number
  choice: 'התקבלה' | 'נדחתה' | 'דווח ביצוע'
  net: number
}
export function priorities(state: State) {
  return operationalCases(state).flatMap((row) => {
    const { item, blockers, missed, overdue, amount, deadline } = row
    const dispute = blockers.find((b) => ['billing', 'service', 'entity'].includes(b.kind))
    const observed =
      state.operationalMemory?.[item.customerId]?.attempts.filter(
        (a) => a.caseId === item.id && a.mature && a.delivery === 'sent' && !a.response && !a.recovered,
      ) ?? []
    const silence = observed.length >= 2 && item.mails.at(-1)?.direction === 'out'
    const broken = missed && !item.promise
    if (
      item.status === 'complete' ||
      !amount ||
      (!dispute && !item.task && !broken && !silence && item.status !== 'bank' && overdue < 30)
    )
      return []
    const label =
      item.status === 'bank'
        ? 'אימות מול הבנק'
        : dispute
          ? dispute.title
          : item.task?.request ||
            (broken
              ? 'בירור התחייבות שלא קוימה'
              : silence
                ? 'בדיקת כתובת חלופית מאושרת'
                : 'בחינת תנאי אשראי לפני החידוש')
    const why =
      item.task?.reason ||
      dispute?.tried ||
      (broken
        ? missed + ' התחייבויות שלא קוימו'
        : silence
          ? observed.length + ' פניות ללא תגובה בחלונות שנבדקו'
          : overdue + ' ימי איחור')
    const owner =
      item.task?.owner || (item.status === 'bank' ? 'כספים' : overdue >= 30 ? 'מנהל הלקוח' : 'צוות גבייה')
    const id = JSON.stringify([item.id, label, item.task?.id, dispute?.id, missed, observed.length])
    return [
      {
        ...row,
        id,
        owner,
        label,
        why,
        urgent: (!!deadline && deadline <= state.today) || overdue >= 30,
        dispute,
      },
    ]
  })
}
export function ActionDesk({
  state,
  open,
  save,
  role,
  compose,
}: Desk & { role: Role; compose: (id: string) => void }) {
  const [tab, choose] = useViewState('tab', 'המלצות'),
    [q, search] = useViewState('q', ''),
    [sort, order] = useViewState('sort', 'דחיפות'),
    [err, fail] = useState(''),
    [cap, more] = useViewState('cap', 30)
  const matches = (...values: unknown[]) => values.join(' ').toLowerCase().includes(q.toLowerCase())
  const all = operationalCases(state)
  const rows = priorities(state).filter((r) => matches(r.customer?.name, r.item.id, r.label, r.owner))
  if (sort === 'יתרה') rows.sort((a, b) => b.amount - a.amount)
  if (sort === 'מחלוקות') rows.sort((a, b) => Number(!!b.dispute) - Number(!!a.dispute))
  if (sort === 'התחייבויות') rows.sort((a, b) => b.missed - a.missed)
  const mails = all
    .flatMap((r) =>
      r.item.mails
        .filter(
          (m) =>
            (tab === 'כל הדואר' ||
              (tab === 'נכנס'
                ? m.direction === 'in'
                : tab === 'כשלי מסירה'
                  ? m.result === 'bounced'
                  : m.direction === 'out')) &&
            matches(r.customer?.name, r.item.id, m.subject, m.body, m.address),
        )
        .map((m) => ({ ...r, m })),
    )
    .reverse()
    .sort((a, b) => b.m.date.localeCompare(a.m.date))
  const history = (state.follow ?? [])
    .slice()
    .reverse()
    .filter((h) =>
      matches(
        h.label,
        h.caseId,
        state.customers.find((c) => c.id === state.workflow?.cases[h.caseId]?.customerId)?.name,
      ),
    )
  const selected = tab === 'המלצות' ? rows : tab === 'מעקב ביצוע' ? history : mails
  function mark(id: string, choice: Follow['choice']) {
    save((s) => {
      const r = priorities(s).find((r) => r.id === id)
      const last = s.follow?.findLast((f) => f.id === id)
      if (!r || last?.choice === choice || (choice === 'דווח ביצוע' && last?.choice !== 'התקבלה'))
        throw Error('ההמלצה השתנתה. בדקו שוב את הנתונים.')
      const follow: Follow = {
        date: s.today,
        id,
        label: r.label,
        caseId: r.item.id,
        amount: r.amount,
        net: r.view?.net ?? 0,
        choice,
      }
      return { ...s, follow: [...(s.follow ?? []), follow] }
    }, 'המעקב עודכן').catch((e) => fail(e.message))
  }
  return (
    <div className="lab">
      <Header
        title="פניות והמלצות"
        subtitle="החלטות צוות, מיילים וראיות לפי לקוח · אישורים כספיים נשארים במרכז האישורים"
      />
      <section className="card detail-card">
        <div className="inline-actions">
          {['המלצות', 'מעקב ביצוע', 'נכנס', 'יוצא', 'כשלי מסירה', 'כל הדואר'].map((t) => (
            <button
              className="button secondary"
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                choose(t)
                more(30)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="inline-actions">
          <input
            type="search"
            aria-label="חיפוש בפניות"
            placeholder="לקוח, חשבונית או תוכן"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {tab === 'המלצות' && (
            <label>
              סדר עדיפות
              <select value={sort} onChange={(e) => order(e.target.value)}>
                {['דחיפות', 'יתרה', 'מחלוקות', 'התחייבויות'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          <strong>{selected.length} רשומות</strong>
        </div>
        {err && <p role="alert">{err}</p>}
        {tab === 'המלצות' ? (
          <>
            <p>
              חשיפה בעשרת התיקים הראשונים לפי הסדר הנבחר ·{' '}
              <Money value={rows.slice(0, 10).reduce((n, r) => n + cents(r.amount), 0) / 100} /> לפני גבייה.
              אין ודאות שהסכום יתקבל.
            </p>
            {rows.slice(0, cap).map((r) => {
              const last = history.find((h) => h.id === r.id) ?? state.follow?.findLast((h) => h.id === r.id)
              return (
                <article key={r.id}>
                  <button className="link" onClick={() => open(r.item.id)}>
                    <bdi>
                      {r.customer?.name} · {r.item.invoiceId}
                    </bdi>
                  </button>{' '}
                  · <Money value={r.amount} />
                  <h3>{r.label}</h3>
                  <p>
                    {r.why} · {r.owner} · {r.urgent ? 'בעדיפות גבוהה' : 'מעקב'} · {formatDate(r.deadline)}
                  </p>
                  <small>
                    פעולה אחרונה · {r.item.steps.at(-1)?.title} · המשך טיפול · {r.item.next}
                  </small>
                  <div className="inline-actions">
                    <button className="button primary" onClick={() => open(r.item.id)}>
                      לתיק ולביצוע
                    </button>
                    {last && <strong>{last.choice}</strong>}
                    {last?.choice !== 'דווח ביצוע' && (
                      <>
                        <button
                          className="link"
                          onClick={() => mark(r.id, last?.choice === 'התקבלה' ? 'דווח ביצוע' : 'התקבלה')}
                        >
                          {last?.choice === 'התקבלה' ? 'דיווח ביצוע' : 'קבלת המלצה'}
                        </button>
                        {last?.choice !== 'נדחתה' && (
                          <button className="link" onClick={() => mark(r.id, 'נדחתה')}>
                            דחיית המלצה
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </>
        ) : tab === 'מעקב ביצוע' ? (
          history.slice(0, cap).map((h, i) => {
            const r = all.find((r) => r.item.id === h.caseId)
            return (
              <article key={i}>
                <button className="link" onClick={() => open(h.caseId)}>
                  {r?.customer?.name} · {h.caseId}
                </button>{' '}
                · {formatDate(h.date)} · {h.label} · {h.choice}
                <p>
                  שינוי בתקבולים מאומתים מאז הרישום{' '}
                  <Money value={(cents(r?.view?.net ?? 0) - cents(h.net)) / 100} /> · אין בכך הוכחה להשפעת
                  הפעולה
                </p>
              </article>
            )
          })
        ) : (
          mails.slice(0, cap).map(({ item, m, customer, amount }) => (
            <article key={item.id + m.id}>
              <button className="link" onClick={() => open(item.id)}>
                <bdi>
                  {customer?.name} · {item.invoiceId}
                </bdi>
              </button>{' '}
              · {formatDate(m.date)} ·{' '}
              {m.result === 'bounced' ? 'חזר' : m.direction === 'in' ? 'התקבל' : 'נשלח'} ·{' '}
              <Money value={amount} />
              <details>
                <summary dir="auto">{m.subject}</summary>
                <small>{m.address}</small>
                <p dir="auto">{m.body}</p>
                {m.documents.map(
                  (k) =>
                    state.workflow?.documents[k] && (
                      <DocButton key={k} doc={state.workflow.documents[k]} state={state} />
                    ),
                )}
                <small>
                  {item.next} · {formatDate(item.nextAt)}
                </small>
                {canAct(role, 'outreach') &&
                  !item.hold &&
                  !item.paymentReported &&
                  item.status !== 'complete' && (
                    <button className="button secondary" onClick={() => compose(item.id)}>
                      ניסוח מייל ללקוח
                    </button>
                  )}
              </details>
            </article>
          ))
        )}
        {!selected.length && <p>אין תוצאות להצגה</p>}
        {selected.length > cap && (
          <button className="link" onClick={() => more(cap + 30)}>
            הצגת רשומות נוספות
          </button>
        )}
      </section>
    </div>
  )
}
