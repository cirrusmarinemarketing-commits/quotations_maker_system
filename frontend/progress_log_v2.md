## 2026-12-19 16:24:20 (Asia/Bangkok, UTC+7)

### Estimated Delivery in PDF: dropdown units + italic (follow-up to the report below)

**Request:** the exported PDF should show Estimated Delivery like the user's sample image ("Shipping Cost is included. Estimated delivery time is 3 - 5 Workdays", red italic), in the Items set only, not in the CTL set.

**What I found first (no change):** I rendered through the project's jsPDF test mock. After the previous fix, the line was already drawn only in the Items set, under "Items Total:", red and centered. It was not drawn in the CTL set. The only differences from the image were the unit wording and that the text was not italic.

**User decisions (via question):**
- Unit: use the External Parts dropdown wording, capitalized: Days / Weeks / Months / Years (a value of 1 is singular: Day / Week / Month / Year). No days/weeks conversion anymore.
- Italic: yes.
- Trailing period: not selected, so it is kept.
- Several External Source groups: lowest Min to highest Max (compared in days). Same unit -> "3 - 10 Days". Different units -> "3 Days - 3 Weeks".

**Every change made:**
1. `src/utils/estimatedDelivery.ts`
   - Removed `WEEK_THRESHOLD_DAYS` (no longer used).
   - Added `UNIT_LABELS` (singular/plural dropdown wording) with a one-line comment, and a private `formatUnit` helper.
   - `EstimatedDeliveryResult` changed to `{ minDays, maxDays, text }`. The removed fields (`averageDays`, `minValue`, `maxValue`, `unit`) were not read anywhere; only `.text` is used, in `generateQuotationPDF.ts`.
   - `calculateEstimatedDelivery` rewritten to the rules above. One group shows exactly what was entered, e.g. "3 - 5 Days", "2 Weeks", "1 - 2 Months". If Min equals Max it shows a single value.
   - Removed the private helper `convertDeliveryToDayRange` and the old avg/max days/weeks logic. Both were added or kept by the previous report and are replaced by the new rule.
   - `parseEstimatedDelivery` and `convertDeliveryToDays` are unchanged.
   - File kept as CRLF, with no trailing newline (same as the original).
2. `src/utils/generateQuotationPDF.ts` - in `drawShippingInfo`, line 957 and line 985: `setFont(PDF_LAYOUT.typography.note)` -> `setFont(PDF_LAYOUT.typography.note, false, true)` (italic). Nothing else in the logic was changed.
3. **Unintended side effect, restored:** I edited the lines with Git Bash `sed -i`, which converted all 1769 line endings of `generateQuotationPDF.ts` from CRLF to LF. I converted them back to CRLF right away (now 1769 CRLF, 0 bare LF, no BOM, as before). I had no byte-for-byte backup of this file and did not use git (per instruction), so I could not do a hash comparison against the original. The line count and the all-CRLF state match what `file` reported before the edit.

**Not changed:** the CTL set (it never calls `drawShippingInfo`), the form, `App.tsx`, backend, database, git, dev servers.

**Verification I actually ran:**
- Node script against the real `calculateEstimatedDelivery` (16/16 PASS): "3-5 days" -> 3 - 5 Days; "2 weeks" -> 2 Weeks; "1 weeks" -> 1 Week; "1 days" -> 1 Day; "1-2 months" -> 1 - 2 Months; "1 years" -> 1 Year; "2–4 weeks" -> 2 - 4 Weeks; "2-2 weeks" -> 2 Weeks; "4-2 weeks" -> null; "" -> null; ["","abc"] -> null; ["3-5 days","7-10 days"] -> 3 - 10 Days; ["3-5 days","2-3 weeks"] -> 3 Days - 3 Weeks; ["2 weeks","6 weeks"] -> 2 - 6 Weeks; ["1 days","2 months"] -> 1 Day - 2 Months; ["","3-5 days"] -> 3 - 5 Days.
- Temporary vitest file using the project's jsPDF mock (deleted afterwards; I checked that no `zz_` file remains). Items + 2 groups (3-5 days, 2-3 weeks) + 1 CTL row: page 1 (Items) draws "Shipping Cost is included. Estimated delivery time is 3 Days - 3 Weeks." with font style `italic`, after "Items Total:". Page 2 (CTL) has no delivery line.
- `npx tsc -p tsconfig.app.json --noEmit`: exit 0.
- `npx vitest run`: 197 passed, 2 failed. These are the same 2 failures that already existed (see the report below).
- `npx eslint` on both files: `estimatedDelivery.ts` is clean. `generateQuotationPDF.ts` has 7 errors on lines 59-62, 257, 271 (`no-explicit-any`) and 1731 (`no-useless-assignment`). These are not lines I edited (I only edited 957 and 985), so they already existed. I reported them and did not fix them.

