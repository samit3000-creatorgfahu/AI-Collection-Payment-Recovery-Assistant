import { ViewControls } from './viewHistory'
import { ChevronRight } from './SignalIcon'
const ActionDesk=lazy(()=>import('./ActionDesk').then(m=>({default:m.ActionDesk})))
import { TeamPanel } from './TeamPanel'
import { lazy, Suspense } from 'react'
import {Invoice as InvoiceIcon, Mail as MailIcon} from './SignalIcon'
import './lab.css'
const Planning=lazy(()=>import('./PlanningDesk').then(m=>({default:m.Planning})))
const Explorer=lazy(()=>import('./Explorer').then(m=>({default:m.Explorer})))
import { EmployeeEmailForm } from './EmployeeEmailForm'
import { ApprovalCenter } from './ApprovalCenter'
import { approvals, executeApproval } from './approval'
import { IconGallery } from './IconGallery'
const SimulationPage=lazy(()=>import('./SimulationPage').then(m=>({default:m.SimulationPage})))
import { createSimulation, simulate, type Profile } from './simulation'
import { shift } from './engine'
import { ApprovalGate, Sandbox, Bot, ChartNoAxesCombined, CalendarDays, CalendarRange, BriefcaseBusiness, Users, Check, CircleAlert, CircleHelp, Database, FlaskConical, LayoutDashboard, ListTodo, Menu, RotateCcw, X } from './SignalIcon'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CollectionOperations, PolicyForm } from './CollectionOperations'
import { ManagementMetrics } from './ManagementMetrics'
import { applyControl, resolvePermission, runAgentCycle } from './agent'
import { containsModelInstruction, localCollectionModel } from './agentModel'
import { canAct, collectionPolicy, requireRole, roleLabels, validatePolicy, type Role } from './collectionPolicy'
import Dashboard, { ManagerDashboard, type Filter } from './Dashboard'
import CashForecast from './CashForecast'
import InsightsPage from './InsightsPage'
import ChecksPage from './ChecksPage'
import { addExtendedChecks, sampleWorkspace } from './checks'
import { IntakeForm } from './IntakeForm'
import { enterInvoice } from './intake'
import { DataPage } from './DataPage'
import { seed } from './data'
import { analyze, invoiceView, validDate } from './engine'
import { addBankEntry, confirmBank, receiveMail, resolveTask, sendEmployeeEmail, setSupportStatus, simulateBounce, updateAllocation } from './automation'
import { BankCheck, BankDesk, BankForm, CollectionDetail, MailForm, casesOf } from './Collection'
import { ContractForm, CustomerForm, Glossary, InvoiceForm, Modal } from './Forms'
import { loadState, saveState } from './storage'
import type { Contract, Customer, Invoice, State } from './types'
import { Brand, formatDate, glossary, Money } from './ui'
import { CustomerCase, CustomerDirectory, Work } from './Work'
import './style.css'
import './signal.css'

type Page = 'actions' | 'explorer' | 'planning' | 'dashboard' | 'manager' | 'operations' | 'work' | 'data' | 'forecast' | 'insights' | 'checks' | 'customer' | 'collection' | 'simulation' | 'approvals' | 'icons' | 'customers'
type ModalState = { type: 'glossary' } | { type: 'intake' } | { type: 'customer'; item?: Customer } |
  { type: 'contract'; item?: Contract; customerId: string } | { type: 'invoice'; item?: Invoice; customerId: string } |
  { type: 'incoming'; caseId: string } | { type: 'employee-email'; caseId: string } | { type: 'new-bank'; invoiceId?: string } | { type: 'check-bank'; id: string } |
  { type: 'reset'; scenario: string; focus?: string }

