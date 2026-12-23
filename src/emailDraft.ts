import type { CollectionCase } from './automationTypes'

const proofFields = [
  { match: /אסמכת|קובץ|הוכח[הת]|proof|attachment/i, he: 'אסמכתת העברה מעודכנת', en: 'updated proof of payment' },
  { match: /מספר.{0,12}העבר|אסמכתת בנק|reference|transaction id/i, he: 'מספר העברה', en: 'the transfer reference' },
  { match: /שם.{0,12}(?:משל[םמ]|לקוח)|משל[םמ]|payer/i, he: 'שם המשלם', en: 'the payer name' },
  { match: /תאריך|תאריכ|date/i, he: 'תאריך ההעברה', en: 'the transfer date' },
  { match: /סכום|amount/i, he: 'סכום ההעברה', en: 'the transfer amount' },
]

export function wantsEnglish(item: CollectionCase, guidance: string) {
  if (/בעברית|in Hebrew/i.test(guidance)) return false
  if (/באנגלית|in English/i.test(guidance)) return true
  const reply = item.mails.findLast(mail => mail.direction === 'in')
  return !!reply && !/[א-ת]/.test(reply.body)
}

export function draftProofRequest(guidance: string, item: CollectionCase, customer: string, reference: string, rejected: boolean) {
  const english = wantsEnglish(item, guidance)
  const matching = proofFields.filter(field => field.match.test(guidance))
  const requested = (matching.length ? [...new Set([proofFields[0], ...matching])] : proofFields)
    .map(field => english ? field.en : field.he)
  const list = new Intl.ListFormat(english ? 'en' : 'he', { type: 'conjunction' }).format(requested)
  const invoice = item.invoiceId
  const opening = english ? (rejected ? 'We could not verify transfer ' + reference + ' for invoice ' + invoice + '.' :
    'We are reviewing the payment details for invoice ' + invoice + '.') :
    (rejected ? 'לא הצלחנו לאמת את העברה ' + reference + ' עבור חשבונית ' + invoice + '.' : 'אנחנו בודקים את פרטי התשלום עבור חשבונית ' + invoice + '.')
  const body = english ? 'Hello ' + customer + ',\n\n' + opening + '\nPlease reply with ' + list + ' so we can continue checking the payment.\n\nThank you,\nVicarius Finance' :
    'שלום ' + customer + ',\n\n' + opening + '\nנשמח שתשיבו עם ' + list + ', כדי שנוכל להמשיך בבדיקת התשלום.\n\nתודה,\nמחלקת הפיננסים של Vicarius'
  return {
    subject: (english ? 'Updated transfer details requested · ' : 'בקשת פרטי העברה מעודכנים · ') + invoice,
    body,
  }
}

export function draftRoutineEmail(guidance: string, item: CollectionCase, customer: string, balance: number, due: string) {
  const text = guidance.trim()
  if (!text || text.length > 600) throw new Error('יש לכתוב הנחיה קצרה של עד 600 תווים.')
  if (/בטל|מחיק|וותר|ויתור|זיכוי|הנחה|דחי[ית]|דחיי|לדחות|פריס[הת]|אשר.{0,12}תשלום|אישור.{0,12}תשלום|קבלה|legal|write.off|discount|credit|waive|verif(?:y|ied)|extend|postpone|installment|payment plan|receipt/i.test(text)) {
    throw new Error('הנוסח החופשי משמש לפניות שגרתיות. שינוי תנאים, אימות תקבול או קבלה מטופלים בתהליך האישור.')
  }
  if (proofFields[0].match.test(text) || /פרטי.{0,8}העבר|transfer details/i.test(text)) {
    return { ...draftProofRequest(text, item, customer, item.paymentReference ?? '', false), kind: 'proof' as const }
  }
  const askDate = /(?:מתי|מועד|תאריך).{0,18}(?:ישלמ|תשלום|לשלם)|(?:צפי|התחייבות).{0,12}תשלום|payment date|when.{0,25}pay|expected payment/i.test(text)
  const remind = /תזכור|תזכיר|להזכיר|מעקב|יתרה פתוחה|remind|follow.up|open balance/i.test(text)
  if (!askDate && !remind) throw new Error('כדי שנוכל לנסח מייל, בקשו תזכורת, מועד תשלום צפוי או אסמכתת העברה.')
  const english = wantsEnglish(item, text)
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(balance)
  const request = english ? (askDate ? 'Please reply with your expected payment date.' : 'Please let us know if anything is needed to complete the payment.') :
    (askDate ? 'נשמח שתעדכנו מהו מועד התשלום הצפוי.' : 'נשמח לדעת אם נדרש מידע נוסף להשלמת התשלום.')
  return {
    kind: 'reminder' as const,
    subject: (english ? 'Payment follow-up · ' : 'מעקב תשלום · ') + item.invoiceId,
    body: english ? 'Hello ' + customer + ',\n\nWe are following up on invoice ' + item.invoiceId + ', due ' + due +
      '. Our records show an outstanding balance of ' + amount + '. ' + request + '\n\nThank you,\nVicarius Finance' :
      'שלום ' + customer + ',\n\nאנחנו פונים לגבי חשבונית ' + item.invoiceId + ', שמועד הפירעון שלה הוא ' + due +
      '. היתרה הפתוחה לפי הרישומים שלנו היא ' + amount + '. ' + request + '\n\nתודה,\nמחלקת הפיננסים של Vicarius',
  }
}
