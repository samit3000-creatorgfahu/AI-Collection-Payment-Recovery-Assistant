# Vicarius synthetic collections environment

This is a fictional company ledger and contact directory for a proposed product. No records are supplied by Vicarius. Customer names are constructed, mail addresses use the reserved `.example` domain, and all transaction references, payment evidence and employee names are synthetic.

## Start a run

1. Start the application with `npm ci && npm run dev` and open **סביבת סימולציה**.
2. Choose the ledger size and behavior scenario, then select **טעינת סימולציה** and confirm. The first workday is evaluated immediately and the clock starts paused.
3. Advance a day or a week, or start the clock. Start moves one simulated day per 2.5 seconds while the application is open. The engine processes each intervening day.
4. Use the portfolio monitor and **מרכז תפעול** for tasks, then open a case to inspect its mail, evidence, decisions and follow-ups. Use **מרכז אישורים** to verify a matching bank movement or respond to a proposed change to terms.
5. Pause, export the results, or reset to the original fixture and scenario. **חזרה לנתוני העבודה** restores the working portfolio. Reopen the saved simulation from its own screen after leaving or reloading the application.

The simulation uses the same collections and financial execution layer as the work portfolio. Simulated reply and deposit results persist in their own IndexedDB record. The source file is immutable at runtime. Raw JSON export contains result records and attachment metadata. Browser-held file bytes can be downloaded individually from the relevant case.

## Fixture schema, version 1

| Field | Accepted values |
| --- | --- |
| `version`, `id`, `name`, `currency` | `1`, `vicarius-demo`, `Vicarius`, `USD` |
| `asOf`, `seed` | Valid ISO date between 2020 and 2099, and integer seed in 1–2,147,483,646 |
| `profiles` | Customer counts for `small` (12–30), `standard` (84–120), and `stress` (150–250) |
| `prefixes`, `sectors` | 4–30 bounded strings each, combined with a numbered suffix to create distinct customers |
| `employees` | 6–30 named synthetic employees with a known local role and department, covering all departments |
| `policy` | Validated existing reminder cadence, limit, pre-due window, and installment/deferral authority threshold |

Edit [company.json](companies/vicarius-demo/company.json) and rebuild, or download the template and import an edited copy from the simulation screen. File import reads a JSON file up to 100 KB and runs the same validation as the bundled fixture. Extra fields are dropped. Each customer has six invoices, one contract, bank/ledger records tied to verified payments, and stable identifiers; the bundled sizes are 12/72, 100/600, and 240/1,440 customers/invoices. The synthetic ledger covers a year from inception with zero carry-in, and can generate events beyond its starting date. Terms, exposure, paid dates, partial balances, sectors, regions and tiers vary across accounts. Amounts and forecasts operate in USD.

## Add a scenario

Define a scenario and its customer behavior list in [the catalog](scenarios/catalog.json). The adapter copies those behaviors into a runtime scenario roster. Behaviors observe actual outgoing mail or case activity and schedule external events such as a reply, customer evidence, a later bank movement, a bounce or a support resolution. A scenario requiring a new behavior should add a trigger and an external-event handler in [simulation.ts](../src/simulation.ts). The workflow engine does not consult the roster or any expected result. Use the unit tests to specify desired outcomes.

| Scenario | Observable success criteria |
| --- | --- |
| Portfolio | Mixed queues, evidence-backed verification, resolved service blocker, fallback email, missed promise, and late-task escalation |
| Payments | Proof arrives after outreach, bank arrives separately, customer receives an independently verified receipt, partial settlement leaves a balance |
| Exceptions | Billing uncertainty routes to Finance, support update resumes collection, alternate contact receives redelivery, silence follows the existing cadence |
| Terms | A missed promise prompts follow-up. A payment plan or deferral remains pending until a permitted role decides. Rejection preserves the original financial terms. |

All connectors are local simulations. The clock is browser-driven, workflows are bounded by configured deterministic policies, and audit history is local. Local roles demonstrate authority checks and do not provide production authentication. Credits, write-offs, legal action, and service suspension have no executable connector or approval type.

## Replaying the adaptive follow-up

Under **הגדרות וכלי בדיקה**, choose **סביבת סימולציה**, the 12-customer profile and **התאמת פניות ובקרת חריגים**. Advance twice by one week. In **לקוחות**, open Aster Cloud 001 and inspect SIM-INV-001-6. Two unanswered messages precede a focused inquiry about missing documents. Advance another week and inspect the evidence in **מרכז עבודה** → **מרכז אישורים**. Cedar's payer mismatch blocks approval. For Aster, inspect the independent bank movement before using the Finance role to confirm the match. Advance a final week and open **ניהול** → **תוצאות פניות לפי אסטרטגיה**.

The 30-day opening overdue cohort counts verified net receipts capped at each opening balance. It excludes invoices that first became overdue within the period. Compare this measure with current overdue exposure and with the number of matured contacts followed by verified receipts. These have different denominators. The synthetic behavior policy controls customer responses, so the run tests system behavior and cannot establish real-world uplift.
