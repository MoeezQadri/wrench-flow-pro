- [x] Add estimate and declined invoice statuses with database support
- [x] Create, edit, convert, and decline estimate documents
- [x] Exclude estimates and declined documents from financial totals and dashboard metrics
- [x] Show estimate/declined status badges and report counts
- [x] Finish invoice detail print/share actions and validate build
- [x] Add purchase cost to inventory parts and unpaid vendor expenses
- [x] Carry part cost snapshots into invoice items and avoid duplicate custom parts
- [x] Show part cost, price, margin, COGS, and gross-profit reporting
- [x] Validate build and relevant user flows- [x] Invoice payments: overpayment via change dialog (full amount as revenue), Close with discount for underpayment, status saved immediately

## Reliable parts entry
- [x] Make Add Part validation, submission, vendor loading, and error reporting reliable
- [x] Show zero-stock parts and allow vendor-less custom parts on work orders
- [x] Create real work-order lines through one consistent part-assignment path
- [x] Link purchase bills to the saved part with valid UUIDs and no duplicates
- [x] Run focused tests and verify the main parts flows

## Expense work-order selection
- [x] Check saved expense counts and full-list loading
- [x] Refresh work orders when Add Expense opens and replace the dropdown with search
- [x] Run focused checks; signed-in screen verification unavailable because no session can be supplied
