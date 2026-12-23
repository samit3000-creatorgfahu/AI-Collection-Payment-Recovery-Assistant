import { cents, validDate } from './engine'
import type { PaymentPlan } from './automationTypes'

export function approvedPlan(text: string, today: string, balance: number, verified: number): PaymentPlan {
  const payments = text.trim().split(/\r?\n/).map(line => {
    const match = /^(\d{4}-\d{2}-\d{2})\s+(\d+(?:\.\d{1,2})?)$/.exec(line.trim())
    if (!match || !validDate(match[1]) || match[1] < today || !(Number(match[2]) > 0)) {
      throw new Error('יש להזין בכל שורה תאריך עתידי או נוכחי וסכום חיובי, למשל 2027-01-10 500.')
    }
    return { date: match[1], amount: Number(match[2]) }
  }).sort((a, b) => a.date.localeCompare(b.date))
  if (payments.length < 2 || payments.length > 24 || new Set(payments.map(part => part.date)).size !== payments.length ||
    payments.reduce((sum, part) => sum + cents(part.amount), 0) !== cents(balance)) {
    throw new Error('נדרשים 2–24 מועדים שונים שסכומם שווה ליתרת החשבונית.')
  }
  return { approvedOn: today, paidAtStart: verified, payments }
}

export function remainingPlan(plan: PaymentPlan, verified: number, balance: number) {
  let paid = Math.max(0, cents(verified) - cents(plan.paidAtStart))
  let remaining = cents(balance)
  return plan.payments.flatMap(part => {
    const allocated = Math.min(paid, cents(part.amount))
    paid -= allocated
    const outstanding = Math.min(remaining, cents(part.amount) - allocated)
    remaining -= outstanding
    return outstanding > 0 ? [{ date: part.date, amount: outstanding / 100 }] : []
  })
}
