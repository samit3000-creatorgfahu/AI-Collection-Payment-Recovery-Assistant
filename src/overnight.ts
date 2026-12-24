import type { State } from './types'
import { dispatch } from './cloudCommand'
import { approvals } from './approval'

export type NightTick = {
  at: string
  date: string
  activity: { caseId: string; text: string }[]
  sent: number
  replies: number
  deposits: number
  pending: number
  handoffs: number
  failed: number
}

// Scheduled execution accepts no browser command, role, invoice or payment amount.
export function overnight(prior: State | undefined, at: string) {
  const before = prior ?? dispatch(undefined, 'collector', { kind: 'start' })
  const state = dispatch(before, 'collector', { kind: 'advance', days: 1 })
  const activity: NightTick['activity'] = []
  const tick: NightTick = {
    at,
    date: state.today,
    activity,
    sent: 0,
    replies: 0,
    deposits: 0,
    pending: approvals(state).length,
    handoffs: 0,
    failed: 0,
  }
  for (const item of Object.values(state.workflow!.cases)) {
    const previous = prior?.workflow?.cases[item.id]
    for (const mail of item.mails.slice(previous?.mails.length ?? 0)) {
      if (mail.result === 'bounced') tick.failed++
      else if (mail.direction === 'in') tick.replies++
      else tick.sent++
      activity.push({
        caseId: item.id,
        text:
          (mail.result === 'bounced'
            ? 'מסירה נכשלה'
            : mail.direction === 'in'
              ? 'התקבלה תשובה'
              : 'נשלח מייל') +
          ' · ' +
          mail.subject,
      })
    }
    for (const issue of item.issues.slice(previous?.issues.length ?? 0))
      activity.push({ caseId: item.id, text: issue.title })
  }
  for (const e of state.simulation!.journal.slice(prior?.simulation?.journal.length ?? 0)) {
    if (e.skipped) continue
    if (e.failed) tick.failed++
    else if (e.kind === 'deposit') tick.deposits++
    else continue
    activity.push({ caseId: e.caseId, text: e.failed ? 'עיבוד האירוע נכשל' : 'נקלטה תנועת בנק לבדיקת התאמה' })
  }
  for (const m of state.simulation!.team?.log.slice(prior?.simulation?.team?.log.length ?? 0) ?? []) {
    tick.handoffs++
    activity.push({ caseId: m.caseId, text: m.from + ' ← ' + m.to + ' · ' + m.text })
  }
  state.nights = [...(prior?.nights ?? []), tick].slice(-36)
  return state
}
