import { ChartNoAxesCombined, CalendarDays, CalendarRange, BriefcaseBusiness, Check, CircleAlert, CircleHelp, Database, FlaskConical, LayoutDashboard, ListTodo, Menu, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Dashboard, { ManagerDashboard, type Filter } from './Dashboard'
import CashForecast from './CashForecast'
import InsightsPage from './InsightsPage'
import ChecksPage from './ChecksPage'
import { sampleWorkspace } from './checks'
import { IntakeForm } from './IntakeForm'
import { enterInvoice } from './intake'
import { DataPage } from './DataPage'
import { seed } from './data'
import { analyze, invoiceView, validDate } from './engine'
import { addBankEntry, confirmBank, receiveMail, resolveTask, runAutomation, setSupportStatus, simulateBounce, updateAllocation } from './automation'
import { BankCheck, BankDesk, BankForm, CollectionDetail, MailForm, casesOf } from './Collection'
import { ContractForm, CustomerForm, Glossary, InvoiceForm, Modal } from './Forms'
import { loadState, saveState } from './storage'
import type { Contract, Customer, Invoice, State } from './types'
import { Brand, formatDate, glossary, Money } from './ui'
import { CustomerCase, Work } from './Work'
import './style.css'

type Page = 'dashboard' | 'manager' | 'work' | 'data' | 'forecast' | 'insights' | 'checks' | 'customer' | 'collection'
type ModalState = { type: 'glossary' } | { type: 'intake' } | { type: 'customer'; item?: Customer } |
  { type: 'contract'; item?: Contract; customerId: string } | { type: 'invoice'; item?: Invoice; customerId: string } |
  { type: 'incoming'; caseId: string } | { type: 'new-bank'; invoiceId?: string } | { type: 'check-bank'; id: string } |
  { type: 'reset'; scenario: string; focus?: string }

const navigation = [
  { id: 'dashboard', label: 'סקירת גבייה', icon: LayoutDashboard },
  { id: 'manager', label: 'סקירת מנהלים', icon: BriefcaseBusiness },
  { id: 'work', label: 'אירועי גבייה', icon: ListTodo },
  { id: 'forecast', label: 'תכנון תזרים', icon: CalendarRange },
  { id: 'insights', label: 'ניתוח ותובנות', icon: ChartNoAxesCombined },
  { id: 'data', label: 'נתונים ותרחישים', icon: Database },
] as const

function App() {
  const [state, setState] = useState(() => seed())
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [page, setPage] = useState<Page>('dashboard')
  const [filter, setFilter] = useState<Filter>('all')
  const [customerId, setCustomer] = useState('')
  const [caseId, setCaseId] = useState('')
  const [modal, setModal] = useState<ModalState>()
  const [toast, setToast] = useState<{ text: string; error: boolean }>()
  const [pending, setPending] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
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
          const next = initial ? runAutomation(stored ?? current.current) : stored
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
        const prior = localOnly ? current.current : await loadState() ?? current.current
        const next = runAutomation(update(prior))
        if (!localOnly) await saveState(next)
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
  const go = (next: Page) => { setPage(next); setMobileNav(false); window.scrollTo(0, 0) }
  const openWork = (value: Filter) => { setFilter(value); go('work') }
  const openCustomer = (id: string) => { setCustomer(id); go('customer') }
  const openInvoice = (item: Invoice | undefined, id: string) => setModal({ type: 'invoice', item, customerId: id })
  const openCase = (id: string) => { setCaseId(id); go('collection') }
  const openBank = (id: string) => setModal({ type: 'check-bank', id })
  const close = () => setModal(undefined)
  const uiError = (error: unknown) => setToast({ text: (error as Error).message, error: true })
  const editProps = { state, commit, close, pending }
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
      } catch (error) {
        uiError(error)
        return
      }
    }
    go('checks')
  }
  const exitChecks = () => {
    if (lock.current || !workingSnapshot.current) return
    const snapshot = workingSnapshot.current
    workingSnapshot.current = null
    current.current = snapshot
    setState(snapshot)
    setChecking(false)
    close()
    go('dashboard')
    if (!storageError) void loadState().then(stored => {
      if (stored && !lock.current && !workingSnapshot.current && current.current === snapshot) {
        current.current = stored
        setState(stored)
      }
    }).catch(uiError)
  }
  const jumpToImport = () => {
    close()
    go('data')
    requestAnimationFrame(() => document.getElementById('invoice-import')?.scrollIntoView({ block: 'start' }))
  }


  const activeCase = state.workflow?.cases[caseId]
  const mailCase = modal?.type === 'incoming' ? state.workflow?.cases[modal.caseId] : undefined
  const bankEntry = modal?.type === 'check-bank' ? state.workflow?.bank.find(bank => bank.id === modal.id) : undefined
  const navPage = page === 'customer' || page === 'collection' ? 'work' : page
  return <div className="shell">
    {mobileNav && <button className="nav-shade" aria-label="סגירת ניווט" onClick={() => setMobileNav(false)} />}
    <aside className={'sidebar' + (mobileNav ? ' mobile-open' : '')}>
      <Brand />
      <nav className="side-nav" aria-label="ניווט ראשי">{navigation.map(item => <button key={item.id} aria-current={navPage === item.id ? 'page' : undefined}
        onClick={() => { if (item.id === 'work') openWork('all'); else go(item.id) }}><item.icon size={19} strokeWidth={1.85} /><span>{item.label}</span></button>)}</nav>
      <div className="side-bottom"><div className="profile">
        <div className="profile-icon" aria-hidden="true">V</div><div><strong><bdi>Voyager</bdi></strong><small>צוות הפיתוח</small></div>
      </div></div>
    </aside>
    <div className="app-body">
      <header className="topbar"><div className="top-location"><button className="icon-button burger" onClick={() => setMobileNav(true)} aria-label="פתיחת ניווט"><Menu size={22} /></button>
        <span>סביבת עבודה</span><i>/</i><strong>{page === 'customer' ? 'תיק לקוח' : page === 'collection' ? 'אירוע גבייה' : page === 'checks' ? 'סביבת בדיקה' : navigation.find(item => item.id === page)?.label}</strong></div>
        <div className={'top-actions' + (checking ? ' checking' : '')}>
          {checking ? <><button className="link top-checks" onClick={openChecks}><FlaskConical size={15} />סביבת בדיקה</button>
            <button className="button secondary" onClick={exitChecks}>חזרה לנתוני העבודה</button></> : null}
          <button className="icon-button" title="מילון מונחים" onClick={() => setModal({ type: 'glossary' })} aria-label="מילון מונחים ועזרה"><CircleHelp size={20} /></button></div></header>
      <main className="content">
        {storageError && <p className="error" role="alert">{storageError}</p>}
        {!ready && <div className="loading" role="status">טוען את סביבת העבודה</div>}
        {ready && page === 'dashboard' && <Dashboard state={state} analysis={analysis} onOpen={openWork} onCase={openCase}
          controls={<span className="date-chip"><CalendarDays size={16} />{formatDate(state.today)}</span>} />}
        {ready && page === 'manager' && <ManagerDashboard state={state} analysis={analysis} onOpen={openWork}
          forecast={() => go('forecast')} insights={() => go('insights')} />}
        {ready && page === 'work' && <Work state={state} analysis={analysis} filter={filter} setFilter={setFilter} onCustomer={openCustomer} onCase={openCase} onInvoice={openInvoice} />}
        {ready && page === 'customer' && <CustomerCase checking={checking} id={customerId} state={state} analysis={analysis} back={() => go('work')}
          onCase={openCase} onEditCustomer={item => setModal({ type: 'customer', item })}
          onEditInvoice={openInvoice} onEditContract={(item, id) => setModal({ type: 'contract', item, customerId: id })} />}
        {ready && page === 'collection' && activeCase && <CollectionDetail key={activeCase.id} item={activeCase} state={state} back={() => go('work')}
          openCustomer={() => openCustomer(activeCase.customerId)}
          reply={() => setModal({ type: 'incoming', caseId: activeCase.id })}
          addBank={() => setModal({ type: 'new-bank', invoiceId: activeCase.invoiceId })}
          selectBank={openBank}
          resolve={(taskId, result, accepted) => commit(prior => resolveTask(prior, activeCase.id, taskId, result, accepted), 'התוצאה נקלטה והתיק המשיך אוטומטית')}
          simulate={kind => commit(prior => kind === 'bounce' ? simulateBounce(prior, activeCase.id) : setSupportStatus(prior, activeCase.id, true), 'האירוע נקלט')} />}
        {ready && page === 'data' && <DataPage key={state.scenario} checking={checking} state={state} loadScenario={(scenario, focus) => setModal({ type: 'reset', scenario, focus })}
          reset={() => setModal({ type: 'reset', scenario: 'overview' })}
          onDate={date => commit(prior => {
            if (!validDate(date) || date < prior.today) throw new Error('יש לבחור תאריך תקין שאינו מוקדם מהתאריך הנוכחי.')
            return { ...prior, today: date }
          }, 'מנוע הגבייה עיבד את הפעולות המתוזמנות')}
          toggleAuto={() => commit(prior => ({ ...prior, auto: !prior.auto }), 'מדיניות האוטומציה עודכנה')}
          bank={<BankDesk state={state} add={() => setModal({ type: 'new-bank' })} open={openBank} />}
          onCustomer={openCustomer} addCustomer={() => setModal({ type: 'customer' })} onIntake={openIntake} onChecks={openChecks}
          importInvoices={items => commit(prior => {
            const existing = new Set(prior.invoices.map(item => item.id.toLowerCase()))
            if (items.some(item => existing.has(item.id.toLowerCase()) || !prior.contracts.some(contract => contract.id === item.contractId))) {
              throw new Error('הנתונים השתנו מאז התצוגה המקדימה. בחרו את הקובץ מחדש.')
            }
            return { ...prior, invoices: [...prior.invoices, ...items] }
          }, `${items.length} חשבוניות נקלטו`)} />}
        {ready && page === 'forecast' && <CashForecast state={state} overdue={analysis.overdue} openLate={() => openWork('late')} openCase={openCase} openCustomer={openCustomer} openInvoice={openInvoice} />}
        {ready && page === 'insights' && <InsightsPage state={state} openCustomer={openCustomer} openCase={openCase} openInvoice={openInvoice} />}
        {ready && checking && page === 'checks' && <ChecksPage state={state} open={openCase} forecast={() => go('forecast')} intake={openIntake} />}
        <footer className="main-footer"><span>פותח על ידי צוות <bdi>Voyager</bdi></span></footer>
      </main>
    </div>
    {toast && <div className={'toast' + (toast.error ? ' toast-error' : '')} role={toast.error ? 'alert' : 'status'}>{toast.error ? <CircleAlert size={19} /> : <Check size={19} />}{toast.text}
      <button className="icon-button" onClick={() => setToast(undefined)} aria-label="סגירת הודעה"><X size={16} /></button></div>}
    {modal?.type === 'glossary' && <Modal title="מילון מונחי גבייה" close={close}><Glossary entries={glossary} /></Modal>}
    {modal?.type === 'intake' && <Modal title="הזנת נתונים" close={close} wide>
      <IntakeForm state={state} close={close} pending={pending} checking={checking}
        customer={() => setModal({ type: 'customer' })} bank={() => setModal({ type: 'new-bank' })} csv={jumpToImport}
        submit={async input => {
          await commit(prior => enterInvoice(prior, input), 'החשבונית נשמרה')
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
    {mailCase && <Modal key={'mail:' + mailCase.id} title="הזנת תשובת לקוח" close={close}>
      <MailForm state={state} item={mailCase} pending={pending} submit={async input => {
        await commit(prior => receiveMail(prior, mailCase.id, input), 'המייל נקלט והמערכת המשיכה לטפל')
        close()
      }} /></Modal>}
    {modal?.type === 'new-bank' && <Modal title="הוספת תנועת בנק" close={close}>
      <BankForm state={state} invoiceId={modal.invoiceId} pending={pending} submit={async input => {
        await commit(prior => addBankEntry(prior, input), 'התנועה נקלטה ומחכה לבדיקה נפרדת')
        close()
      }} /></Modal>}
    {bankEntry && <Modal key={'bank:' + bankEntry.id} title={'תנועת בנק · ' + bankEntry.reference} close={close} wide>
      <BankCheck state={state} bank={bankEntry} pending={pending}
        allocate={parts => commit(prior => updateAllocation(prior, bankEntry.id, parts), 'השיוך נבדק מחדש')}
        decide={async (accepted, reason) => {
          await commit(prior => confirmBank(prior, bankEntry.id, accepted, reason),
            accepted ? 'הבנק אומת. המשך הטיפול בוצע אוטומטית' : 'ההתאמה נדחתה והטיפול עודכן')
          close()
        }} /></Modal>}
    {modal?.type === 'reset' && <Modal title={modal.scenario === 'overview' ? 'איפוס נתוני התרחיש' : 'טעינת תרחיש'} close={close}>
      <div className="modal-body"><p>טעינת התרחיש תחליף את הנתונים המקומיים, כולל עריכות, קבצים שנקלטו ויומן פעולות.</p></div>
      <div className="modal-footer"><button className="button primary" disabled={pending} onClick={() => {
        void commit(() => seed(modal.scenario), 'התרחיש נטען').then(() => {
          close()
          if (!modal.focus) { go('dashboard'); return }
          const focus = casesOf(current.current).find(item => item.customerId === modal.focus && item.invoiceId)
          if (focus) openCase(focus.id)
          else openCustomer(modal.focus)
        }).catch(uiError)
      }}><RotateCcw size={16} />אישור וטעינה</button><button className="button secondary" onClick={close}>ביטול</button></div></Modal>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