**Not verified:**
- I did not export a real PDF from the running app or open a PDF file. The browser preview may need a reload to pick up the change.
- Exact visual match to the sample image (font, spacing, the blank row above the line) was not checked. That would need a visual check, which the standing rules exclude.

**Problems noticed outside this order (reported, NOT fixed):**
- The 7 pre-existing eslint errors in `generateQuotationPDF.ts` listed above.
- The 2 pre-existing failing tests in `quotationPdfConfig.test.ts` (Labor vs Labour).

## 2026-12-19 16:12:57 (Asia/Bangkok, UTC+7)

### Fix: Estimated Delivery (External Source) missing from the exported PDF

**Scope:** frontend only (`quotations/frontend`), as ordered. No backend, no database, no git.

**Root cause (confirmed by running the code):**
- `src/components/ExternalPartForm.tsx` (lines 934-939) saves Estimated Delivery as `"N unit"` (Min only) or `"N-M unit"` (Min and Max), e.g. `"2-4 weeks"`.
- `src/utils/estimatedDelivery.ts` `parseEstimatedDelivery` used the regex `^(\d+)\s+(days?|weeks?|months?|years?)$`, which only accepts a single number. A range returned `null`.
- `drawShippingInfo` in `src/utils/generateQuotationPDF.ts` (lines 952-953) returns early when `calculateEstimatedDelivery` is `null`, so the whole line "Shipping Cost is included. Estimated delivery time is ..." disappeared from the PDF.
- Before the fix (tested by me): `"2 weeks"` -> "2 weeks"; `"2-4 weeks"`, `"3-5 days"`, `"1-2 months"` -> null (nothing printed).
- Saving and loading are fine (`src/App.tsx:495` maps `estimated_delivery` into `estimatedDelivery`). Not touched.

**Display rule chosen by the user:** show a min-max range (option "แสดงช่วง min-max").

**Every change made (one file only: `src/utils/estimatedDelivery.ts`):**
1. `parseEstimatedDelivery`: regex changed to `^(\d+)(?:\s*[-–]\s*(\d+))?\s+(days?|weeks?|months?|years?)$` (accepts `-` or `–`). Return type gains `maxAmount` (equals `amount` when there is no range). Rejects a range whose max is smaller than its min. Unit group index changed from `match[2]` to `match[3]`. One-line comment added.
2. New non-exported helper `convertDeliveryToDayRange(value)` returns `{ minDays, maxDays }`.
3. `calculateEstimatedDelivery`: new branch at the top. If any group has a real range (max > min), the text is the lowest min to the highest max across all groups. The unit rule is unchanged (max < 14 days -> days, otherwise weeks, rounded up). If min equals max after rounding, it shows a single value. `averageDays` in that branch is the mean of each group's midpoint (the field is not read anywhere else). One-line comment added.
4. When no group has a range, the original code path runs unchanged (single value -> "N unit"; several groups -> "avg - max unit").
- `convertDeliveryToDays` is unchanged (still returns the min in days).
- No other file was edited. `generateQuotationPDF.ts`, the form, `App.tsx` and the backend were not touched.

