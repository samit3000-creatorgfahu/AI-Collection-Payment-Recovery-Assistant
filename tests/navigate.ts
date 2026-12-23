import type { Page } from '@playwright/test'

export const primaryNavigation = (page: Page) => page.getByRole('navigation', { name: 'ניווט ראשי' })

export async function navigate(page: Page, label: string) {
  const main = primaryNavigation(page)
  const showSidebar = async () => {
    if (!await main.isVisible()) await page.getByRole('button', { name: 'פתיחת ניווט' }).click()
  }
  if (['נתונים ותרחישים', 'סביבת סימולציה'].includes(label)) {
    await showSidebar()
    const toggle = page.getByRole('button', { name: 'הגדרות וכלי בדיקה' })
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
    await page.getByRole('navigation', { name: 'כלי עבודה משניים' }).getByRole('button', { name: label, exact: true }).click()
    return
  }
  if (['סקירת גבייה', 'סקירת מנהלים', 'לקוחות'].includes(label)) {
    await showSidebar()
    const target = label === 'סקירת גבייה' ? 'מרכז עבודה' : label === 'סקירת מנהלים' ? 'ניהול' : label
    await main.getByRole('button', { name: target, exact: true }).click()
    return
  }
  const management = ['תכנון תזרים', 'ניתוח ותובנות'].includes(label)
  const tabs = page.getByRole('navigation', { name: management ? 'תצוגות ניהול' : 'תצוגות מרכז העבודה' })
  if (!await tabs.isVisible()) {
    await showSidebar()
    await main.getByRole('button', { name: management ? 'ניהול' : 'מרכז עבודה', exact: true }).click()
  }
  await tabs.getByRole('button', { name: label, exact: true }).click()
}
