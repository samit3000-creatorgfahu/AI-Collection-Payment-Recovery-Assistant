# AI Collection & Payment Recovery Assistant

A local, automation-first prototype for accounts receivable teams. It follows an invoice from the first payment reminder through customer responses, bank verification, and receipt delivery. Finance staff can review exceptions, verify payments, and inspect the record of each action.

The application has a Hebrew right-to-left interface and handles common Hebrew and English reply patterns. Workflow decisions and execution use deterministic business rules. An optional local model can interpret messages in the isolated test workspaces.

## Financial lab and virtual company

| Invoice explorer | Cash scenarios |
|---|---|
| [![Filters and exposure](docs/screenshots/explore-lab.png)](docs/screenshots/explore-lab.png) | [![Scenario comparison](docs/screenshots/finance-lab.png)](docs/screenshots/finance-lab.png) |
| [![Recommendations and mail](docs/screenshots/action-lab.png)](docs/screenshots/action-lab.png) | [![Internal communications](docs/screenshots/team-lab.png)](docs/screenshots/team-lab.png) |

Under **הגדרות וכלי בדיקה** open **סביבת סימולציה**, choose **חברה פעילה · צוות ולקוחות**, load the standard company and advance one week. Run **חדר פעילות** to inspect work assignments or take over a customer. The local account selector is only for simulation. For the separate authenticated service see [Supabase setup](supabase/README.md). See the [implementation log](docs/mission.md) for limits and design decisions.

## Workspaces

| Work Center · מרכז עבודה | Customers · לקוחות | Management · ניהול |
| --- | --- | --- |
| [![Priority and approval queue](docs/screenshots/work.png)](docs/screenshots/work.png) | [![Unified account timeline](docs/screenshots/customer.png)](docs/screenshots/customer.png) | [![Observed strategy outcomes](docs/screenshots/outcomes.png)](docs/screenshots/outcomes.png) |

The screenshots use a fresh browser and synthetic data. Open a customer from the queue or directory to inspect balances, the event timeline, mail, commitments and supporting records. Select an invoice to act on it within the account. Forecasts and insights live under Management. Expand **הגדרות וכלי בדיקה** for policy settings, scenarios and diagnostics.

### How feedback works

[Customer memory](src/feedback.ts) is stored with the active IndexedDB workspace and rebuilt from its source evidence. It tracks outreach over roughly 90 days, settled invoices over the last year, commitments and disputes. A sent message, an approved contact's response and a verified payment are separate outcomes. Only completed observation windows enter response and recovery rates. The last eligible outreach receives the observed payment association once, with no claim of causality.

Two unanswered routine follow-ups on separate dates can trigger a focused inquiry. Switching to an approved alternate address requires repeated silence and replies from that alternate across two cases. Insufficient evidence retains the standard policy. This is bounded rule-based adaptation. The optional classifier cannot change policy, authenticate staff or verify cash.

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
| Simulation and approvals | [`simulation/`](simulation/), [`src/simulation.ts`](src/simulation.ts), [`src/approval.ts`](src/approval.ts) | Validated fixtures, reactive simulated events and authorized decisions |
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

### Run the synthetic company

Open **הגדרות וכלי בדיקה** → **סביבת סימולציה** and select a company size and scenario. The default synthetic company has 100 customers and 600 invoices, with a 12-customer quick run and a 240-customer stress run. Run the clock, inspect the events received from the simulated sources, and open **מרכז אישורים** to make permitted decisions. A proof file and a separately received bank entry are required to verify a payment; the engine sends its simulated receipt after authorization. This workspace persists separately from working records.

See the [fixture schema and scenario guide](simulation/README.md) and the [ten-product comparison](docs/enterprise-comparison.md).

### Try a collection scenario

1. Open **נתונים ותרחישים** (Data & Scenarios), then **סביבת בדיקה** (Test Workspace).
2. Open the sample awaiting bank verification. Review its correspondence, attached proof, and linked bank entry.
3. Confirm the matched bank entry to see the workflow continue. The partial-payment example leaves a balance open.
4. Choose **חזרה לנתוני העבודה** (Return to Work Data) to leave the test workspace.

