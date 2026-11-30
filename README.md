# AI Collection & Payment Recovery Assistant

A local, automation-first prototype for accounts receivable teams. It follows an invoice from the first payment reminder through customer responses, bank verification, and receipt delivery. Finance staff can review exceptions, verify payments, and inspect the record of each action.

The application has a Hebrew right-to-left interface and handles common Hebrew and English reply patterns. The MVP uses deterministic business rules for reply classification and workflow decisions.

## Screenshots

Captured in a fresh browser session using the bundled synthetic records.

| Management overview | Collection case | Annual receipts forecast |
| --- | --- | --- |
| [![Management overview with receivables and priority actions](docs/screenshots/management-overview.png)](docs/screenshots/management-overview.png) | [![Collection case awaiting a finance review of the matched bank transfer](docs/screenshots/collection-case.png)](docs/screenshots/collection-case.png) | [![Annual receipts forecast with quarterly and monthly totals](docs/screenshots/annual-receipts-forecast.png)](docs/screenshots/annual-receipts-forecast.png) |

## What it does

- **Automates collection follow-ups.** Opens cases from invoice records, simulates outgoing messages and reminders, interprets replies, requests missing information, and tracks promises to pay.
- **Routes exceptions to the right person.** Presents the issue, actions already taken, the responsible person or team, and the decision needed to resume processing.
- **Separates payment evidence from confirmation.** Stores the customer's proof of payment and matches a simulated bank transaction. A finance user confirms receipt before allocation and generation of a downloadable demonstration receipt. Partial payments keep the outstanding balance in collection.
- **Keeps a case history.** Shows sent messages, replies or lack of response, attachments, decisions, next actions, and completed events.
- **Supports management reporting.** Shows open and overdue balances, renewal urgency, actionable insights, and annual, quarterly, or monthly receipts forecasts built from invoice and payment records.
- **Provides an isolated test workspace.** Includes repeatable scenarios for overdue invoices, disputes, bank matching, partial payments, and delivery failures.

## Architecture

| Layer | Modules | Responsibility |
| --- | --- | --- |
| Interface | [`src/main.tsx`](src/main.tsx), [`src/Dashboard.tsx`](src/Dashboard.tsx), [`src/Work.tsx`](src/Work.tsx), [`src/Collection.tsx`](src/Collection.tsx) | Navigation, management overview, collections queue, individual cases, and review forms |
| Workflow and financial rules | [`src/automation.ts`](src/automation.ts), [`src/automationTypes.ts`](src/automationTypes.ts), [`src/engine.ts`](src/engine.ts) | Case transitions, reminder scheduling, simulated correspondence, verification and allocation, and balance calculations |
| Analytics and forecasts | [`src/analytics.ts`](src/analytics.ts), [`src/forecast.ts`](src/forecast.ts), [`src/cashCalendar.ts`](src/cashCalendar.ts) | Priorities, invoice aging, expected and verified receipts, and calendar rollups |
| Data and persistence | [`src/storage.ts`](src/storage.ts), [`src/import.ts`](src/import.ts), [`src/intake.ts`](src/intake.ts), [`src/data.ts`](src/data.ts), [`src/checks.ts`](src/checks.ts) | IndexedDB storage, validated imports, and synthetic demo scenarios |

The stack is **React, TypeScript, Vite, and IndexedDB**, with **Vitest** for unit tests and **Playwright** for browser tests. The workflow executes in the browser when the app opens or a relevant event is processed. Email, bank, support, finance, and document operations run against local simulations. The app requires no backend, external accounts, or API keys.

## Run locally

Use **Node.js 22.12+** from a supported LTS release and npm.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). An unused browser profile starts with the synthetic dataset.

For a production-style local preview:

```sh
npm run build
npm run preview
```

Open the local URL printed by Vite. On macOS, after building, you can also run `./'הפעלת Voyager.command'` with Python 3 installed.

### Try a collection scenario

1. Open **נתונים ותרחישים** (Data & Scenarios), then **סביבת בדיקה** (Test Workspace).
2. Open the sample awaiting bank verification. Review its correspondence, attached proof, and linked bank entry.
3. Confirm the matched bank entry to see the workflow continue. The partial-payment example leaves a balance open.
4. Choose **חזרה לנתוני העבודה** (Return to Work Data) to leave the test workspace.

## Checks

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

To keep browser tests separate from an already running demo, use `VOYAGER_TEST_PORT=5174 npm run test:e2e`. To use installed Google Chrome, set `VOYAGER_USE_CHROME=1`.

## Demo data and boundaries

The bundled records and screenshots use synthetic businesses, invoice and transfer references, amounts, dates, and reserved `.example` email domains. Payment details shown in the app are demonstration values. Live company data and payment credentials are outside the scope of the repository.

User-entered or imported records and attachments persist in IndexedDB for the current browser origin. An isolated test workspace lets users try changes without updating that saved workspace. Browse the demo with synthetic data only. Demonstration receipts are HTML artifacts. The prototype does not measure or claim improvements in collection time, invoice validity, or finance workload.