const primaryNav = [
  { id: 'dashboard', label: 'מרכז עבודה', icon: LayoutDashboard },
  { id: 'customers', label: 'לקוחות', icon: Users },
  { id: 'manager', label: 'ניהול', icon: BriefcaseBusiness },
] as const
const workNav = [
  { id: 'dashboard', label: 'סקירת גבייה', icon: LayoutDashboard },
  { id: 'work', label: 'אירועי גבייה', icon: ListTodo },
  { id: 'approvals', label: 'מרכז אישורים', icon: ApprovalGate },
  { id: 'actions', label: 'פניות והמלצות', icon: MailIcon },
  { id: 'explorer', label: 'חקירת חשבוניות', icon: InvoiceIcon },
  { id: 'operations', label: 'מרכז תפעול', icon: Bot },
] as const
const managerNav = [
  { id: 'manager', label: 'סקירת מנהלים', icon: BriefcaseBusiness },
  { id: 'forecast', label: 'תכנון תזרים', icon: CalendarRange },
  { id: 'planning', label: 'תכנון פיננסי', icon: ChartNoAxesCombined },
  { id: 'insights', label: 'ניתוח ותובנות', icon: ChartNoAxesCombined },
] as const
const toolsNav = [
  { id: 'data', label: 'נתונים ותרחישים', icon: Database },
  { id: 'simulation', label: 'סביבת סימולציה', icon: Sandbox },
] as const
const navigation = [...primaryNav, ...workNav, ...managerNav, ...toolsNav]