## Operations and demo walkthrough

1. Open **מרכז תפעול** (Collection Operations). Review active, scheduled, blocked and complete cases. A case shows its next action, recorded evidence and the source of the latest classification.
2. Open **המשימות לצוות** (Employee Tasks), filter by department, and open or reassign a task. Use the simulated role selector to review permission differences. A restricted action is enforced when submitted.
3. Open **מחלוקות וחסמים** (Disputes & Blockers) and **תשלומים והתאמות** (Payments & Reconciliation) to move from an exception back to the relevant case or bank entry.
4. In **עוזר גבייה** (Collection Assistant), ask which cases need bank verification, or ask why a named invoice is blocked. A request such as `השהה פניות ל-INV-2401` previews the change and needs separate confirmation. The assistant answers with a deterministic query interpreter and links to actual local records.
5. Use the Data & Scenarios clock to advance the workspace, including past a commitment date. The browser runs the engine when the workspace opens, records change, or staff request reevaluation. In the synthetic simulation, an optional running clock triggers the same cycle while the page is open.
6. In a collection case, open **ניסוח מייל ללקוח** to turn an internal instruction into a Hebrew or English draft. The supported requests are payment reminders, expected payment dates, and proof of payment. The employee reviews the generated draft and explicitly confirms it. Its recipient and financial data come from the case. The internal instruction stays in the audit trail. For bank rejection, a reviewed decision triggers an automatic follow-up that uses the relevant evidence requested by the employee.
7. Open **ניהול** (Management Overview) for aging drill-down, exposure, cash and operational measures based on the workspace records.

### Optional local model

The browser works with the built-in rules when the model is disabled, offline, or returns an unusable result. To use a real model, run Ollama locally with a suitable model already installed. Start the Vite server on the same local address where you want to use your IndexedDB workspace.

```sh
VOYAGER_OLLAMA_MODEL='your-installed-model' npm run dev -- --port 5173 --strictPort
```

Open the isolated test workspace. In Collection Operations, enable **ניתוח תשובות באמצעות מודל מקומי**, then submit a synthetic reply from an approved `.example` address. The local Vite server sends only the short test message and bounded case context to Ollama at `127.0.0.1:11434`. Cloud model names are excluded. Attachments, credentials, and real mail/bank connections are outside this path. The gateway is same-origin and loopback-only. Response validation rejects mismatched evidence and keeps model output outside finance authority. The static Mac launcher uses the rules lane.

For a quick exercise in the test workspace, use an open case and enter `We are unable to meet the full amount and need a staged arrangement.` With the model active and adequate evidence, the agent can infer that this is a plan request and route it to Finance. Finance can approve explicit dates and amounts or reject the request. The amount still due is changed only by authoritative ledger events.

See the [requirements and gap analysis](docs/product.md), and the [workflow matrix and metric definitions](docs/workflows.md).

## Checks

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

To keep browser tests separate from an already running demo, use `VOYAGER_TEST_PORT=5174 npm run test:e2e`. To use installed Google Chrome, set `VOYAGER_USE_CHROME=1`.

### Verification results

- The production build and TypeScript checks passed.
- 66 Vitest tests passed, including deterministic data generation and balance reconciliation, reactive scenarios, partial payment, stale decisions, and approved execution.
- 32 Playwright tests passed against the production bundle, including mobile navigation, bank rejection, private drafting instructions and the customer feedback loop.
- The model interface has mocked integration coverage. The simulation clock requires an open browser. Production identity management and real connector reliability are outside this local verification.

## Demo data and boundaries

The bundled records and screenshots use synthetic businesses, invoice and transfer references, amounts, dates, and reserved `.example` email domains. Payment details shown in the app are demonstration values. Live company data and payment credentials are outside the scope of the repository.

User-entered or imported records and attachments persist in IndexedDB for the current browser origin. An isolated test workspace lets users try changes without updating that saved workspace. Browse the demo with synthetic data only. Demonstration receipts are HTML artifacts. The prototype does not measure or claim improvements in collection time, invoice validity, or finance workload.
