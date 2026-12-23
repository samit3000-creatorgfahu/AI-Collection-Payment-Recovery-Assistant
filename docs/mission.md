# Implementation log and product audit

Baseline b977f86 preserves local work over 32205f2. A prior packaged build and the current three-desk build were compared. Origin reports public visibility. No remote publication without clarification.

| Surface | Decision / audience | Treatment |
|---|---|---|
| Work Center, queue and portfolio strip | Collectors need balances, upcoming tasks and reasons | Keep live queue, add direct exception and message investigation |
| Customer and invoice details | Finance, sales and support need cross-invoice context | Retain timeline, contracts and attachments, surface completed cases and internal handoffs |
| Operations and approvals | Finance and managers verify evidence and authority | Keep bank and terms gates separate from recommendations |
| Management, aging and insights | CFO needs cohort recovery, DSO, CEI, risk and source records | Retain existing metrics and charts, restore direct receivables investigation |
| Forecast | Finance needs calendar and liquidity sensitivity | Preserve calendar, reintroduce optional private planning inputs in a separate analysis tab |
| Data, checks, icon gallery and simulation | Advanced operator diagnostics | Keep secondary. Add simulated workforce controls without replacing existing replay scenarios |

No operational screens removed. Priority order: ledger and forecast integrity, evidence-linked workflow, simulation participation, execution barriers, testing and protected handoff. Browser execution requires an open tab. No always-on job is assumed.

## Tested increment

- Ledger explorer supports structured filters, regrouping, named views, selective CSV and pausing or resuming eligible outreach in bulk.
- Planning preserves existing calendar reporting. Compare due dates, observed median delays, early recovery, concentration stress, split installments, customer exclusions, customer offsets and hypothetical delinquent recovery. The opening cash, minimum and dated adjustments are manual assumptions. No actual cash position is inferred without opening cash.
- The action desk distinguishes decision, self-reported execution and subsequent verified net receipts. Correlation does not establish causation. Financial decisions still go through the approval flow.
- The company scenario coordinates eight simulated staff identities and per-customer wallets with the existing policy engine. Team messages appear on case timelines. Shifts have bounded quotas. The local role toggle is a demonstration control.
- The optional protected service runs a separate small company per provisioned identity, supports read, start, bounded advances and approval commands. Client-supplied state and authority are ignored. It does not mirror local files, browser workspaces or contacts.
- Validation covered 66 unit tests, 32 browser tests, type checks, a production build, Oxlint and desktop/mobile visual review. A first parallel cold start exceeded the browser expectation timeout. The final two-worker run passed. Live server sign-in requires a verified member. The test suite validates the server dispatcher locally.
- Deferred scope includes a corporate ERP, unattended background scheduling, write-offs, refunds, legal actions, full credit-note workflows, comprehensive identity administration and unrestricted language interpretation. No live communications.