**Verification I actually ran:**
- Node script calling the real `calculateEstimatedDelivery` (all PASS): `"2 weeks"` -> 2 weeks; `"5 days"` -> 5 days; `"2-4 weeks"` -> 2 - 4 weeks; `"3-5 days"` -> 3 - 5 days; `"1-2 months"` -> 5 - 9 weeks; `"2–4 weeks"` -> 2 - 4 weeks; `"4-2 weeks"` -> null; `""` -> null; [`"2 weeks"`,`"6 weeks"`] -> 4 - 6 weeks (unchanged behavior); [`"3 days"`,`"5 days"`] -> 4 - 5 days (unchanged); [`"2-4 weeks"`,`"6 weeks"`] -> 2 - 6 weeks; [`"1-3 days"`,`"2-4 weeks"`] -> 1 - 4 weeks; `"2-2 weeks"` -> 2 weeks.
- `npx tsc -p tsconfig.app.json --noEmit`: exit 0.
- `npx eslint src/utils/estimatedDelivery.ts`: exit 0.
- `npx vitest run`: 197 passed, 2 failed. I put the original file back temporarily and got the same 2 failures, then restored my version. So the failures existed before this change.

**Problems noticed outside this order (reported, NOT fixed):**
- `src/utils/quotationPdfConfig.test.ts` > "CTL_ITEM_DEFS labor row label": 2 tests expect "Labor Cost Estimation" but the config has "Labour Cost Estimation". This was already failing before this change.
- A saved range in months/years is shown in weeks in the PDF (e.g. "1-2 months" -> "5 - 9 weeks"). This follows the existing days/weeks conversion rule; I did not change that rule.

**Not verified:**
- I did not export a real PDF through the browser UI. Per the standing rules I did not use a screenshot-based browser, and I did not start or restart the user's dev servers. The PDF path was checked by reading the code (`drawShippingInfo` only reads `delivery.text`), not by opening a generated PDF.
- I did not check the backend or the database (the order said saving already works).

**Conflict note:** this file starts with its own title header. Per the standing rule, this report is inserted at the very beginning of the file, above that header. Existing content is unchanged.

# Quotation flow fixes — progress log

Task: New Quotation flow fixes and Parts form redesign
Project: quotations/frontend with narrowly scoped ms-backend persistence support
Timezone: Asia/Bangkok (UTC+7)

## Task activity

### Initial review — 2026-12-02 09:41:16 +07:00
- Confirmed the frontend working tree already contains the independent item 2, item 3, and item 5 changes from the preceding work; preserved those edits.
- Confirmed the backend has unrelated pre-existing dirty artifacts (payroll controller, generated dist files, local guide/report, and local storage data). These will not be modified or reverted.
- Confirmed item 1 blockers: frontend save validation requires clientId; Backend create and eplace service methods require a UUID clientId; CreateQuotationDto.customerName is optional; and the sales.quotations entity has no customer-name field.
- Confirmed the current database entity marks client_id, project_id, and essel_id nullable. Existing alidateVesselProjectPair enforces project-without-vessel rejection and vessel/project association checks; it will remain unchanged.
- Confirmed item 4's required impeccable skill is not available in this environment. Per task restriction, no Parts redesign or substitute styling work will be performed.

### Item 1 — exact planned changes, recorded before editing
- Frontend src/App.tsx: require trimmed customer-name text instead of clientId; on quotation edit, restore the saved standalone customer name when no linked Client object exists. Preserve optional clientId, Vessel/Project controls, filtering, auto-fill, and editability.
- Frontend src/pages/QuotationView.tsx: display the persisted quotation customer name as fallback when no Client relation is present.
- Backend CreateQuotationDto: make customerName required and non-empty; keep clientId optional.
- Backend Quotation entity and a new additive migration: add nullable sales.quotations.customer_name; do not backfill or update existing quotation rows. Migration rollback removes only this added column. Migration will not be executed against a database as part of this task.
- Backend quotation service: accept null/missing clientId in create and replace; persist trimmed customerName; expose it in list responses with fallback to the linked Client name for legacy rows; copy it to revisions while retaining the legacy Client-name fallback. Keep company validation, quotation calculations, and alidateVesselProjectPair intact.
- Add focused backend tests first for standalone customer persistence and validation, then implement the changes and run relevant tests/checks.

