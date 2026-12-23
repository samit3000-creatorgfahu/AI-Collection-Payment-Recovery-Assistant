import type { Strategy } from './feedback'
import type { CaseDecision } from './agent'
import type { Owner } from './types'

export type CaseStatus = 'working' | 'waiting' | 'bank' | 'human' | 'complete'
export type IssueKind = 'billing' | 'missing' | 'entity' | 'contact' | 'service' | 'deferral' | 'payment' | 'personal' | 'silence' | 'bankMatch' | 'delivery' | 'clarify' | 'plan' | 'refusal'
export type IntentKind = 'paid' | 'promise' | 'deferral' | 'billing' | 'service' | 'invoice' | 'receipt' | 'purchase' | 'billingResolved' | 'plan' | 'refusal' | 'unknown'
export type Intent = { kind: IntentKind; date: string; reference: string; english: boolean; messageId: string; amount?: number; invoiceReference?: string; secondary?: boolean }
export type Attachment = { name: string; blob: Blob }
export type CaseDocument = {
  id: string; title: string; kind: 'אסמכתה מהלקוח' | 'חשבונית' | 'קבלה'; date: string; caseIds: string[];
  file?: Attachment; reference?: string; amount?: number; paymentProof?: boolean
}
export type Mail = {
  id: string; date: string; direction: 'in' | 'out'; address: string; subject: string; body: string;
  strategy?: { kind: Strategy; confidence: 'baseline' | 'limited' | 'corroborated'; evidence: string[]; evaluateOn: string };
  documents: string[]; result: 'sent' | 'received' | 'bounced'; issueId?: string; issueIds?: string[]
}
export type Step = { id: string; date: string; actor: 'מערכת' | 'לקוח' | 'עובד'; title: string; detail: string; issueId?: string; authorizedBy?: string }
export type Issue = {
  id: string; kind: IssueKind; title: string; date: string; tried: string; resolved?: string
}
export type Task = {
  id: string; issueId: string; owner: Owner; assignee?: string; reason: string; request: string;
  kind: IssueKind; date?: string; transfers?: string[]
}
export type CollectionCase = {
  id: string; invoiceId: string; contractId: string; customerId: string; created: string;
  status: CaseStatus; nextAt: string; next: string; mails: Mail[]; steps: Step[]; issues: Issue[]; task?: Task;
  intent?: Intent; promise?: string; paymentReference?: string; paymentReported?: boolean; hold?: 'service' | 'billing' | 'deferral' | 'plan' | 'refusal';
  decisions?: CaseDecision[]; pendingIntents?: Intent[]; observations?: AgentObservation[]; outreachPaused?: boolean;
  commitments?: Commitment[]; paymentPlan?: PaymentPlan; taskRoute?: TaskRoute;
  followups: number; contactCycle?: number; nextContact: string; requestedDate?: string; billingReviewAt?: string; clarifyAt?: string; clarifyCount?: number; financeDone?: boolean; bounced?: string[]; reviewedKeys?: string[]
}
export type Commitment = { messageId: string; observed: string; date: string; amount: number; paidAtStart: number }
export type PaymentPlan = { approvedOn: string; payments: { date: string; amount: number }[]; paidAtStart: number }
export type TaskRoute = { issueId: string; owner: Owner; assignee?: string; deadline: string; escalation?: boolean }
export type AgentObservation = {
  messageId: string; source: 'rules' | 'model' | 'fallback'; confidence?: number;
  intents: Intent[]; evidence: string[]; rationale?: string; tone?: 'standard' | 'relationship'
}
export type Allocation = { invoiceId: string; amount: number }
export type BankEntry = {
  id: string; reference: string; date: string; payer: string; amount: number; currency: string;
  allocations: Allocation[]; status: 'seen' | 'verified' | 'rejected'; documentId?: string; sent?: boolean;
  nextAttempt?: string; failedOnce?: boolean; failNext?: boolean; bankNote?: string; legacyReceiptId?: string
}
export type Workflow = {
  cases: Record<string, CollectionCase>; documents: Record<string, CaseDocument>; bank: BankEntry[];
  finance: Record<string, { balance: number; status: 'פתוחה' | 'שולם חלקית' | 'שולמה' | 'נפסלה'; date: string }>;
  support: Record<string, { status: 'open' | 'resolved'; description: string }>;
  processedLegacy: boolean
}

export const caseLabels: Record<CaseStatus, string> = {
  working: 'בטיפול אוטומטי', waiting: 'ממתין ללקוח', bank: 'ממתין לאימות בנק',
  human: 'נדרש טיפול מהצוות', complete: 'הושלם',
}
