import { useViewState } from './viewHistory'
import { useState } from 'react'
import type { Desk } from './PlanningDesk'
import { invoiceView, cents, shift } from './engine'
import { Header, Money, formatDate } from './ui'
import { applyControl } from './agent'
import { canAct, type Role } from './collectionPolicy'
import { caseLabels } from './automationTypes'

const defaults = {
  q: '',
  status: '',
  group: 'name',
  sort: 'balance',
  industry: '',
  team: '',
  from: '',
  to: '',
  show: true,
}
export type View = typeof defaults
const columns = {
  name: 'לקוח',
  industry: 'ענף',
  tier: 'דרג',
  team: 'מחלקה',
  staff: 'עובד',
  age: 'גיל חוב',
  reason: 'סיבת עיכוב',
  pattern: 'הרגלי תשלום',
}
export function Explorer({ state, open, customer, save, role }: Desk & { role: Role }) {
  const [v, set] = useViewState('v', defaults),
    [name, rename] = useState(''),
    [selected, pick] = useState<string[]>([]),
    [error, fail] = useState('')
  const [group, focus] = useViewState('group', ''),
    [limit, more] = useViewState('limit', 50)
  const update = (patch: Partial<View>) => {
    set({ ...v, ...patch })
    focus('')
    pick([])
    more(50)
  }
  const contracts = new Map(state.contracts.map((t) => [t.id, t.customerId]))
  const customers = new Map(state.customers.map((c) => [c.id, c]))
  const data = state.invoices.flatMap((inv) => {
    const c = customers.get(contracts.get(inv.contractId) ?? '')
    if (!c) return []
    const item = state.workflow?.cases[inv.id],
      view = invoiceView(inv, state)
    const issue = item?.issues.find(
      (i) => !i.resolved && ['billing', 'service', 'entity', 'refusal'].includes(i.kind),
    )
    const payments = state.operationalMemory?.[c.id]?.payments ?? []
    const age = !view.balance
      ? 'שולמה'
      : !view.overdue
        ? 'טרם באיחור'
        : view.overdue <= 30
          ? '1–30'
          : view.overdue <= 60
            ? '31–60'
            : view.overdue <= 90
              ? '61–90'
              : 'מעל 90'
    const flags = [
      inv.reviewed === 'invalid'
        ? 'פסולה'
        : inv.issued > state.today
          ? 'עתידית'
          : !view.balance
            ? 'שולמה'
            : 'פתוחה',
      view.overdue ? 'באיחור' : '',
      view.balance && view.net ? 'תשלום חלקי' : '',
      issue ? 'מחלוקת' : '',
      inv.credit ? 'זיכוי' : '',
      item?.status === 'bank' ? 'אימות בנק' : '',
      view.balance && view.due >= state.today && view.due <= shift(state.today, 7)
        ? 'לפירעון בשבוע הקרוב'
        : '',
    ].filter(Boolean)
    return [
      {
        ...view,
        inv,
        c,
        item,
        flags,
        age,
        name: c.name,
        tier: c.tier,
        industry: c.industry || 'לא ידוע',
        team: item?.task?.owner || 'ללא משימה',
        staff: item?.task?.assignee || 'ללא שיוך',
        reason: issue?.title || 'ללא מחלוקת',
        pattern:
          payments.length < 3
            ? 'מידע חלקי'
            : payments.filter((p) => p.delay > 0).length > payments.length / 2
              ? 'לרוב באיחור'
              : 'לרוב בזמן',
        exposure: flags[0] === 'פתוחה' ? view.balance : 0,
      },
    ]
  })
  const rows = data
    .filter(
      (r) =>
        (!v.status || r.flags.includes(v.status)) &&
        (!v.industry || r.industry === v.industry) &&
        (!v.team || r.team === v.team) &&
        (!v.from || r.due >= v.from) &&
        (!v.to || r.due <= v.to) &&
        [r.name, r.inv.id, r.staff, r.c.contact, r.reason, r.pattern]
          .join(' ')
          .toLowerCase()
          .includes(v.q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      v.sort === 'balance'
        ? b.exposure - a.exposure
        : v.sort === 'due'
          ? a.due.localeCompare(b.due)
          : a.name.localeCompare(b.name),
    )
  const key = v.group as keyof typeof columns
  const groups = new Map<string, number>()
  for (const r of rows) groups.set(r[key], (groups.get(r[key]) ?? 0) + cents(r.exposure))
  const visible = rows.filter((r) => !group || r[key] === group),
    chosen = visible.filter((r) => selected.includes(r.inv.id))
  const report = chosen.length ? chosen : visible
  function download() {
    const records = [
      ['לקוח', 'חשבונית', 'מועד', 'סכום', 'זיכוי', 'שולם', 'חשיפה', 'מצב', columns[key]],
      ...report.map((r) => [
        r.name,
        r.inv.id,
        r.due,
        r.inv.amount,
        r.inv.credit,
        r.net,
        r.exposure,
        r.flags.join(' · '),
        r[key],
      ]),
    ]
    const text = records
      .map((line) =>
        line
          .map(
            (cell) =>
              '"' +
              String(cell)
                .replace(/^([\s]*[=+@-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }))
    link.download = 'receivables.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const toggle = (pause: boolean) =>
    save(
      (s) =>
        chosen.reduce(
          (p, r) => applyControl(p, role, { kind: pause ? 'pause' : 'resume', caseId: r.inv.id }),
          s,
        ),
      'הפניות עודכנו',
    )
      .then(() => pick([]))
      .catch((e) => fail(e.message))
  return (
    <div className="lab">
      <Header
        title="חקירת חשבוניות"
        subtitle="יתרות של חשבוניות שהופקו וטרם שולמו · חיובים פסולים ועתידיים אינם נכללים בחשיפה"
      />
      <section className="card detail-card">
        <div className="inline-actions">
          <label>
            חיפוש חופשי{' '}
            <input
              type="search"
              placeholder="לקוח, עובד או חשבונית"
              value={v.q}
              onChange={(e) => update({ q: e.target.value })}
            />
          </label>
          {(['status', 'industry', 'team'] as const).map((k) => (
            <label key={k}>
              {{ status: 'מצב חשבונית', industry: 'ענף', team: 'מחלקה' }[k]}{' '}
              <select value={v[k]} onChange={(e) => update({ [k]: e.target.value })}>
                <option value="">הכול</option>
                {[...new Set(data.flatMap((r) => (k === 'status' ? r.flags : [r[k]])))].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            קיבוץ לפי{' '}
            <select value={v.group} onChange={(e) => update({ group: e.target.value })}>
              {Object.entries(columns).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <button className="link" onClick={() => update(defaults)}>
            ניקוי
          </button>
        </div>
        <details>
          <summary>טווח פירעון, עמודות ותצוגות שמורות</summary>
          <div className="inline-actions">
            {(['from', 'to'] as const).map((k) => (
              <label key={k}>
                {k === 'from' ? 'מתאריך' : 'עד תאריך'}{' '}
                <input type="date" value={v[k]} onChange={(e) => update({ [k]: e.target.value })} />
              </label>
            ))}
            <label>
              <input type="checkbox" checked={v.show} onChange={() => update({ show: !v.show })} /> פירוט חיוב
              וזיכוי
            </label>
            <input
              aria-label="שם תצוגה"
              placeholder="שם תצוגה"
              maxLength={40}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <button
              className="button secondary"
              disabled={!name.trim()}
              onClick={() =>
                save((s) => ({ ...s, views: { ...s.views, [name.trim()]: v } }), 'התצוגה נשמרה').catch((e) =>
                  fail(e.message),
                )
              }
            >
              שמירת תצוגה
            </button>
            {Object.entries(state.views ?? {}).map(([n, f]) => (
              <button className="link" key={n} onClick={() => update(f)}>
                {n}
              </button>
            ))}
          </div>
        </details>
        <div className="group-list">
          {[...groups]
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => (
              <button
                key={k}
                aria-pressed={group === k}
                onClick={() => {
                  focus(group === k ? '' : k)
                  pick([])
                }}
              >
                {k} <Money value={n / 100} />
              </button>
            ))}
        </div>
      </section>
      <section className="card detail-card">
        <div className="inline-actions">
          <h2>
            {report.length} {chosen.length ? 'נבחרו' : 'חשבוניות'} ·{' '}
            <Money value={report.reduce((n, r) => n + cents(r.exposure), 0) / 100} />
          </h2>
          <select
            aria-label="מיון חשבוניות"
            value={v.sort}
            onChange={(e) => update({ sort: e.target.value })}
          >
            <option value="balance">חשיפה גבוהה תחילה</option>
            <option value="due">פירעון מוקדם</option>
            <option value="name">שם לקוח</option>
          </select>
          <button className="button secondary" onClick={download} disabled={!report.length}>
            ייצוא CSV
          </button>
          {!!chosen.length && (
            <>
              <button className="link" onClick={() => pick([])}>
                ביטול בחירה
              </button>
              {canAct(role, 'outreach') &&
                chosen.every((r) => r.item && r.item.status !== 'complete') &&
                [true, false].map((b) => (
                  <button className="button secondary" key={String(b)} onClick={() => toggle(b)}>
                    {b ? 'השהיית פניות' : 'חידוש פניות'}
                  </button>
                ))}
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>בחירה</th>
                <th>לקוח וחשבונית</th>
                <th>פירעון</th>
                {v.show && (
                  <>
                    <th>חיוב</th>
                    <th>זיכוי</th>
                    <th>שולם</th>
                  </>
                )}
                <th>חשיפה</th>
                <th>מצב</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, limit).map((r) => (
                <tr key={r.inv.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={'בחירת ' + r.inv.id}
                      checked={selected.includes(r.inv.id)}
                      onChange={(e) =>
                        pick(
                          e.target.checked ? [...selected, r.inv.id] : selected.filter((x) => x !== r.inv.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <button className="link" onClick={() => (r.item ? open(r.inv.id) : customer(r.c.id))}>
                      <bdi>{r.name}</bdi>
                      <br />
                      <bdi>{r.inv.id}</bdi>
                    </button>
                  </td>
                  <td>{formatDate(r.due)}</td>
                  {v.show && (
                    <>
                      <td>
                        <Money value={r.inv.amount} />
                      </td>
                      <td>
                        <Money value={r.inv.credit} />
                      </td>
                      <td>
                        <Money value={r.net} />
                      </td>
                    </>
                  )}
                  <td>
                    <Money value={r.exposure} />
                  </td>
                  <td>
                    {r.flags.join(' · ')}
                    {r.item && (
                      <small>{r.item.outreachPaused ? 'פניות מושהות' : caseLabels[r.item.status]}</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <p>אין רשומות המתאימות לסינון</p>}
        {limit < visible.length && (
          <button className="link" onClick={() => more(limit + 50)}>
            הצגת 50 נוספות
          </button>
        )}
      </section>
    </div>
  )
}