### Prior item work already present at start of this continuation
- Item 2: company loading waits for authenticated EMS session; the first-open race was corrected rather than masked with polling.
- Item 3: Details refresh only reloads companies, vessels, and projects and preserves entered form selections/state; Navy/Sky outline control is scoped to Details.
- Item 5: PDF issuer name is obtained from authenticated /auth/me 
ame field and rendered in the existing issuer area. The prior focused test, frontend test suite, and production build passed. No numeric PDF content or Cost & Profit PDF was changed.
- Item 4 observation only: empty-row Selling renders ฿-0.00 because the existing selling-price calculation/formatting can produce JavaScript negative zero; Total separately formats zero as ฿0.00. This is an existing formatting quirk and will not be changed.

## Implementation and verification — 2026-12-02 09:48:27 +07:00 (Asia/Bangkok)

### Item 1 — Customer name is the required customer link
**Found:** Frontend validation required `clientId`; Backend `create()` and `replace()` required a valid Client UUID; `CreateQuotationDto.customerName` was optional; and the quotation entity/schema had no persisted customer-name field. Database entity mappings already allowed `client_id`, `project_id`, and `vessel_id` to be NULL. Existing `validateVesselProjectPair()` already rejects a project without a vessel and rejects a project belonging to another vessel.

**Changed:**
- `quotations/frontend/src/App.tsx`: saving now requires trimmed `customerName`, not `clientId`; quotation edit restores the standalone saved name if there is no linked Client object. The payload still sends `clientId` only when selected. Existing Vessel/Project filtering, project-to-customer auto-fill, and editable customer field were left intact.
- `quotations/frontend/src/pages/QuotationView.tsx`: uses stored quotation customer name if the Client relation is absent.
- `ems-backend/apps/ems-api/src/modules/sales/quotations/dto/create-quotation.dto.ts`: `customerName` is now required (`IsString`, `IsNotEmpty`); `clientId` remains optional.
- `ems-backend/apps/ems-api/src/modules/sales/quotations/dto/update-quotation.dto.ts`: optional PATCH customer name rejects empty values.
- `ems-backend/apps/ems-api/src/modules/sales/quotations/entities/quotation.entity.ts`: maps nullable `customer_name`.
- `ems-backend/apps/ems-api/src/database/migrations/1796179324000-QuotationCustomerName.ts`: adds one nullable `text` column `sales.quotations.customer_name`; down migration drops only that column. It performs no backfill and updates no existing quotation rows. **Migration was not executed**, so deployed database state was not changed.
- `ems-backend/apps/ems-api/src/modules/sales/quotations/quotations.service.ts`: create and full replacement accept an omitted Client link, reject malformed Client IDs when supplied, persist the trimmed required customer name, and keep existing company validation and vessel/project pair validation. List output prefers stored customer name and falls back to joined Client name for old quotations. Revisions copy the stored name and use the prior linked Client name as a fallback for legacy rows. Partial update trims and rejects a supplied blank customer name.
- `ems-backend/apps/ems-api/src/modules/sales/quotations/quotations.service.spec.ts`: tests standalone create/replace persistence, blank-name rejection, revision copying, and retains vessel/project pair tests.

**Left alone:** quotation calculations, pricing, allocation code, line/group/part handling, existing quotation rows, company requirements, Vessel/Project UI behavior, and `validateVesselProjectPair()` implementation.

### Item 2 — Company list first-open loading
**Cause found:** the initial company fetch could run before the authenticated EMS session/token was ready; the failed one-time fetch was not reliably repeated on first page use. This was a request timing/lifecycle issue, not a data or permission change.
**Changed in existing `src/App.tsx` edits:** the fetch is gated on EMS mode and authenticated `loggedIn` state, and responds to login state instead of polling. No backend changes.

