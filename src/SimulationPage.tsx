import {CloudLab} from './CloudLab'
import { useState } from 'react'
import { Clock, Download, FileUp, FlaskConical, RotateCcw } from './SignalIcon'
import { defaultFixture, profiles, simulationEventLabels, simulationScenarios, validateFixture, type Profile } from './simulation'
import type { State } from './types'
import { Empty, formatDate, Header, Money, SectionTitle } from './ui'

const profileLabels: Record<Profile, string> = { small: 'מהיר', standard: 'תיק מלא', stress: 'בדיקת עומס' }

function download(name: string, content: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SimulationPage({ state, pending, resume, load, pause, advance, open, openIcons, openApprovals }: {
  state: State; pending: boolean; resume: () => Promise<void>;
  load: (profile: Profile, scenario: string, fixture: ReturnType<typeof defaultFixture>) => Promise<void>;
  pause: () => Promise<void>; advance: (days: number) => Promise<void>; open: (id: string) => void;
  openIcons: () => void; openApprovals: () => void;
}) {
  const simulation = state.simulation
  const [fixture, setFixture] = useState(() => simulation?.fixture ?? defaultFixture())
  const [profile, setProfile] = useState<Profile>(simulation?.profile ?? 'standard')
  const [scenario, setScenario] = useState(simulation?.scenario ?? 'portfolio')
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')
  const [confirmation, setConfirmation] = useState<'load' | 'reset'>()
  const act = (work: () => Promise<void>) => {
    setError('')
    void work().catch(reason => setError(reason.message))
  }
  const events = [...(simulation?.journal ?? [])].reverse()
  return <>
    <Header title="סביבת סימולציה" subtitle="הרצת מחלקת גבייה עם לקוחות, התכתבויות ותנועות בנק סינתטיים.">
      <button className="button secondary" onClick={openIcons}>ספריית אייקונים</button>
    </Header>
    {error && <p role="alert" className="error">{error}</p>}
    <CloudLab/>
    <div className="enterprise-grid">
      <section className="card detail-card">
        <SectionTitle title="טעינת תיק לקוחות" subtitle="נתוני הסימולציה נשמרים בסביבת עבודה נפרדת."><FlaskConical size={21} /></SectionTitle>
        <div className="enterprise-controls">
          <label>גודל תיק לקוחות<select value={profile} onChange={event => setProfile(event.target.value as Profile)}>
            {profiles.map(value => <option key={value} value={value}>{profileLabels[value]} · {fixture.profiles[value]} לקוחות</option>)}
          </select></label>
          <label>תרחיש גבייה<select value={scenario} onChange={event => setScenario(event.target.value)}>
            {simulationScenarios.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>
        </div>
        <div className="inline-actions">
          <button className="button primary" disabled={pending} onClick={() => setConfirmation('load')}>טעינת סימולציה</button>
          {!simulation && <button className="button secondary" disabled={pending} onClick={() => act(resume)}>פתיחת סימולציה שמורה</button>}
        </div>
        {confirmation && <div className="enterprise-confirm">
          <p>{confirmation === 'reset' ? 'איפוס יחזיר את הסימולציה לנקודת ההתחלה וימחק את התקדמות ההרצה.' : 'טעינה תחליף את ההרצה השמורה בתיק ובתרחיש שנבחרו.'}</p>
          <div className="inline-actions"><button className="button primary" disabled={pending} onClick={() => act(async () => {
            if (confirmation === 'reset' && simulation) await load(simulation.profile, simulation.scenario, simulation.fixture)
            else await load(profile, scenario, fixture)
            setConfirmation(undefined)
          })}>אישור {confirmation === 'reset' ? 'איפוס' : 'טעינה'}</button>
          <button className="button secondary" onClick={() => setConfirmation(undefined)}>ביטול</button></div>
        </div>}
        <details className="enterprise-disclosure"><summary>קובץ הגדרות סינתטי</summary>
          <p>הקובץ מגדיר תאריך בסיס, גדלי תיקים, שמות מחוללים, תפקידים ומדיניות גבייה. השתמשו בנתונים סינתטיים בלבד.</p>
          <div className="inline-actions">
            <button className="button secondary" onClick={() => download('vicarius-synthetic-fixture.json', fixture)}><Download size={17} />הורדת תבנית</button>
            <label className="button secondary upload-control"><FileUp size={17} />ייבוא קובץ הגדרות<input type="file" accept=".json,application/json" onChange={event => {
              const file = event.target.files?.[0]
              if (!file) return
              act(async () => {
                if (file.size > 100_000) throw new Error('הקובץ חורג מ־100KB.')
                const text = await file.text()
                let parsed: unknown
                try { parsed = JSON.parse(text) } catch { throw new Error('הקובץ חייב להיות JSON תקין.') }
                setFixture(validateFixture(parsed))
                setFileName(file.name)
              })
            }} /></label>
          </div>
          {fileName && <p role="status">הקובץ <bdi>{fileName}</bdi> מוכן לטעינה לסימולציה.</p>}
        </details>
      </section>
      <section className="card detail-card">
        <SectionTitle title="שעון סימולציה" subtitle={simulation ? simulationScenarios.find(item => item.id === simulation.scenario)?.title : 'בחרו תיק ותרחיש כדי להתחיל.'}><Clock size={21} /></SectionTitle>
        {simulation ? <>
          <div className="simulation-clock"><strong>{formatDate(state.today)}</strong><span className={'pill ' + (simulation.running ? 'blue' : 'muted')}>{simulation.running ? 'פועל · יום כל '+(simulation.team?.speed??2500)/1000+' שניות' : 'מושהה'}</span></div>
          <p>{state.customers.length} לקוחות · {state.invoices.length} חשבוניות · {state.receipts.length} תקבולים מאומתים</p>
          <div className="inline-actions">
            <button className="button primary" disabled={pending} onClick={() => act(pause)}>{simulation.running ? 'השהיית שעון' : 'הפעלת שעון'}</button>
            <button className="button secondary" disabled={pending || simulation.running} onClick={() => act(() => advance(1))}>קידום יום</button>
            <button className="button secondary" disabled={pending || simulation.running} onClick={() => act(() => advance(7))}>קידום שבוע</button>
            <button className="button secondary" disabled={pending || simulation.running} onClick={() => setConfirmation('reset')}><RotateCcw size={16} />איפוס הרצה</button>
          </div>
          <div className="inline-actions simulation-output">
            <button className="button secondary" onClick={openApprovals}>לאישורים ואימות תשלומים</button>
            <button className="button secondary" onClick={() => download('vicarius-simulation-results-' + state.today + '.json', state)}><Download size={17} />ייצוא תוצאות</button>
          </div>
        </> : <Empty>אין הרצה פעילה.</Empty>}
      </section>
    </div>

    {simulation && <section className="card work-card">
      <SectionTitle title="יומן אירועים" subtitle={events.length + ' אירועים שנקלטו · ' + simulation.queued.length + ' אירועים חיצוניים בתור'} />
      {events.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>תאריך</th><th>אירוע</th><th>סכום</th><th>תיק</th></tr></thead>
        <tbody>{events.slice(0, 100).map(event => <tr key={event.id}><td>{formatDate(event.date)}</td>
          <td><strong>{simulationEventLabels[event.kind]}</strong>{event.skipped && <small className="table-sub">האירוע דולג כי מצב התיק השתנה</small>}{event.failed && <small className="table-sub">עיבוד נכשל · {event.detail}</small>}</td>
          <td>{event.amount ? <Money value={event.amount} /> : '—'}</td><td><button className="link" onClick={() => open(event.caseId)}><bdi>{event.caseId}</bdi></button></td></tr>)}</tbody></table></div> :
        <Empty>אירועים יופיעו כאן עם התקדמות השעון.</Empty>}
    </section>}
  </>
}
