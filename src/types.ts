import type { CustomerMemory } from './feedback'
import type { ApprovalRecord } from './approval'
import type { Simulation } from './simulation'
import type { Workflow } from './automationTypes'
import type { CollectionPolicy } from './collectionPolicy'

export const owners = ['צוות גבייה', 'כספים', 'מנהל הלקוח', 'הצלחת לקוח', 'תפעול'] as const
export type Owner = typeof owners[number]
export type Tier = 'Tier 1' | 'Tier 2' | 'Tier 3'
export type Risk = 'גבוה' | 'בינוני' | 'נמוך' | 'מידע חלקי'
export type Region = 'אמריקה' | 'אירופה והמזה״ת' | 'אסיה־פסיפיק'
export type Provenance = 'demo' | 'imported'
export type Customer = {
  id: string; name: string; initials: string; tier: Tier; region: Region;
  payer: string; contact: string; relationship: boolean;
  source: Provenance; evidence: string; evidenceSource: string; evidenceDate: string
  alternateContact?: string; personalOnly?: boolean
  industry?: string; accountOwner?: string; ownerInactive?: boolean; backupOwner?: string
}
export type Contract = {
  id: string; customerId: string; value: number; renewal: string;
  billingName: string; expected: number; expectedOn: string
  purchaseOrder?: string; terms?: number
}
export type Invoice = {
  id: string; contractId: string; issued: string; due: string; amount: number;
  reportedBalance: number | null; billingName: string; credit: number;
  revisedDue: string; source: Provenance; reviewed: 'open' | 'valid' | 'invalid';
  invalidReason: string
}
export type Receipt = {
  id: string; contractId: string; invoiceId: string; date: string;
  amount: number; verified: boolean; refunded: number
}
export type EventType = 'message' | 'paid_claim' | 'deferral' | 'service' | 'billing' | 'promise' | 'receipt' | 'note' | 'closed'
export type CaseEvent = {
  id: string; customerId: string; invoiceId: string; date: string; type: EventType;
  text: string; targetDate: string; closed: boolean; simulated: boolean
}
export type ActionType = 'reminder' | 'personal' | 'verify' | 'approve_date' | 'service' | 'billing' | 'entity' | 'missing' | 'collect_info'
export type Status = 'המלצה חדשה' | 'אושרה' | 'נדחתה' | 'בוצעה' | 'הוחלפה'
export type Recommendation = {
  id: string; customerId: string; invoiceId: string; type: ActionType; title: string;
  reason: string; evidence: string[]; owner: Owner; priority: 1 | 2 | 3; at: string;
  risk: Risk; message: string; eventId?: string
}
export type Decision = {
  status: Status; owner: Owner; message: string; reason: string; date: string
}
export type CaseRecord = { recommendation: Recommendation; decision: Decision }
export type PlannedUse = { id: string; label: string; date: string; amount: number }
export type CashPlan = { opening: number; uses: PlannedUse[] }
export type ForecastSnapshot = { date: string; estimatedByDay: Record<string, number> }
export type State = {
  nights?: import("./overnight").NightTick[]
  follow?:import('./ActionDesk').Follow[]
  assumptions?:import('./planning').Assumptions; views?:Record<string,import('./Explorer').View>
  simulation?: Simulation; approvalHistory?: ApprovalRecord[]; operationalMemory?: Record<string, CustomerMemory>;
  version: 1; today: string; scenario: string; auto: boolean;
  customers: Customer[]; contracts: Contract[]; invoices: Invoice[]; receipts: Receipt[];
  events: CaseEvent[]; decisions: Record<string, CaseRecord>; workflow?: Workflow; cashPlan?: CashPlan; collectionPolicy?: CollectionPolicy; forecastSnapshots?: ForecastSnapshot[]
}
