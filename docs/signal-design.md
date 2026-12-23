# Vicarius AI Collections UI

The approved Voyager Signal reference defines the layout and visual hierarchy. The product uses the Vicarius text wordmark and is labeled as a finance prototype. The repository, storage keys and existing workflow identifiers retain their original values.

- `src/signal.css` provides the graphite navigation, cool-white surfaces, cobalt actions, semantic alerts and responsive layouts.
- `src/SignalIcon.tsx` contains the original 24-unit SVG icon family. Each icon accepts a size and an optional accessible label. Icons next to text are decorative.
- `src/CaseWorkflow.tsx` reads existing case, mail, verification and closure records. Missing events remain pending. Historic replies can precede the case's first recorded outbound message.
- The overview uses the same prioritized case records as the operations workspace. Changing the selected row updates its workflow and customer panel. The seven-day chart uses the existing dated forecast in its native currency.
- Core actions, form controls, tables and statuses reuse existing shared components. Small screens keep the overview's next actions visible and allow wider detailed tables to scroll within their own panel.

Visual QA compares the baseline and updated application across overview, operations, work queue, customer and case detail, management, forecast, insights, disputes, bank approval, assistant, settings, and test scenarios, including tablet and mobile viewports.
