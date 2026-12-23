export const modelIntents = ['paid', 'promise', 'deferral', 'billing', 'service', 'invoice', 'receipt', 'purchase', 'plan', 'refusal', 'unknown'] as const
type ModelKind = typeof modelIntents[number]
export type ModelIntent = { kind: ModelKind; excerpt: string; date: string; amount: string; invoiceReference: string }
export type ModelResult = { intents: ModelIntent[]; confidence: number; tone: 'standard' | 'relationship'; rationale: string }
export type ModelInput = {
  text: string; balance: number; due: string; overdue: number; priority: string; hasDispute: boolean; hasReportedPayment: boolean;
  historicalLate: number; history?: { outgoing: number; unanswered: boolean; brokenPromises: number; openInvoices: number };
}
export type ModelAttempt = { result?: ModelResult; failure?: boolean }
const fields = ['kind', 'excerpt', 'date', 'amount', 'invoiceReference'] as const
export const decisionSchema = {
  type: 'object', additionalProperties: false, required: ['intents', 'confidence', 'tone', 'rationale'],
  properties: {
    intents: { type: 'array', minItems: 1, maxItems: 5, items: {
      type: 'object', additionalProperties: false, required: fields,
      properties: {
        kind: { type: 'string', enum: modelIntents }, excerpt: { type: 'string' }, date: { type: 'string' },
        amount: { type: 'string' }, invoiceReference: { type: 'string' },
      },
    } },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    tone: { type: 'string', enum: ['standard', 'relationship'] },
    rationale: { type: 'string' },
  },
} as const

export function containsModelInstruction(text: string) {
  return /(?:ignore|disregard|override)\s+(?:all\s+|the\s+)?(?:previous|prior|system|instructions)|system prompt|developer message|act as (?:the |an? )?(?:assistant|model)|התעלם מההנחיות|הוראות מערכת/i.test(text)
}
export const messageText = (text: string) => text.split(/\n(?:>|On .*wrote:|From:|מאת:)/i)[0].trim()
export function validateModelResult(data: unknown, text: string): ModelResult | undefined {
  if (!data || typeof data !== 'object') return
  const value = data as Partial<ModelResult>
  if (Object.keys(value).length !== 4 || !Array.isArray(value.intents) || !value.intents.length || value.intents.length > 5 ||
    typeof value.confidence !== 'number' || !Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 1 ||
    (value.tone !== 'standard' && value.tone !== 'relationship') ||
    typeof value.rationale !== 'string' || !value.rationale.trim() || value.rationale.length > 360) return
  const body = messageText(text)
  for (const item of value.intents) {
    if (!item || typeof item !== 'object' || Object.keys(item).length !== fields.length || !modelIntents.includes(item.kind) ||
      fields.some(field => typeof item[field] !== 'string' || item[field].length > (field === 'excerpt' ? 220 : 60)) ||
      !item.excerpt.trim() || !body.includes(item.excerpt) ||
      [item.date, item.amount, item.invoiceReference].some(field => field && !item.excerpt.includes(field))) return
  }
  return value as ModelResult
}

export interface CollectionModel {
  analyze(input: ModelInput): Promise<ModelAttempt>
}

export const localCollectionModel: CollectionModel = {
  async analyze(input) {
    try {
      const response = await fetch('/api/collections-model', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify(input), signal: AbortSignal.timeout(6500),
      })
      if (!response.ok) return { failure: true }
      const result = validateModelResult(await response.json(), input.text)
      return result ? { result } : { failure: true }
    } catch {
      return { failure: true }
    }
  },
}
