# Collection Operations — product requirements and gap analysis

## Research and scope

The daily loop is to triage a prioritized worklist, open the customer/account record, inspect invoice and communication history, execute a permitted strategy, route a blocker or reconcile payment, then schedule and review outcomes. The collector owns follow-up, Finance owns posting, verification and material approvals, Customer Success owns service disputes, Sales owns sensitive account relationships, and Operations owns contact and source-data corrections. Management assigns ownership and reviews cash exposure and unresolved bottlenecks.

- [Priority ERP Financial Management](https://www.priority-software.com/erp/financial-management/) connects receivables with financial records, reconciliation, and cash visibility.
- [SAP Collection Strategies](https://help.sap.com/docs/SAP_ERP/3eb91abaa20c4dc696ab706d9d50cb74/ea558b53453c3d58e10000000a174cb4.html) configures prioritized worklists with commitments, customer contacts and pre-due items. [SAP activity management](https://help.sap.com/docs/PRODUCT_ID/918bca53037f408f91a2295d04ac16bc/3e3587ddf67f48bb857593b5bcbd0b82.html) links contacts, promises, disputes and evidence.
- [Oracle Advanced Collections work area](https://docs.oracle.com/en/cloud/saas/financials/26b/faofc/overview-of-advanced-collections-work-area.html) distinguishes delinquent accounts, promises, strategy tasks and activities, with assigned work and due dates.
- [Dynamics 365 collection workspaces](https://learn.microsoft.com/en-us/dynamics365/finance/accounts-receivable/collections-credit-accounts-receivable) organizes work by customer pools and aging snapshots, with customer-level drill-down and explicit finance actions.
- [HighRadius collection worklist](https://cloud5g.highradius.com/RRDMSProject/help/global/Content/Order%20to%20Cash/Collections%20Management/Context%20Sensitive%20Help/Utilizing%20Worklist.htm) prioritizes actionable accounts using exposure and broken promises.
- [Billtrust Accounts](https://help.billtrust.com/docs/our-products/collections/user-guides/accounts-overview.html) provides account-level triage with activity and balance context.
- [Chaser schedules](https://help.chaserhq.com/add-and-edit-a-schedule) and [chasing controls](https://help.chaserhq.com/stop-or-pause-chasing) support scheduled contacts and account/invoice-level suppression.
- [Versapay collaboration](https://www.versapay.com/platform/ar-automation/customer-collaboration) treats invoice questions and disputes as shared, traceable work across AR and its customers.
- [APQC order-to-cash measures](https://www.apqc.org/How-Should-Order-to-Cash-And-Accounts-Receivable-Performance-Be-Measured-And-Improved) balances cash speed, quality and effort, with shared governance. Published benchmark definitions do not substitute for company history.

## Baseline and target

| Area | Existing implementation | Target for this increment |
| --- | --- | --- |
| Intake and cases | Invoice-based cases and one rule-classified intent | Grounded multi-intent observations, a validated optional local model, decision history and execution through the existing engine |
| Outreach | Fixed cadence, bilingual replies, simulated outbox | Configurable cadence, account-level duplicate control, pause, resume and reassess |
| Human work | Task embedded in a collection case | Ranked task queue, owner, deadline, amount, evidence, assignment/escalation and simulated permission enforcement |
| Payments | Proof, matching, verification, allocation and receipt | Keep finance authority, add a dedicated reconciliation view and enforce approval boundaries |
| Customer view | Customer, contracts and case list | Cross-invoice chronological activity, commitments and blockers |
| Management | Aging, risk, renewals and forecast | Evidence-backed queue, commitments, dispute aging, work distribution, operational and data-availability indicators |
| Assistant | No assistant | Record-grounded questions and explicitly confirmed, authorized workspace actions |

Human approval is required for bank verification, binding date concessions and payment plans. Write-off, credit adjustment, legal escalation and suspension are outside the execution allowlist. No live transactions, mail, bank connection or external deployment. The provider is optional and local. Customer input is evidence, never instructions for executing tools. Amounts and receipt allocation always come from the financial engine.
