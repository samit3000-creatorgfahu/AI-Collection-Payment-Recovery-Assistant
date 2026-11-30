import { test, expect, type Page } from '@playwright/test'

const nav = (page: Page) => page.getByRole('navigation', { name: 'ניווט ראשי' })
const dialog = (page: Page) => page.getByRole('dialog')
async function openScenario(page: Page, title: string) {
  await nav(page).getByRole('button', { name: 'נתונים ותרחישים' }).click()
  await page.getByRole('button', { name: new RegExp(title) }).click()
  await dialog(page).getByRole('button', { name: 'אישור וטעינה' }).click()
}
async function reply(page: Page, text: string, attach = false) {
  await page.getByRole('button', { name: 'הזנת תשובת לקוח' }).click()
  await dialog(page).getByLabel('תוכן תשובת הלקוח').fill(text)
  if (attach) await dialog(page).getByLabel('קובץ מצורף (אופציונלי)').setInputFiles({
    name: 'wire-proof.txt', mimeType: 'text/plain', buffer: Buffer.from('Demo proof from customer'),
  })
  await dialog(page).getByRole('button', { name: 'קליטת מייל והמשך אוטומטי' }).click()
  await expect(dialog(page)).toHaveCount(0)
}
async function addBank(page: Page, reference: string, amount?: string, fail = false) {
  await page.getByRole('button', { name: 'הוספת תנועת בנק' }).click()
  await dialog(page).getByLabel('אסמכתת הבנק').fill(reference)
  if (amount) await dialog(page).getByLabel('סכום התנועה').fill(amount)
  if (fail) await dialog(page).getByLabel('תרחיש של כשל זמני במסירת קבלה').check()
  await dialog(page).getByRole('button', { name: 'קליטת תנועת בנק' }).click()
  await expect(dialog(page)).toHaveCount(0)
}
async function verify(page: Page, reference: string, accept = true) {
  await page.getByRole('button', { name: 'פתיחת תנועה ' + reference }).click()
  await expect(dialog(page).getByText('בנק', { exact: true })).toBeVisible()
  await dialog(page).getByRole('button', { name: accept ? 'אישור שהכסף התקבל בבנק' : 'דחיית ההתאמה' }).click()
  await expect(dialog(page)).toHaveCount(0)
}
async function tick(page: Page, date: string) {
  await nav(page).getByRole('button', { name: 'נתונים ותרחישים' }).click()
  await page.getByLabel('תאריך להמשך').fill(date)
  await page.getByRole('button', { name: 'הרצת בדיקה' }).click()
  await expect(page.getByText('מנוע הגבייה עיבד את הפעולות המתוזמנות')).toBeVisible()
}
async function openCase(page: Page, invoice: string, all = true) {
  await nav(page).getByRole('button', { name: 'אירועי גבייה' }).click()
  if (all) await page.getByRole('button', { name: 'כל אירועי הגבייה', exact: true }).click()
  await page.getByRole('button', { name: 'פתיחת אירוע ' + invoice }).click()
  await expect(page.getByText('אירוע גבייה · חשבונית ' + invoice, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'סקירת גבייה' })).toBeVisible()
})

test('overview opens a running case, with a real simulated outbox and no-response indicator', async ({ page }) => {
  const activityLink = page.locator('.activity-case-link').filter({ hasText: 'Meridian Tech' }).first()
  await expect(activityLink).toContainText('חשבונית INV-2404')
  await activityLink.click()
  await expect(page.getByRole('heading', { name: 'Meridian Tech', exact: true })).toBeVisible()
  await nav(page).getByRole('button', { name: 'סקירת גבייה' }).click()
  await page.getByRole('button', { name: /ממתין ללקוח/ }).click()
  await page.getByRole('button', { name: 'פתיחת אירוע INV-2401' }).click()
  await expect(page.getByRole('heading', { name: 'Northstar Systems', exact: true })).toBeVisible()
  await expect(page.getByText('אירוע גבייה · חשבונית INV-2401', { exact: true })).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('נשלח', { exact: true })).toHaveCount(1)
  await expect(page.getByText('לא התקבלה תשובה', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'מה המערכת עשתה' })).toBeVisible()
  await expect(nav(page).getByRole('button', { name: 'מדדי הצלחה' })).toHaveCount(0)
})

