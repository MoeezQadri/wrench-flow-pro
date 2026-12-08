# Make parts entry reliable everywhere

## What will change

### 1. Make Add Part save reliably
- Require only the part name; keep price, cost and quantity non-negative.
- Make description optional and use the part name when it is blank.
- Make vendor optional, load vendors when the dialog opens, and offer **Add new vendor** inside the picker.
- Select a newly added vendor automatically.
- Make dialog submission work across browsers and show a clear error summary instead of failing silently.

### 2. Fix part selection on work orders and invoices
- Show every inventory part, including **0 in stock**, instead of hiding depleted parts.
- Clearly label zero-stock parts and allow them to be billed without making stock negative.
- Allow custom parts without a vendor and automatically select newly created vendors.
- Adjust the search picker so it remains usable inside dialogs on touch and mobile devices.

### 3. Make Assign to work order create real lines
- When a part is assigned from the Parts screen, create the actual invoice/work-order line with its quantity, selling price and purchase cost—not just an invoice ID on the part.
- Use one shared assignment path for both assignment dialogs so the line, stock and part-to-work-order link stay consistent.
- Prevent duplicate lines on repeated clicks and keep the existing rule that invoice-stage records cannot receive part changes.
- Preserve organization isolation and let the existing database organization triggers remain authoritative.

### 4. Fix purchase bill creation
- Use valid UUIDs end-to-end for new parts and expenses.
- Use the ID of the part actually saved when linking its purchase bill, so bills cannot point to a different or invalid part.
- Avoid duplicate bills on retries; vendor-less purchases remain allowed and retain their cost.

## Safety checks
- Add focused tests for optional description/vendor, zero-stock visibility, valid part-to-bill linking, and real work-order line creation without duplicate stock movement.
- Run the existing invoice status/calculation tests and the targeted new tests.
- Verify Add Part, Add Item, new-vendor selection and Assign to work order in the running app where a usable test session is available; otherwise report exactly which screen flows remain unverified.
- No historical parts, bills, stock quantities or work orders will be changed as part of this work.
