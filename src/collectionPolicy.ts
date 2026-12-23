import type { CollectionCase, Task } from './automationTypes'
import type { Owner, State } from './types'

export type CollectionPolicy = {
  reminderDays: number; maxReminders: number; preDueDays: number; materialApprovalAmount: number; adaptiveGraceDays?: number
}
export const defaultPolicy: CollectionPolicy = {
  reminderDays: 7, maxReminders: 2, preDueDays: 7, materialApprovalAmount: 50000,
}
export const collectionPolicy = (state: State) => state.collectionPolicy ?? defaultPolicy

export type Role = 'admin' | 'collector' | 'finance' | 'sales' | 'success' | 'operations' | 'manager'
export const roleLabels: Record<Role, string> = {
  admin: 'מנהל מערכת', collector: 'צוות גבייה', finance: 'כספים', sales: 'מנהל לקוח',
  success: 'הצלחת לקוח', operations: 'תפעול', manager: 'מנהלים',
}
const owners: Partial<Record<Role, Owner>> = {
  collector: 'צוות גבייה', finance: 'כספים', sales: 'מנהל הלקוח', success: 'הצלחת לקוח', operations: 'תפעול',
}
export function canAct(role: Role, action: 'policy' | 'finance' | 'material' | 'route' | 'outreach' | 'task', task?: Task) {
  if (role === 'admin') return true
  switch (action) {
    case 'policy': case 'material': case 'route': return role === 'manager'
    case 'finance': return role === 'finance'
    case 'outreach': return role === 'collector' || role === 'manager'
    case 'task': return !!task && owners[role] === task.owner
  }
}
export function requireRole(role: Role, action: Parameters<typeof canAct>[1], task?: Task) {
  if (!canAct(role, action, task)) throw new Error('התפקיד הנבחר אינו מורשה לבצע פעולה זו.')
}
export function validatePolicy(input: CollectionPolicy) {
  const limits = { reminderDays: [1, 30], maxReminders: [1, 8], preDueDays: [0, 30], materialApprovalAmount: [0, 100000000] }
  for (const [key, range] of Object.entries(limits) as [keyof typeof limits, number[]][]) {
    if (!Number.isInteger(input[key]) || input[key] < range[0] || input[key] > range[1]) {
      throw new Error('הגדירו תדירות של 1–30 ימים, 1–8 פניות, חלון מוקדם של 0–30 ימים וסף אישור תקין.')
    }
  }
  const adaptiveGraceDays = input.adaptiveGraceDays ?? 0
  if (!Number.isInteger(adaptiveGraceDays) || adaptiveGraceDays < 0 || adaptiveGraceDays > 7) {
    throw new Error('מרווח המעקב הנוסף חייב להיות בין 0 ל־7 ימים.')
  }
  return { ...input, adaptiveGraceDays }
}
export const isPaused = (item: CollectionCase) => !!item.outreachPaused
