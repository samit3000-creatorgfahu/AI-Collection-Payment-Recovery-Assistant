import { useState } from 'react'
import { SignalIcon, type SignalName } from './SignalIcon'
import { Header } from './ui'

const names: [SignalName, string][] = [
  ['ledger', 'יתרות פתוחות'], ['verification', 'תקבול מאומת'], ['gate', 'הרשאת ביצוע'], ['sandbox', 'סימולציה'],
  ['overview', 'סקירת גבייה'], ['agent', 'תפעול אוטומטי'], ['customers', 'לקוחות'], ['invoice', 'חשבונית'],
  ['dispute', 'מחלוקת'], ['promise', 'התחייבות לתשלום'], ['forecast', 'תחזית'], ['report', 'סקירת מנהלים'],
  ['tasks', 'משימות'], ['approval', 'אישור'], ['history', 'היסטוריית פעולות'], ['bank', 'בנק'],
]
export function IconGallery({ back }: { back: () => void }) {
  const [active, setActive] = useState(false)
  return <>
    <Header title="ספריית אייקונים" subtitle="סמלי הממשק בארבעה גדלים.">
      <button className="button secondary" onClick={back}>חזרה לסימולציה</button>
      <button className="button secondary" aria-pressed={active} onClick={() => setActive(!active)}>הדגשת מצב פעיל</button>
    </Header>
    <section className={'card work-card icon-preview' + (active ? ' icons-active' : '')}>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>סמל</th>{[16, 20, 24, 32].map(size => <th key={size}>{size} px</th>)}</tr></thead>
        <tbody>{names.map(([name, label]) => <tr key={name}><th scope="row">{label}</th>
          {[16, 20, 24, 32].map(size => <td key={size}><SignalIcon name={name} size={size} label={label + ' ' + size} /></td>)}</tr>)}</tbody></table></div>
    </section>
  </>
}
