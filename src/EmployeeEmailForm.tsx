import { useState } from 'react'
import { prepareEmployeeEmail } from './automation'
import type { State } from './types'

export function EmployeeEmailForm({ state, caseId, pending, send }: {
  state: State; caseId: string; pending: boolean;
  send: (guidance: string, draft: ReturnType<typeof prepareEmployeeEmail>) => Promise<void>;
}) {
  const [guidance, setGuidance] = useState('')
  const [draft, setDraft] = useState<ReturnType<typeof prepareEmployeeEmail>>()
  const [error, setError] = useState('')
  return <form onSubmit={event => {
    event.preventDefault()
    setError('')
    try {
      if (!draft) setDraft(prepareEmployeeEmail(state, caseId, guidance))
      else void send(guidance, draft).catch(reason => setError(reason.message))
    } catch (reason) { setError((reason as Error).message) }
  }}>
    <div className="modal-body">
      <label className="field"><span>הנחיה פנימית למערכת</span>
        <textarea required maxLength={600} rows={4} value={guidance}
          placeholder="למשל, בקשי אסמכתה חדשה עם שם המשלם וסכום ההעברה."
          onChange={event => { setGuidance(event.target.value); setDraft(undefined); setError('') }} />
      </label>
      <p className="form-note">המערכת מנסחת את הפנייה לפי ההנחיה ונתוני החשבונית. ההנחיה עצמה נשמרת בתיק.</p>
      {draft && <div className="callout" aria-label="טיוטת מייל ללקוח">
        <p>נמען · <bdi>{draft.address}</bdi></p>
        <p>נושא · <bdi>{draft.subject}</bdi></p>
        <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{draft.body}</p>
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <div className="modal-footer"><button className="button primary" disabled={pending || !guidance.trim()}>
      {draft ? 'אישור ושליחת המייל' : 'יצירת טיוטה'}
    </button></div>
  </form>
}