function App() {
  const [state, setState] = useState(() => seed())
  const [role, setRole] = useState<Role>('admin')
  const [useLocalModel, setLocalModel] = useState(false)
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [page, setPage] = useState<Page>(()=>new URLSearchParams(location.search).get('night')==='1'?'simulation':'dashboard')
  const [filter, setFilter] = useState<Filter>('all')
  const [customerId, setCustomer] = useState('')
  const [caseId, setCaseId] = useState('')
  const [controls, setControls] = useState(new Map<string, unknown>())
  const trail = useRef<{page: Page; filter: Filter; customerId: string; caseId: string; y: number; controls: Map<string, unknown>}[]>([])
  const resetTrail = () => { trail.current = []; setControls(new Map()) }
  const [modal, setModal] = useState<ModalState>()
  const [toast, setToast] = useState<{ text: string; error: boolean }>()
  const [pending, setPending] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const mobileMenuButton = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const [toolsOpen, setToolsOpen] = useState(false)
  useEffect(() => {
    if (!mobileNav) return
    const sidebar = sidebarRef.current
    if (!sidebar) return
    const targets = () => Array.from(sidebar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).filter(button => !button.closest('[hidden]'))
    const active = sidebar.querySelector<HTMLButtonElement>('button[aria-current]') ?? targets()[0]
    active?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileNav(false)
        mobileMenuButton.current?.focus()
      }
      if (event.key === 'Tab' && targets().length) {
        const buttons = targets()
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        if (event.shiftKey && index <= 0) { event.preventDefault(); buttons.at(-1)?.focus() }
        if (!event.shiftKey && index === buttons.length - 1) { event.preventDefault(); buttons[0].focus() }
      }
    }
    sidebar.addEventListener('keydown', keyboard)
    return () => sidebar.removeEventListener('keydown', keyboard)
  }, [mobileNav])
  const current = useRef(state)
  const workingSnapshot = useRef<State | null>(null)
  const [checking, setChecking] = useState(false)
  const lock = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const analysis = useMemo(() => analyze(state), [state])
  useEffect(() => {
    const refresh = async (initial = false) => {
      try {
        const read = async () => {
          const stored = await loadState()
          if (!initial && workingSnapshot.current) return
          const next = initial ? runAgentCycle(stored ?? current.current) : stored
          if (next) {
            if (initial) await saveState(next)
            current.current = next
            setState(next)
          }
        }
        if (initial && navigator.locks) await navigator.locks.request('voyager-state-write', read)
        else await read()
      } catch {
        setStorageError('אחסון מקומי אינו זמין בדפדפן הזה. שינויים יישמרו עד סגירת העמוד.')
      } finally {
        if (initial) setReady(true)
      }
    }
    void refresh(true)
    if (typeof BroadcastChannel !== 'undefined') {
      const bus = new BroadcastChannel('voyager-automation-updates')
      channel.current = bus
      bus.onmessage = () => { void refresh() }
      return () => { bus.close(); channel.current = null }
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 4800)
    return () => clearTimeout(timer)
  }, [toast])

  async function commit(update: (prior: State) => State, success?: string) {
    if (!ready || lock.current) throw new Error('המערכת עדיין שומרת. נסו שוב בעוד רגע.')
    lock.current = true
    setPending(true)
    try {
      const change = async () => {
        const localOnly = !!storageError || workingSnapshot.current !== null
        const activeSimulation = current.current.simulation
        const prior = !storageError && activeSimulation ? await loadState(true) :
          localOnly ? current.current : await loadState() ?? current.current
        if (!prior || (activeSimulation && prior.simulation?.runId !== activeSimulation.runId)) {
          throw new Error('ההרצה הוחלפה בחלון אחר. יש לפתוח את הסימולציה השמורה.')
        }
        const updated = update(prior)
        const next = updated.simulation ? simulate(updated) : runAgentCycle(updated)
        if (!localOnly || (next.simulation && !storageError)) await saveState(next, !!next.simulation)
        current.current = next
        setState(next)
        if (!localOnly) channel.current?.postMessage('updated')
      }
      if (navigator.locks) await navigator.locks.request('voyager-state-write', change)
      else await change()
      if (success) setToast({ text: success, error: false })
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  useEffect(() => {
    if (!ready || !state.simulation?.running || pending) return
    const timer = window.setTimeout(() => {
      void commit(prior => prior.simulation?.running ? simulate(prior, shift(prior.today, 1)) : prior)
        .catch(error => { setToast({ text: error.message, error: true }) })
    }, state.simulation.team?.speed??2500)
    return () => clearTimeout(timer)
  }, [state, pending, ready])

  const go = (next: Page, target = '', nextFilter = filter, reset = false) => {
    setMobileNav(false)
    if (reset) resetTrail()
    else if (page !== next || (next === 'collection' && caseId !== target) ||
        (next === 'customer' && customerId !== target) || (next === 'work' && filter !== nextFilter)) {
      trail.current.push({page, filter, customerId, caseId, y: window.scrollY, controls})
      if (trail.current.length > 100) trail.current.shift()
      setControls(new Map())
    }
    setPage(next)
    setFilter(nextFilter)
    window.scrollTo(0, 0)
  }
  const back = () => {
    const last = trail.current.pop()
    if (!last) return
    setPage(last.page)
    setCustomer(last.customerId)
    setCaseId(last.caseId)
    setFilter(last.filter)
    setControls(last.controls)
    setMobileNav(false)
    requestAnimationFrame(() => {
      document.getElementById('main-content')?.focus({ preventScroll: true })
      window.scrollTo(0, last.y)
    })
  }
  const openWork = (value: Filter) => go('work', '', value)
  const openCustomer = (id: string, reset = false) => { setCustomer(id); setCaseId(''); go('customer', id, filter, reset) }
  const openInvoice = (item: Invoice | undefined, id: string) => setModal({ type: 'invoice', item, customerId: id })
  const openCase = (id: string, reset = false) => {
    const item = current.current.workflow?.cases[id]
    if (!item) return
    setCustomer(item.customerId)
    setCaseId(id)
    go('collection', id, filter, reset)
  }
  const openBank = (id: string) => setModal({ type: 'check-bank', id })
  const close = () => setModal(undefined)
  const uiError = (error: unknown) => setToast({ text: (error as Error).message, error: true })
  const financeUpdate = (update: (prior: State) => State, success?: string) => commit(prior => {
    requireRole(role, 'finance')
    return update(prior)
  }, success)
  const editProps = { state, commit: financeUpdate, close, pending }
  const createBank = (id?: string) => {
    if (!canAct(role, 'finance')) { uiError(new Error('רק צוות כספים מורשה לקלוט תנועת בנק.')); return }
    setModal({ type: 'new-bank', invoiceId: id })
  }
  const bankDesk = () => <BankDesk state={state} add={() => createBank()} open={openBank} />
  const openIntake = () => setModal({ type: 'intake' })
  const openChecks = () => {
    if (lock.current) return
    if (!workingSnapshot.current) {
      try {
        const examples = sampleWorkspace()
        workingSnapshot.current = current.current
        current.current = examples
        setState(examples)
        setChecking(true)
        setLocalModel(false)
      } catch (error) {
        uiError(error)
        return
      }
    }
    if (current.current.simulation) { go('simulation'); return }
    go('checks', '', 'all', !checking)
  }
  const exitChecks = () => {
    if (lock.current || !workingSnapshot.current) return
    const snapshot = workingSnapshot.current
    workingSnapshot.current = null
    current.current = snapshot
    setState(snapshot)
    setChecking(false)
    setLocalModel(false)
    close()
    go('dashboard', '', 'all', true)
    if (!storageError) void loadState().then(stored => {
      if (stored && !lock.current && !workingSnapshot.current && current.current === snapshot) {
        current.current = stored
        setState(stored)
      }
    }).catch(uiError)
  }
  const enterSimulation = async (factory: () => State | undefined | Promise<State | undefined>) => {
    if (!ready || lock.current) throw new Error('המערכת עדיין שומרת. נסו שוב בעוד רגע.')
    lock.current = true
    setPending(true)
    try {
      const change = async () => {
        const supplied = await factory()
        if (!supplied?.simulation) throw new Error('אין סימולציה שמורה. אפשר לטעון תיק חדש.')
        const next = simulate({ ...supplied, simulation: { ...supplied.simulation, running: false, runId: supplied.simulation.runId ?? crypto.randomUUID() } })
        if (!storageError) await saveState(next, true)
        if (!workingSnapshot.current) workingSnapshot.current = current.current
        current.current = next
        setState(next)
        setChecking(true)
        setLocalModel(false)
        close()
        go('simulation', '', 'all', true)
      }
      if (navigator.locks) await navigator.locks.request('voyager-state-write', change)
      else await change()
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  const jumpToImport = () => {
    close()
    go('data')
    requestAnimationFrame(() => document.getElementById('invoice-import')?.scrollIntoView({ block: 'start' }))
  }


  const desk={state,open:openCase,customer:openCustomer,save:commit}
  const activeCase = state.workflow?.cases[caseId]
  const mailCase = modal?.type === 'incoming' ? state.workflow?.cases[modal.caseId] : undefined
  const bankEntry = modal?.type === 'check-bank' ? state.workflow?.bank.find(bank => bank.id === modal.id) : undefined
  const workArea = workNav.some(item => item.id === page)
  const managementArea = managerNav.some(item => item.id === page)
  const customerArea = ['customers', 'customer', 'collection'].includes(page)
  const navPage = workArea ? 'dashboard' : managementArea ? 'manager' : customerArea ? 'customers' : page
  const currentTabs = workArea ? workNav : managementArea ? managerNav : []
  return <div className="shell" data-page={page}>
    <a className="skip-link" href="#main-content">דלגו לתוכן</a>
    {mobileNav && <button className="nav-shade" aria-label="סגירת ניווט" tabIndex={-1} onClick={() => { setMobileNav(false); mobileMenuButton.current?.focus() }} />}
    <aside ref={sidebarRef} className={'sidebar' + (mobileNav ? ' mobile-open' : '')}>
      <Brand />
      <nav id="main-nav" className="side-nav" aria-label="ניווט ראשי">{primaryNav.map(item =>
        <button key={item.id} aria-current={navPage === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
          <item.icon size={19} strokeWidth={1.85} /><span>{item.label}</span></button>)}
      </nav>
      <div className="side-tools">
        <button type="button" className="side-tools-toggle" aria-expanded={toolsOpen} aria-controls="secondary-tools" onClick={() => setToolsOpen(!toolsOpen)}>
          <Database size={17} /> הגדרות וכלי בדיקה
        </button>
        <nav className="side-nav" id="secondary-tools" aria-label="כלי עבודה משניים" hidden={!toolsOpen}>
          {toolsNav.map(item => <button key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
            <item.icon size={17} />{item.label}</button>)}
        </nav>
      </div>
      <div className="side-bottom"><div className="profile">
        <div className="profile-icon"><BriefcaseBusiness size={18} /></div><div><strong>מחלקת פיננסים</strong><small>אב־טיפוס</small></div>
      </div></div>
    </aside>
    <div className="app-body">
      <header className="topbar"><div className="top-location"><button ref={mobileMenuButton} className="icon-button burger" onClick={() => setMobileNav(true)} aria-label="פתיחת ניווט" aria-expanded={mobileNav} aria-controls="main-nav"><Menu size={22} /></button>
        <button type="button" className="history-back" onClick={back} disabled={!trail.current.length || pending}
          aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם"><ChevronRight size={18}/><span>חזרה</span></button>
        <span>סביבת עבודה</span><i>/</i><strong>{page === 'customer' ? 'תיק לקוח' : page === 'collection' ? 'אירוע גבייה' : page === 'checks' ? 'סביבת בדיקה' : page === 'icons' ? 'ספריית אייקונים' : navigation.find(item => item.id === page)?.label}</strong></div>
        <div className={'top-actions' + (checking ? ' checking' : '')}>
          {checking ? <><button className="link top-checks" aria-label={state.simulation ? 'סימולציה מבודדת' : 'סביבת בדיקה'} onClick={openChecks}><FlaskConical size={15} /><span>{state.simulation ? 'סימולציה מבודדת' : 'סביבת בדיקה'}</span></button>
            <button className="button secondary" onClick={exitChecks}>חזרה לנתוני העבודה</button></> : null}
          <button className="icon-button" title="מילון מונחים" onClick={() => setModal({ type: 'glossary' })} aria-label="מילון מונחים ועזרה"><CircleHelp size={20} /></button></div></header>
      <ViewControls.Provider value={controls}>
      <main id="main-content" className="content" tabIndex={-1}>
        {storageError && <p className="error" role="alert">{storageError}</p>}
        {!ready && <div className="loading" role="status">טוען את סביבת העבודה</div>}
        {ready && !!currentTabs.length && <nav className="tabs workspace-tabs" aria-label={workArea ? 'תצוגות מרכז העבודה' : 'תצוגות ניהול'}>
          {currentTabs.map(item => <button key={item.id} className="tab-with-icon" aria-pressed={page === item.id}
            onClick={() => item.id === 'work' ? openWork('all') : go(item.id)}><item.icon size={16} />{item.label}</button>)}
        </nav>}
        {ready && <Suspense fallback={<p role="status">טוען נתונים</p>}>
          {page==='actions'&&<ActionDesk {...desk} role={role} compose={caseId=>setModal({type:'employee-email',caseId})}/>}
          {page==='explorer'&&<Explorer {...desk} role={role}/>}
          {page==='planning'&&<Planning {...desk}/>}
        </Suspense>}
        {ready && page === 'dashboard' && <Dashboard state={state} analysis={analysis} onOpen={openWork} onCase={openCase} onCustomer={openCustomer} onApprovals={() => go('approvals')}
          controls={<span className="date-chip"><CalendarDays size={16} />{formatDate(state.today)}</span>} />}
        {ready && page === 'manager' && <ManagerDashboard state={state} analysis={analysis} onOpen={openWork}
          forecast={() => go('forecast')} insights={() => go('insights')}>
          <ManagementMetrics state={state} openCase={openCase} openCustomer={openCustomer}
          openOperations={() => go('operations')} openInvoice={id => {
            const invoice = state.invoices.find(item => item.id === id)
            const contract = state.contracts.find(item => item.id === invoice?.contractId)
            if (invoice && contract) openInvoice(invoice, contract.customerId)
          }} />
        </ManagerDashboard>}
        {ready && page === 'operations' && <CollectionOperations state={state} role={role} setRole={setRole} open={openCase}
          checking={checking} model={useLocalModel} setModel={setLocalModel} bank={bankDesk()}
          control={command => commit(prior => applyControl(prior, role, command))}
          evaluate={() => commit(prior => { requireRole(role, 'outreach'); return prior }, 'התיקים נבדקו מחדש')}
          toggle={() => commit(prior => { requireRole(role, 'policy'); return { ...prior, auto: !prior.auto } })} />}
        {ready && page === 'simulation' && <Suspense fallback={<p role='status'>טוען סביבת עבודה</p>}><SimulationPage state={state} pending={pending} open={openCase}
          openIcons={() => go('icons')} openApprovals={() => go('approvals')}
          resume={() => enterSimulation(() => loadState(true))}
          load={(profile: Profile, scenario, fixture) => enterSimulation(() => createSimulation(profile, scenario, fixture))}
          pause={() => commit(prior => prior.simulation ? { ...prior, simulation: { ...prior.simulation, running: !prior.simulation.running } } : prior)}
          advance={days => commit(prior => simulate(prior, shift(prior.today, days)))} /></Suspense>}
        {ready&&page==='simulation'&&state.simulation?.team&&<TeamPanel {...desk} pending={pending} setRole={setRole}/>}
        {ready && page === 'icons' && <IconGallery back={() => go('simulation')} />}
        {ready && page === 'approvals' && <ApprovalCenter state={state} role={role} setRole={setRole} pending={pending} openCase={openCase}
          decide={(request, command) => commit(prior => executeApproval(prior, request, role, command), 'ההחלטה נשמרה')} />}
        {ready && page === 'work' && <Work state={state} analysis={analysis} filter={filter} setFilter={setFilter} onCustomer={openCustomer} onCase={openCase} onInvoice={openInvoice} />}
        {ready && page === 'customers' && <CustomerDirectory analysis={analysis} open={openCustomer} />}
        {ready && (page === 'customer' || page === 'collection') && <CustomerCase checking={checking} id={customerId} state={state}
          analysis={analysis} back={() => go('customers')} onCase={openCase} onEditCustomer={item => setModal({ type: 'customer', item })}
          onEditInvoice={openInvoice} onEditContract={(item, id) => setModal({ type: 'contract', item, customerId: id })}
          active={page === 'collection' ? activeCase?.id : undefined}
          casePanel={page === 'collection' && activeCase && <CollectionDetail key={activeCase.id}
          role={role} item={activeCase} state={state}
          openCustomer={() => openCustomer(activeCase.customerId)}
          compose={() => setModal({ type: 'employee-email', caseId: activeCase.id })}
          reply={() => setModal({ type: 'incoming', caseId: activeCase.id })}
          addBank={() => createBank(activeCase.invoiceId)}
          selectBank={openBank}
          resolve={(taskId, result, accepted) => commit(prior => {
            const item = prior.workflow?.cases[activeCase.id]
            if (!item?.task || item.task.id !== taskId) throw new Error('המשימה כבר השתנתה.')
            const invoice = prior.invoices.find(row => row.id === item.invoiceId)
            requireRole(role, resolvePermission(item.task, invoice ? invoiceView(invoice, prior).balance : 0,
              collectionPolicy(prior).materialApprovalAmount), item.task)
            const shown = approvals(state).find(request => request.id === taskId && request.kind !== 'bank')
            if (shown) return executeApproval(prior, shown, role, { action: accepted ? 'approve' : 'reject', note: result.slice(0, 500), proposal: shown.kind === 'plan' ? result : shown.proposal })
            return resolveTask(prior, activeCase.id, taskId, result, accepted, roleLabels[role])
          }, 'התוצאה נקלטה והתיק המשיך אוטומטית')}
          simulate={kind => commit(prior => {
            if (kind === 'support') requireRole(role, 'task', prior.workflow?.cases[activeCase.id]?.task)
            else requireRole(role, 'outreach')
            return kind === 'bounce' ? simulateBounce(prior, activeCase.id) : setSupportStatus(prior, activeCase.id, true)
          }, 'האירוע נקלט')} />} />}
        {ready && page === 'data' && <>
          <PolicyForm key={JSON.stringify(collectionPolicy(state))} state={state} role={role}
            save={value => commit(prior => { requireRole(role, 'policy'); return { ...prior, collectionPolicy: validatePolicy(value) } }, 'המדיניות נשמרה')} />
          <DataPage key={state.scenario} checking={checking} state={state} loadScenario={(scenario, focus) => state.simulation ? go('simulation') : setModal({ type: 'reset', scenario, focus })}
          reset={() => state.simulation ? go('simulation') : setModal({ type: 'reset', scenario: 'overview' })}
          onDate={date => commit(prior => {
            if (prior.simulation) return simulate(prior, date)
            if (!validDate(date) || date < prior.today) throw new Error('יש לבחור תאריך תקין שאינו מוקדם מהתאריך הנוכחי.')
            return { ...prior, today: date }
          }, 'מנוע הגבייה עיבד את הפעולות המתוזמנות')}
          toggleAuto={() => commit(prior => { requireRole(role, 'policy'); return { ...prior, auto: !prior.auto } }, 'מדיניות האוטומציה עודכנה')}
          bank={bankDesk()}
          addCustomer={() => setModal({ type: 'customer' })} onIntake={openIntake} onChecks={openChecks}
          importInvoices={items => financeUpdate(prior => {
            const existing = new Set(prior.invoices.map(item => item.id.toLowerCase()))
            if (items.some(item => existing.has(item.id.toLowerCase()) || !prior.contracts.some(contract => contract.id === item.contractId))) {
              throw new Error('הנתונים השתנו מאז התצוגה המקדימה. בחרו את הקובץ מחדש.')
            }
            return { ...prior, invoices: [...prior.invoices, ...items] }
          }, `${items.length} חשבוניות נקלטו`)} /></>}
        {ready && page === 'forecast' && <CashForecast state={state} overdue={analysis.overdue} openLate={() => openWork('late')} openCase={openCase} openCustomer={openCustomer} openInvoice={openInvoice} />}
        {ready && page === 'insights' && <InsightsPage state={state} openCustomer={openCustomer} openCase={openCase} openInvoice={openInvoice} />}
        {ready && checking && page === 'checks' && <ChecksPage state={state} open={openCase} forecast={() => go('forecast')} intake={openIntake}
          addExtended={() => { void commit(addExtendedChecks, 'תרחישים מתקדמים נטענו בסביבת הבדיקה').catch(uiError) }} />}
        <footer className="main-footer"><span><bdi>Vicarius</bdi> · אב־טיפוס לתפעול גבייה</span></footer>
      </main>
      </ViewControls.Provider>
    </div>
    {toast && <div className={'toast' + (toast.error ? ' toast-error' : '')} role={toast.error ? 'alert' : 'status'}>{toast.error ? <CircleAlert size={19} /> : <Check size={19} />}{toast.text}
      <button className="icon-button" onClick={() => setToast(undefined)} aria-label="סגירת הודעה"><X size={16} /></button></div>}
    {modal?.type === 'glossary' && <Modal title="מילון מונחי גבייה" close={close}><Glossary entries={glossary} /></Modal>}
    {modal?.type === 'intake' && <Modal title="הזנת נתונים" close={close} wide>
      <IntakeForm state={state} close={close} pending={pending} checking={checking}
        customer={() => setModal({ type: 'customer' })} bank={() => createBank()} csv={jumpToImport}
        submit={async input => {
          await financeUpdate(prior => enterInvoice(prior, input), 'החשבונית נשמרה')
          close()
          if (page === 'forecast') return
          const customer = 'existing' in input.customer ? input.customer.existing : input.customer.id
          const invoice = input.invoice.id.trim()
          if (current.current.workflow?.cases[invoice]) openCase(invoice)
          else openCustomer(customer)
        }} /></Modal>}
    {modal?.type === 'customer' && <Modal title={modal.item ? 'עריכת פרטי לקוח' : 'לקוח חדש'} close={close} wide><CustomerForm {...editProps}
      item={modal.item} /></Modal>}
    {modal?.type === 'contract' && <Modal title={modal.item ? 'עריכת חוזה' : 'חוזה חדש'} close={close} wide><ContractForm {...editProps}
      customerId={modal.customerId} item={modal.item} /></Modal>}
    {modal?.type === 'invoice' && <Modal title={modal.item ? 'חשבונית ' + modal.item.id : 'חשבונית חדשה'} close={close} wide>
      {checking || !modal.item ? <InvoiceForm {...editProps} customerId={modal.customerId} item={modal.item} /> :
        <div className="case-summary">
          <div><small>סכום חשבונית</small><Money value={modal.item.amount} /></div>
          <div><small>יתרה פתוחה</small><Money value={invoiceView(modal.item, state).balance} /></div>
          <div><small>מועד תשלום</small><strong>{formatDate(invoiceView(modal.item, state).due)}</strong></div>
          <div><small>שם בחשבונית</small><bdi>{modal.item.billingName}</bdi></div>
        </div>}
    </Modal>}
    {modal?.type === 'employee-email' && <Modal title="ניסוח מייל ללקוח" close={close} wide>
      <EmployeeEmailForm key={modal.caseId} state={state} caseId={modal.caseId} pending={pending}
        send={async (guidance, draft) => {
          await commit(prior => sendEmployeeEmail(prior, modal.caseId, guidance, draft, role), 'המייל נשלח ונשמר בהתכתבות')
          close()
        }} />
    </Modal>}
    {mailCase && <Modal key={'mail:' + mailCase.id} title="הזנת תשובת לקוח" close={close}>
      <MailForm state={state} item={mailCase} pending={pending} submit={async input => {
        const modelWorkspace = workingSnapshot.current
        const card = analysis.cards.find(row => row.customer.id === mailCase.customerId)
        const invoice = analysis.invoices.find(row => row.invoice.id === mailCase.invoiceId)
        const address = (input.address || card?.customer.contact || '').trim().toLowerCase()
        const approvedAddress = [card?.customer.contact, card?.customer.alternateContact].some(value => value?.trim().toLowerCase() === address)
        const model = checking && useLocalModel && card && invoice && approvedAddress && address.endsWith('.example') && input.body.length <= 4000 && !containsModelInstruction(input.body) ?
          await localCollectionModel.analyze({ text: input.body, balance: invoice.balance, due: invoice.due, overdue: invoice.overdue,
            priority: card.customer.tier, hasDispute: mailCase.issues.some(issue => !issue.resolved),
            hasReportedPayment: !!mailCase.paymentReported, historicalLate: card.reasons.length,
            history: { outgoing: mailCase.mails.filter(mail => mail.direction === 'out').length,
              unanswered: !mailCase.mails.some(mail => mail.direction === 'in'),
              brokenPromises: mailCase.steps.filter(step => step.id.startsWith('promise-broken:')).length,
              openInvoices: card.open.length } }) : undefined
        if (modelWorkspace !== workingSnapshot.current) throw new Error('סביבת העבודה השתנתה. יש לפתוח שוב את התיק.')
        await commit(prior => receiveMail(prior, mailCase.id, input, model), 'המייל נקלט והמערכת המשיכה לטפל')
        close()
      }} /></Modal>}
    {modal?.type === 'new-bank' && <Modal title="הוספת תנועת בנק" close={close}>
      <BankForm state={state} invoiceId={modal.invoiceId} pending={pending} submit={async input => {
        await financeUpdate(prior => addBankEntry(prior, input), 'התנועה נקלטה ומחכה לבדיקה נפרדת')
        close()
      }} /></Modal>}
    {bankEntry && <Modal key={'bank:' + bankEntry.id} title={'תנועת בנק · ' + bankEntry.reference} close={close} wide>
      <BankCheck state={state} bank={bankEntry} pending={pending || !canAct(role, 'finance')}
        allocate={parts => financeUpdate(prior => updateAllocation(prior, bankEntry.id, parts), 'השיוך נבדק מחדש')}
        decide={async (accepted, reason) => {
          const shown = approvals(state).find(request => request.id === bankEntry.id && request.kind === 'bank')
          await financeUpdate(prior => shown ? executeApproval(prior, shown, role, {
            action: accepted ? 'approve' : 'reject', note: reason || (accepted ? 'אומת בתנועות הבנק.' : 'התנועה לא אומתה.'), proposal: '',
          }) : confirmBank(prior, bankEntry.id, accepted, reason, roleLabels[role]),
            accepted ? 'הבנק אומת. המשך הטיפול בוצע אוטומטית' : 'ההתאמה נדחתה. תוצאת הפנייה ללקוח מופיעה בהתכתבות.')
          close()
        }} /></Modal>}
    {modal?.type === 'reset' && <Modal title={modal.scenario === 'overview' ? 'איפוס נתוני התרחיש' : 'טעינת תרחיש'} close={close}>
      <div className="modal-body"><p>טעינת התרחיש תחליף את הנתונים המקומיים, כולל עריכות, קבצים שנקלטו ויומן פעולות.</p></div>
      <div className="modal-footer"><button className="button primary" disabled={pending} onClick={() => {
        void commit(() => seed(modal.scenario), 'התרחיש נטען').then(() => {
          close()
          if (!modal.focus) { go('dashboard', '', 'all', true); return }
          const focus = casesOf(current.current).find(item => item.customerId === modal.focus && item.invoiceId)
          if (focus) openCase(focus.id, true)
          else openCustomer(modal.focus, true)
        }).catch(uiError)
      }}><RotateCcw size={16} />אישור וטעינה</button><button className="button secondary" onClick={close}>ביטול</button></div></Modal>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