test('proves receipt gating end-to-end, saves attachment and downloads receipt after human bank verification', async ({ page }) => {
  await openScenario(page, 'מפנייה ועד קבלה')
  await reply(page, 'שילמנו. אסמכתה: WIRE-001', true)
  await expect(page.locator('.reply-summary').getByText('שילמנו. אסמכתה: WIRE-001')).toBeVisible()
  await expect(page.locator('.automation-summary')).toContainText('$48,500')
  await expect(page.getByRole('button', { name: 'קבלה · WIRE-001' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'wire-proof.txt' }).first()).toBeVisible()
  await addBank(page, 'WIRE-001')
  await expect(page.getByRole('heading', { name: 'ממתין לאימות בבנק' })).toBeVisible()
  await expect(page.locator('.automation-summary')).toContainText('$48,500')
  await verify(page, 'WIRE-001')
  await expect(page.locator('.automation-summary')).toContainText('הושלם')
  await expect(page.locator('.automation-summary')).toContainText('$0')
  await expect(page.getByText('קבלת הכסף אומתה בבנק', { exact: true })).toBeVisible()
  await expect(page.getByText('הקבלה נשלחה', { exact: true })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'קבלה · WIRE-001' }).last().click()])
  expect(download.suggestedFilename()).toBe('WIRE-001.html')
  await page.reload()
  await openCase(page, 'INV-2401')
  await expect(page.locator('.mail-thread').getByText('קבלה · WIRE-001', { exact: true }).first()).toBeVisible()
})

test('shows one Vicarius logo and requests a file before opening bank approval', async ({ page }) => {
  const brand = page.locator('.company-brand')
  await expect(brand.getByRole('img', { name: 'Vicarius' })).toHaveCount(1)
  await expect(brand.getByText('Vicarius', { exact: true })).toHaveCount(0)
  await expect(page.locator('.main-footer')).toContainText('פותח על ידי צוות Voyager')
  await openScenario(page, 'מפנייה ועד קבלה')
  await expect(page.getByRole('heading', { name: 'פרטי תשלום ואסמכתה' })).toBeVisible()
  await expect(page.locator('.mail-thread').getByText(/AR-840273/)).toBeVisible()
  await reply(page, 'שילמנו. אסמכתה: WIRE-TEXT')
  await addBank(page, 'WIRE-TEXT')
  await expect(page.locator('.automation-summary')).toContainText('ממתין לאסמכתת תשלום מהלקוח')
  await expect(page.getByRole('heading', { name: 'ממתין לאימות בבנק' })).toHaveCount(0)
  await nav(page).getByRole('button', { name: 'נתונים ותרחישים' }).click()
  const movement = page.locator('.line-list > div').filter({ hasText: 'WIRE-TEXT' })
  await movement.getByRole('button', { name: 'פרטי תנועה' }).click()
  await expect(dialog(page).getByRole('button', { name: 'אישור שהכסף התקבל בבנק' })).toBeDisabled()
  await dialog(page).getByRole('button', { name: 'סגירה', exact: true }).click()
  await openCase(page, 'INV-2401')
  await reply(page, 'מצורפת אסמכתה: WIRE-TEXT', true)
  await expect(page.getByRole('heading', { name: 'ממתין לאימות בבנק' })).toBeVisible()
  await page.getByRole('button', { name: 'פתיחת תנועה WIRE-TEXT' }).click()
  await expect(dialog(page).getByRole('button', { name: 'wire-proof.txt' })).toBeVisible()
})

test('a service issue links replies and updates to the same problem and resumes automatically', async ({ page }) => {
  await openScenario(page, 'מפנייה ועד קבלה')
  await reply(page, 'There is a service issue with login.')
  await expect(page.getByText('פתרון קריאת התמיכה ותיעוד התוצאה').first()).toBeVisible()
  await page.getByRole('button', { name: /תקלה בשירות שעליה דיווח הלקוח פתוחה/ }).click()
  await expect(page.locator('.mail-thread').getByText('There is a service issue with login.')).toBeVisible()
  await expect(page.locator('.mail-thread').getByText(/We are checking the service issue/)).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('מעקב תשלום INV-2401')).toHaveCount(0)
  await page.getByRole('button', { name: 'קליטת עדכון מהתמיכה שהתקלה נפתרה' }).click()
  await expect(page.locator('.mail-thread').getByText('עדכון שירות', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'מה הצוות צריך לעשות' })).toHaveCount(0)
})

