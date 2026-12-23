import { SignalIcon, ChevronLeft, CircleAlert, CircleHelp, Landmark, Wallet } from './SignalIcon'
import type { ReactNode } from 'react'
import type { CaseRecord, Risk } from './types'

export const money = (value: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
}).format(value)
export const formatDate = (value: string) => value ? new Intl.DateTimeFormat('he-IL', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(value)) : '—'

export const glossary = [
  ['Accounts Receivable (AR)', 'יתרות לקוחות פתוחות', 'סך החיובים הפתוחים לאחר זיכויים ותשלומים מאומתים ששויכו.'],
  ['Aging', 'יתרות לפי זמן האיחור', 'חלוקת היתרות לפי הזמן שחלף ממועד הפירעון.'],
  ['Overdue', 'פיגור בתשלום', 'ימי האיחור של חשבונית עם יתרה חיובית.'],
  ['Payment Risk', 'סיכון לתשלום', 'סיווג לפי סימנים כגון דפוסי איחור והבטחות תשלום שלא קוימו.'],
  ['Tier', 'דרגת לקוח', 'רמת חשיבות שהוגדרה לעסקה. Tier 1 מייצג את הדרגה הגבוהה ביותר.'],
  ['Payment Allocation', 'שיוך תקבול', 'קישור כסף שהתקבל לחשבונית מסוימת.'],
  ['Promise to Pay', 'הבטחת תשלום', 'מועד שבו הלקוח התחייב לשלם. משמש לקביעת המעקב הבא.'],
  ['Dispute', 'מחלוקת', 'טענה לגבי החיוב או השירות המצריכה טיפול ובירור.'],
  ['Account Executive (AE)', 'מנהל הלקוח', 'גורם מסחרי שעשוי לפנות אישית ללקוח שאיתו הוא בקשר.'],
  ['Customer Success (CS)', 'הצלחת לקוח', 'הצוות המטפל בחסמי שירות ושימוש מול הלקוח.'],
  ['Dunning', 'מעקב ותזכורות גבייה', 'פניות המתוזמנות לפי יתרה, מועד תשלום והתגובה האחרונה.'],
  ['Proof of Payment', 'אסמכתת תשלום', 'מסמך מהלקוח שעוזר לאתר העברה בבנק.'],
  ['Bank Verification', 'אימות בבנק', 'בדיקה אנושית של קבלת הכסף, בנפרד מאסמכתת הלקוח.'],
  ['Audit Trail', 'יומן טיפול', 'היסטוריית פעולות, החלטות ותוצאות שנשמרה בתיק.'],
  ['Renewal', 'חידוש חוזה', 'מועד סיום התקופה והיערכות להמשך ההתקשרות.'],
]

export function Brand() {
  return <div className="brand company-brand">
    <SignalIcon name="signal" size={30} className="wordmark-signal" />
    <div className="brand-text"><strong><bdi>Vicarius</bdi></strong><small><bdi>AI Collections</bdi></small></div>
  </div>
}
export function Money({ value }: { value: number }) { return <bdi className="number">{money(value)}</bdi> }
export function RiskBadge({ risk }: { risk: Risk }) {
  const tone = { גבוה: 'high', בינוני: 'medium', נמוך: 'low', 'מידע חלקי': 'muted' }[risk]
  return <span className={'pill ' + tone}><i />{risk}</span>
}
export function Priority({ value }: { value: number }) {
  return <span className={'priority p' + value}>P{value}</span>
}
export function Avatar({ initials, index = 0 }: { initials: string, index?: number }) {
  return <span className={'avatar color-' + (index % 5)} aria-hidden="true">{initials}</span>
}
export function CustomerLink({ name, initials, index, onClick }: { name: string, initials: string, index: number, onClick: () => void }) {
  return <button className="customer-link" onClick={onClick}><Avatar initials={initials} index={index} /><bdi>{name}</bdi></button>
}
export function Header({ title, subtitle, children }: { title: string, subtitle: string, children?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{children && <div className="heading-actions">{children}</div>}</div>
}
export function SectionTitle({ title, subtitle, children }: { title: string, subtitle?: string, children?: ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{children}</div>
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><CircleHelp size={20} />{children}</div>
}
export function CardLink({ icon, label, value, note, tone, onClick }: { icon: ReactNode, label: string, value: ReactNode, note: string, tone: string, onClick: () => void }) {
  return <button className="kpi card" onClick={onClick}><div className="kpi-top"><span className={'kpi-icon ' + tone}>{icon}</span></div>
    <span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong><span className="kpi-note">{note}</span></button>
}
export function Breadcrumb({ label, onClick }: { label: string, onClick: () => void }) {
  return <button className="link breadcrumb" onClick={onClick}>{label}<ChevronLeft size={14} /></button>
}
export function StatusBadge({ record }: { record: CaseRecord }) {
  const palette = { 'המלצה חדשה': 'medium', אושרה: 'blue', נדחתה: 'muted', בוצעה: 'low', הוחלפה: 'muted' }
  return <span className={'pill ' + palette[record.decision.status]}>{record.decision.status}</span>
}

export const paymentKinds = [
  { value: 'pending', label: 'כל החשבוניות הפתוחות', icon: Wallet },
  { value: 'late', label: 'חשבוניות באיחור', icon: CircleAlert },
  { value: 'renewals', label: 'חידושים מתקרבים', icon: Landmark },
] as const