### Item 3 — Details-only refresh
**Changed in existing `src/App.tsx` and `src/index.css` edits:** a scoped Details refresh control reloads only companies, vessels and projects. Existing entered values/selections and unrelated form state are preserved; if a selected entity is absent from refreshed active choices, the current text remains visible. Styling uses the specified Navy/Sky outline tokens. No item, shipping, note, allocation or calculation state is reset.

### Item 4 — Parts redesign
**Not performed:** required `impeccable` skill was not present in the available skill catalog or local skill folders. The task explicitly prohibits substituting a different design approach. No Parts component, style, values, bindings, validation or calculation code was changed.
**Requested observation only:** an empty row's Selling cell can render `฿-0.00` while Total renders `฿0.00`. This is a negative-zero formatting quirk from the existing selling-price calculation/number formatting path; it was not changed.

### Item 5 — Issuer name in quotation PDF
**Found and changed in existing edits:** authenticated session endpoint `GET /api/v1/ems/auth/me` returns the logged-in user's `name`; the PDF export now passes this exact display-name field as `issuerName`, printed as plain text in the existing issuer/signature area. If no name is returned, export reports the missing name rather than inventing one. No backend changes, numeric content, PDF layout outside the issuer text, or Cost & Profit PDF changes.

### Verification performed
- Frontend pre-edit baseline `npm exec -- tsc -b`: passed with no errors.
- Frontend `npm test`: passed, 6 test files / 60 tests.
- Frontend `npm run build` (`tsc -b && vite build`): passed. Existing Vite warning: one minified JS chunk exceeds 500 kB.
- Backend focused test: `node -r ts-node/register --test apps/ems-api/src/modules/sales/quotations/quotations.service.spec.ts`: passed, 36 tests / 36 passed.
- Backend `npx tsc --noEmit -p tsconfig.json`: blocked by diagnostics in untouched modules: compensation authorization integration test, `job-parts` references to missing/mismatched warehouse/stock reservation/inventory APIs, and `user-access` DTO/entity test mismatches. No diagnostics referenced quotation files. A clean backend baseline was not captured immediately before these changes, so these are identified as unrelated by their source paths, not claimed as baseline-compared.
- `git diff --check`: completed without whitespace errors; Git emitted line-ending conversion warnings for existing working-copy files.
- No browser, screenshots, or visual checks were used, per instruction. No backend database migration or live API request was run.

### Scope notes and remaining items
- The migration is ready but must be applied in the deployment/database process before new customer names can persist in an actual database. No production deployment was performed.
- The project working trees contain unrelated dirty files (including backend leave/payroll changes, generated `dist` artifacts, local guide/report/storage data, and frontend prior edits). They were not reverted or edited by this task. Only the quotation source/test/migration files listed above were changed on Backend; only quotation UI and prior requested frontend files plus this progress log are task changes.
- Item 4 remains unimplemented pending availability of the specifically required `impeccable` skill.

### Verification detail addendum — 2026-12-02 09:49:21 +07:00 (Asia/Bangkok)
- The standalone `create()` test first ran RED and failed with HTTP 400 service exception `valid clientId is required`, confirming the old backend blocker before implementation.
- After the implementation and added replacement/revision/blank-name cases, focused quotation test result was 36 passed, 0 failed.
- Exact backend project typecheck diagnostic files/categories: `compensation.authorization.integration.spec.ts` (constructor arity); `job-parts.controller.ts` (missing warehouses service/entity modules); `job-parts.module.ts` (missing warehouses module); `job-parts.service.ts` (stock-reservation enum/service API and inventory view property mismatches); `user-access.service.spec.ts` (EmploymentType export and User properties profile/department/address/city/country/employmentType/startDate/employeeCode/externalSubject). No diagnostic points to any quotation source, DTO, migration or test file.
- At final review, additional unrelated dirty changes were present in compensation/leave/payroll modules. They were not edited or reverted. All pre-existing generated `dist`, local storage, guide, and backend audit artifacts were likewise left alone.
- Final whitespace checks for touched source paths showed no whitespace errors; line-ending warnings only. No database connection or migration command was used.