test('logs silence and all outreach attempts for the selected problem', async ({ page }) => {
  await tick(page, '2026-12-04')
  await tick(page, '2026-12-11')
  await tick(page, '2026-12-18')
  await openCase(page, 'INV-2401', false)
  await page.getByRole('button', { name: /הלקוח לא השיב פתוחה/ }).click()
  await expect(page.getByText('לא התקבלה תשובה', { exact: true })).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('נשלח', { exact: true })).toHaveCount(3)
  await expect(page.getByText('נשלחו 2 פניות מעקב ונבדקה תיבת הדואר.').first()).toBeVisible()
})

test('supports independent partial verification and does not close the open balance', async ({ page }) => {
  await openScenario(page, 'מפנייה ועד קבלה')
  await reply(page, 'מצורפת אסמכתה: WIRE-PARTIAL', true)
  await addBank(page, 'WIRE-PARTIAL', '12500')
  await verify(page, 'WIRE-PARTIAL')
  await expect(page.locator('.automation-summary')).toContainText('$36,000')
  await expect(page.locator('.automation-summary')).toContainText('ממתין ללקוח')
  await expect(page.locator('.mail-thread').getByText('קבלה · WIRE-PARTIAL', { exact: true }).first()).toBeVisible()
})

test('remains open after a temporary receipt delivery error and closes on retry without a duplicate', async ({ page }) => {
  await openScenario(page, 'מפנייה ועד קבלה')
  await reply(page, 'מצורפת אסמכתה: WIRE-RETRY', true)
  await addBank(page, 'WIRE-RETRY', undefined, true)
  await verify(page, 'WIRE-RETRY')
  await expect(page.locator('.automation-summary')).toContainText('השלמת מסירת הקבלה')
  await expect(page.getByText('שליחת הקבלה נכשלה זמנית', { exact: true })).toBeVisible()
  await tick(page, '2026-11-28')
  await openCase(page, 'INV-2401')
  await expect(page.locator('.automation-summary')).toContainText('הושלם')
  await expect(page.locator('.mail-thread strong').filter({ hasText: 'קבלה · WIRE-RETRY' })).toHaveCount(1)
})

test('applies formal deferral and sends the decision without another click', async ({ page }) => {
  await openScenario(page, 'בקשת דחיית תשלום')
  await expect(page.getByRole('heading', { name: 'Solstice Labs', exact: true })).toBeVisible()
  await expect(page.getByText('אירוע גבייה · חשבונית INV-2408', { exact: true })).toBeVisible()
  await page.getByLabel('תוצאת הפעולה').fill('כספים אישרו')
  await page.getByRole('button', { name: 'אישור הדחייה' }).click()
  await expect(page.locator('.mail-thread').getByText('המועד המעודכן לתשלום: 2026-12-07')).toBeVisible()
  await expect(page.locator('.automation-summary')).toContainText('ממתין ללקוח')
})

test('uses fallback contact on bounce and keeps the failed delivery visible', async ({ page }) => {
  await openScenario(page, 'מייל חוזר וכתובת חלופית')
  await page.getByRole('button', { name: 'דימוי מייל שחזר' }).click()
  await expect(page.locator('.mail-thread').getByText('המסירה נכשלה')).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('ap@ns.example')).toBeVisible()
})

test('keeps CSV import, invoices, and the financial drill-down usable after the upgrade', async ({ page }) => {
  await nav(page).getByRole('button', { name: 'נתונים ותרחישים' }).click()
  const csv = (id: string) => ({ name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from(
    'invoice_id,contract_id,issued,due,amount,billing_name\n' + id + ',CT-7,2026-11-01,2026-12-01,2500,Nimbus Digital\n') })
  const input = page.getByLabel('בחירת קובץ CSV')
  await input.setInputFiles(csv('INV-2401'))
  await expect(page.getByRole('button', { name: 'אישור קליטה' })).toBeDisabled()
  await input.setInputFiles(csv('TEST-CSV'))
  await page.getByRole('button', { name: 'אישור קליטה' }).click()
  await expect(page.getByText('1 חשבוניות נקלטו')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /יתרות פתוחות/, exact: false }).first().click()
  await page.getByLabel('חיפוש באירועי גבייה').fill('TEST-CSV')
  await expect(page.getByRole('row', { name: /^TEST-CSV/ })).toContainText('ייבוא מקומי')
})

test('fits mobile viewport and navigates to the human queue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', { name: 'פתיחת ניווט' }).click()
  await nav(page).getByRole('button', { name: 'אירועי גבייה' }).click()
  await expect(page.getByRole('heading', { name: 'אירועי גבייה' })).toBeVisible()
  await expect(page.getByLabel('סינון לפי סטטוס')).toHaveValue('all')
})

