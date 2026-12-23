import type { ReactNode } from 'react'

const line = (d: string) => <path d={d} />
const node = (cx: number, cy: number, r = 1.5) => <circle cx={cx} cy={cy} r={r} />
const box = (x: number, y: number, width: number, height: number, rx = 1.4) => <rect x={x} y={y} width={width} height={height} rx={rx} />

const marks = {
  ledger: <>{line('M5 4h7v16H5V4m7 0h7v16h-7M7.5 8.5h2m5 0h2m-9 7h2m5 0h2m-8-3h2m4 0h2')}{node(12,12.5,1.05)}</>,
  verification: <>{line('M4 7h3l4 4m-7 6h3l4-4m3 0 2 2 4-4')}{node(4,7,1)}{node(4,17,1)}{node(12,12,1.35)}</>,
  gate: <>{line('M4 12h6m4 0h6M8 4h8M8 20h8m-6-13 2 2 2-2m-4 10 2-2 2 2')}{node(12,12,2)}</>,
  sandbox: <>{line('m12 4 8 4v8l-8 4-8-4V8zm0 8 8-4m-8 4L4 8m8 4v8')}{node(12,12,1.5)}</>,
  signal: <>{line('M5.5 17.5 17.5 6.5')}{node(4.5,18.5,2.2)}{node(18.5,5.5,2.2)}</>,
  agent: <>{line('M6 17.5 11 7m2 0 5 10.5M8 19h8')}{node(12,5,2)}{node(6,19,2)}{node(18,19,2)}{line('M12 10.5v5m-2.5-2.5h5')}</>,
  overview: <>{line('m3 10 9-7 9 7M5 9v11h14V9m-10 11v-6h6v6')}{node(12,10,.9)}</>,
  customers: <>{node(10,7.5,3)}{line('M3 20v-2.5a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5V20m-.5-15a3 3 0 0 1 1 5.6M21 20v-2a5 5 0 0 0-3.2-4.6')}</>,
  company: <>{line('M3 20h18M6 20V8h5V4h7v16m-9 0v-3m5 3v-3M9 11h.1M9 14h.1M15 7h.1M15 10h.1M15 13h.1')}</>,
  invoice: <>{line('M6 3h8l4 4v14l-3-1.7-3 1.7-3-1.7L6 21zm8 0v5h4M9 11h6m-6 3h6m-6 3h3')}</>,
  bank: <>{line('m3 9 9-5 9 5H3m1 11h16M6 10v6m4-6v6m4-6v3m4-3v3m-4 4 2 2 4-4')}</>,
  dispute: <>{line('M10.8 3.8a1.7 1.7 0 0 1 2.4 0l7 7a1.7 1.7 0 0 1 0 2.4l-7 7a1.7 1.7 0 0 1-2.4 0l-7-7a1.7 1.7 0 0 1 0-2.4zM12 8v4.5')}{node(12,16,.55)}</>,
  promise: <>{box(4,5,16,15)}{line('M8 3v4m8-4v4M4 9h16m-11 6 2 2 4-4')}</>,
  forecast: <>{line('M4 4v16h16M8 17v-4m4 4v-6m4 6v-4m4 4V7M8 10l4-4 4 2 4-4')}{node(12,6,.85)}</>,
  report: <>{line('M4 4h16v16H4zm4 12v-3m4 3V8m4 8v-5')}{node(16,8,.55)}</>,
  tasks: <>{line('m3.5 7.5 1.8 1.8L8 6.6m-4.5 7.2 1.8 1.8L8 13m2.5-5h9m-9 6h9m-9 6h7')}{node(5.5,19.5,1)}</>,
  approval: <>{line('m12 3 7 3v5c0 4.5-2.9 7.5-7 10-4.1-2.5-7-5.5-7-10V6zm-3 9 2 2 4-4')}</>,
  history: <>{line('M5 8a8 8 0 1 1 .3 8.4M5 4v4h4m3-1v5l3 2')}{node(12,12,.65)}</>,
  send: <>{line('m3 10 18-7-6.8 18-3.5-7.8L3 10zm7.7 3.2L21 3')}</>,
  list: <>{line('m3 8 9-5 9 5-9 5zm0 4 9 5 9-5M3 16l9 5 9-5')}</>,
  wallet: <>{line('M18 8V6c0-1.3-1.1-2.2-2.5-2L5.8 6A2.2 2.2 0 0 0 4 8m0 0h15v12H5a1 1 0 0 1-1-1zm15 4h2v4h-5a2 2 0 0 1 0-4z')}{node(16,14,.35)}</>,
  alert: <>{line('M10.6 4.8a1.6 1.6 0 0 1 2.8 0l7 13A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.4-2.2zM12 9v4.5')}{node(12,16.5,.55)}</>,
  alertCircle: <>{node(12,12,8)}{line('M12 7.5v5')}{node(12,16,.55)}</>,
  flag: <>{line('M5 21V4m0 2c4-4 7 3 12-1v9c-5 4-8-3-12 1')}</>,
  database: <>{<ellipse cx="12" cy="6" rx="7.5" ry="3" />}{line('M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6m-15 4c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3m-15 4c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3')}</>,
  search: <>{node(10.5,10.5,5.5)}{line('m14.5 14.5 5 5')}</>,
  help: <>{node(12,12,8)}{line('M9.5 9a2.5 2.5 0 1 1 4 2 3 3 0 0 0-1.5 2.5')}{node(12,16.5,.55)}</>,
  mail: <>{box(3.5,5.5,17,13)}{line('m4.5 7 7.5 6 7.5-6')}{node(12,13,.6)}</>,
  inbox: <>{line('m4 12 2.5-7h11l2.5 7v6.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm0 0h5l1.6 3h2.8l1.6-3h5')}</>,
  attachment: <>{line('M7 3h7l4 4v14H7zm7 0v5h4m-8 4h5m-5 4h5')}{node(5,18,1.3)}</>,
  calendar: <>{box(4,5,16,15)}{line('M8 3v4m8-4v4M4 9h16M8 13h.1m4 0h.1m4 0h.1m-8 3.5h.1m4 0h.1')}</>,
  calendarRange: <>{box(4,5,16,15)}{line('M8 3v4m8-4v4M4 9h16m-11 6h6')}{node(8,15,1)}{node(16,15,1)}</>,
  clock: <>{node(12,12,8)}{line('M12 7v5l3 2')}{node(12,12,.5)}</>,
  filter: <>{line('M4 6h16M7 12h10m-7 6h4')}{node(9,6,1)}{node(15,12,1)}</>,
  arrowLeft: line('M20 12H4m6-6-6 6 6 6'),
  chevronLeft: line('m15 5-7 7 7 7'),
  chevronRight: line('m9 5 7 7-7 7'),
  check: line('m5 12 4 4L19 6'),
  close: line('m6 6 12 12M18 6 6 18'),
  plus: line('M12 5v14M5 12h14'),
  menu: line('M4 6h16M4 12h16M4 18h16'),
  download: line('M12 4v11m-4-4 4 4 4-4M4 16v4h16v-4'),
  upload: line('M12 15V4m-4 4 4-4 4 4M4 16v4h16v-4'),
  reset: line('M5 9a8 8 0 1 1-.3 5M5 4v5h5'),
  test: <>{line('M9 3h6m-5 0v7l-5 7.5A2 2 0 0 0 6.7 21h10.6a2 2 0 0 0 1.7-3.5L14 10V3M8 14h8')}{node(12,17,.65)}</>,
  activity: <>{line('M3 13h5l3-7 3 12 2-5h5')}{node(3,13,.75)}{node(21,13,.75)}</>,
  userPlus: <>{node(9,7,3)}{line('M3 20v-2.5a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5V20m4-10v6m-3-3h6')}</>,
} satisfies Record<string, ReactNode>

