import { test, expect } from '@playwright/test'
import { overnight } from '../src/overnight'
test('morning report shows the latest shift, evidence and server clock controls', async ({ page }) => {
  let state = overnight(undefined, '2026-12-24T20:00:00Z')
  for (let i = 1; i < 9; i++) state = overnight(state, new Date(Date.UTC(2026, 11, 24, 20 + i)).toISOString())
  let enabled = true
  await page.route('**/auth/v1/token*', (route) => route.fulfill({ json: { access_token: 'fixture-only' } }))
  await page.route('**/functions/v1/company', (route) => {
    const cmd = route.request().postDataJSON().command
    if (cmd.kind === 'clock') enabled = cmd.enabled
    return route.fulfill({
      json: {
        state,
        role: 'finance',
        revision: 9,
        clock: { enabled, due: '2026-12-25T20:00:00Z', last: state.nights!.at(-1)!.at, attempts: 0 },
      },
    })
  })
  await page.goto('/?night=1')
  await page.getByText('שעון סימולציה', { exact: true }).waitFor()
  test.skip(!(await page.getByText(/חברה בשרת ·/).count()), 'Optional cloud UI disabled')
  await page.getByLabel('דוא״ל', { exact: true }).fill('test@fixture.example')
  await page.getByLabel('סיסמה', { exact: true }).fill('synthetic')
  await page.getByRole('button', { name: 'כניסה לסביבת השרת' }).click()
  await expect(page.locator('.night-report')).toContainText('תשובות מלקוחות')
  await expect(page.getByText('בקשות פתוחות', { exact: true })).toBeVisible()
  await page.getByText('השהיית לילות').click()
  await expect(page.getByText('הפעלת לילות')).toBeVisible()
  await page.getByText(/יומן הרצות בשרת/).click()
  await page.locator('.night-report details details summary').last().click()
  await page.locator('.night-report button.link:visible').first().click()
  await expect(page.locator('#night-case')).toBeVisible()
})