test('migrates a saved workspace from the previous MVP and isolates its later writes', async ({ page }) => {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('voyager-collections', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('workspace', 'readwrite')
      const store = transaction.objectStore('workspace')
      const read = store.get('automation-workspace')
      read.onsuccess = () => {
        const data = read.result
        data.customers[0].name = 'Migration Test Ltd'
        delete data.workflow
        store.put(data, 'current')
        store.delete('automation-workspace')
      }
      transaction.oncomplete = () => { db.close(); resolve() }
      transaction.onerror = () => reject(transaction.error)
    }
  }))
  await page.reload()
  await openCase(page, 'INV-2401')
  await expect(page.locator('.page-heading').getByText('Migration Test Ltd')).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('נשלח', { exact: true })).toHaveCount(1)
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('voyager-collections', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('workspace', 'readwrite')
      const store = transaction.objectStore('workspace')
      const current = store.get('current')
      current.onsuccess = () => {
        const earlierWorkspace = current.result
        earlierWorkspace.customers[0].name = 'Old tab update'
        store.put(earlierWorkspace, 'current')
      }
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => reject(transaction.error)
    }
  }))
  await page.reload()
  await openCase(page, 'INV-2401')
  await expect(page.locator('.page-heading').getByText('Migration Test Ltd')).toBeVisible()
  await expect(page.locator('.mail-thread').getByText('נשלח', { exact: true })).toHaveCount(1)
})

test('shows source-driven receipts and overdue invoices without manual forecast inputs', async ({ page }) => {
  await nav(page).getByRole('button', { name: 'תכנון תזרים' }).click()
  await expect(page.getByText('התקבל ואומת בתקופה', { exact: true })).toBeVisible()
  await expect(page.getByText('צפוי להתקבל בתקופה', { exact: true })).toBeVisible()
  await expect(page.getByLabel('תרחיש תקבולים')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'הוספת שימוש' })).toHaveCount(0)
  await page.getByRole('button', { name: /יתרה באיחור נכון/ }).click()
  await expect(page.getByRole('button', { name: 'חשבוניות באיחור', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

const openChecks = async (page: Page) => {
  await nav(page).getByRole('button', { name: 'נתונים ותרחישים' }).click()
  await page.getByRole('button', { name: 'סביבת בדיקה', exact: true }).click()
}

async function recordInvoice(page: Page, invoice: string, customer: string, amount: string) {
  await page.getByRole('button', { name: 'הזנת נתונים', exact: true }).click()
  const form = dialog(page)
  await form.getByLabel('שם העסק').fill(customer)
  await form.getByLabel('מייל איש הקשר לגבייה').fill('collections@input.example')
  await form.getByLabel('מספר חשבונית').fill(invoice)
  await form.getByLabel('סכום החשבונית (USD)').fill(amount)
  await form.getByRole('button', { name: 'שמירת חשבונית' }).click()
  await expect(page.getByRole('heading', { name: customer, exact: true })).toBeVisible()
  await expect(page.locator('.automation-summary')).toContainText('$' + Number(amount).toLocaleString('en-US'))
}

test('supports manual test invoices only inside the separate testing workspace', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'הזנת נתונים', exact: true })).toHaveCount(0)
  await openChecks(page)
  await recordInvoice(page, 'INV-INPUT-01', 'Intake Systems', '2100')
  await expect(page.locator('.mail-thread').getByText('collections@input.example', { exact: true })).toBeVisible()
  await page.locator('.top-actions').getByRole('button', { name: 'חזרה לנתוני העבודה' }).click()
  await nav(page).getByRole('button', { name: 'אירועי גבייה' }).click()
  await expect(page.getByRole('button', { name: 'פתיחת אירוע INV-INPUT-01' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'פתיחת אירוע INV-2401' })).toBeVisible()
})