export type SignalName = keyof typeof marks

type Props = { size?: number; strokeWidth?: number; className?: string; label?: string }
export function SignalIcon({ name, size = 20, strokeWidth = 1.7, className, label }: Props & { name: keyof typeof marks }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" focusable="false"
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{marks[name]}</svg>
}
function icon(name: keyof typeof marks) {
  return function SignalGlyph(props: Props) { return <SignalIcon name={name} {...props} /> }
}
export const Bot = icon('agent')
export const LayoutDashboard = icon('overview')
export const Users = icon('customers')
export const UserRoundPlus = icon('userPlus')
export const Company = icon('company')
export const Invoice = icon('invoice')
export const Landmark = icon('bank')
export const Dispute = icon('dispute')
export const PaymentPromise = icon('promise')
export const ChartNoAxesCombined = icon('forecast')
export const BriefcaseBusiness = icon('report')
export const ListTodo = icon('tasks')
export const ListChecks = icon('approval')
export const ClipboardList = icon('list')
export const AutomationHistory = icon('history')
export const Send = icon('send')
export const Wallet = icon('wallet')
export const CircleAlert = icon('alertCircle')
export const Warning = icon('alert')
export const Flag = icon('flag')
export const Database = icon('database')
export const Search = icon('search')
export const CircleHelp = icon('help')
export const Mail = icon('mail')
export const Inbox = icon('inbox')
export const FileText = icon('attachment')
export const CalendarDays = icon('calendar')
export const CalendarRange = icon('calendarRange')
export const CalendarClock = icon('promise')
export const Clock = icon('clock')
export const Filter = icon('filter')
export const ArrowLeft = icon('arrowLeft')
export const ChevronLeft = icon('chevronLeft')
export const ChevronRight = icon('chevronRight')
export const Check = icon('check')
export const X = icon('close')
export const Plus = icon('plus')
export const Menu = icon('menu')
export const Download = icon('download')
export const FileUp = icon('upload')
export const RotateCcw = icon('reset')
export const FlaskConical = icon('test')
export const Activity = icon('activity')

export const ApprovalGate = icon('gate')
export const Sandbox = icon('sandbox')