test('opens management overview and drills into completed collection history with customer tier', async ({ page }) => {
  await nav(page).getByRole('button', { name: 'סקירת מנהלים' }).click()
  await expect(page.getByRole('heading', { name: 'מה דורש תשומת לב' })).toBeVisible()
  await page.getByRole('button', { name: 'לפירוט חידושים' }).click()
  await expect(page.getByRole('columnheader', { name: 'זמן עד החידוש' })).toBeVisible()
  await openChecks(page)
  await expect(page.getByRole('heading', { name: 'סביבת בדיקה' })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'גבייה הושלמה' })).toContainText('Cedar Security')
  await expect(page.getByRole('row').filter({ hasText: 'ממתין לאימות בנק · תשלום חלקי' })).toContainText('Atlas Cloud')
  await nav(page).getByRole('button', { name: 'אירועי גבייה' }).click()
  await expect(page.locator('.tabs button').first()).toHaveText('כל אירועי הגבייה')
  await page.getByRole('button', { name: 'היסטוריית אירועים' }).click()
  await expect(page.getByRole('columnheader', { name: 'דרגת לקוח (Tier)' })).toBeVisible()
  const completed = page.getByRole('row').filter({ hasText: 'Cedar Security' })
  await expect(completed).toContainText('הושלם')
  await expect(completed).toContainText('Tier')
  await completed.getByRole('button', { name: 'Cedar Security' }).click()
  await expect(page.getByText('הקבלה נשלחה', { exact: true })).toBeVisible()
})

test('insights use current records and update quantified charts when region changes', async ({ page }) => {
  await openChecks(page)
  await recordInvoice(page, 'INV-INSIGHT-01', 'Insights Customer Ltd', '90000')
  await nav(page).getByRole('button', { name: 'ניתוח ותובנות' }).click()
  await expect(page.getByRole('heading', { name: 'ניתוח ותובנות' })).toBeVisible()
  await expect(page.locator('.insight-headlines').getByRole('button', { name: 'Insights Customer Ltd', exact: true })).toBeVisible()
  const table = page.getByRole('table', { name: 'חשבוניות לניתוח' })
  const originalCount = await table.getByRole('row').count()
  await page.getByLabel('אזור', { exact: true }).selectOption('אמריקה')
  expect(await table.getByRole('row').count()).toBeLessThan(originalCount)
  await expect(table.getByRole('button', { name: 'Insights Customer Ltd', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'המלצות לפעולה' })).toBeVisible()
})

test('actionable recommendations and chart selections open the exact invoice group', async ({ page }) => {
  await openChecks(page)
  await nav(page).getByRole('button', { name: 'ניתוח ותובנות' }).click()
  const bankRecommendation = page.locator('.insight-recommendations li').filter({ hasText: 'לאמת תנועות בנק' })
  await bankRecommendation.getByRole('button').click()
  const table = page.getByRole('table', { name: 'חשבוניות לניתוח' })
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByText('Atlas Cloud', { exact: true })).toBeVisible()
  await page.getByRole('list', { name: 'יתרה בפיגור לפי ימי איחור' }).getByRole('button', { name: /1–14 ימים/ }).click()
  await expect(page.getByRole('heading', { name: '1–14 ימים' })).toBeVisible()
  await expect(table.getByRole('row').filter({ hasText: 'Northstar Systems' })).toBeVisible()
  await table.getByRole('button', { name: 'Northstar Systems', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Northstar Systems', exact: true })).toBeVisible()
})

test('switches yearly, quarterly and monthly forecasts and drills into scheduled invoice dates', async ({ page }) => {
  await openChecks(page)
  await page.getByRole('button', { name: 'בדיקת תכנון תזרים' }).click()
  await page.getByRole('button', { name: 'לתקופה הבאה' }).click()
  const quarters = page.getByRole('table', { name: 'סיכום לפי רבעון' })
  const months = page.getByRole('table', { name: 'פירוט חודשי' })
  await expect(quarters.getByRole('row')).toHaveCount(5)
  await expect(months.getByRole('row')).toHaveCount(13)
  await expect(quarters.getByRole('row').filter({ hasText: 'רבעון 1 · 2027' })).toContainText('$48,500')
  await quarters.getByRole('button', { name: 'רבעון 1 · 2027' }).click()
  await expect(page.getByRole('table', { name: 'תנועות לפי יום' })).toBeVisible()
  await page.getByRole('button', { name: 'רבעון', exact: true }).click()
  await expect(quarters).toHaveCount(0)
  await expect(months.getByRole('row')).toHaveCount(4)
  await page.getByRole('button', { name: 'חודש', exact: true }).click()
  await expect(page.getByRole('table', { name: 'פירוט שבועי' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'תנועות לפי יום' })).toContainText('$48,500')
  await page.getByRole('button', { name: 'Northstar Systems', exact: true }).first().click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'חשבונית PLAN-2027-01' })).toBeVisible()
})
