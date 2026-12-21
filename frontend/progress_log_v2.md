## 2026-12-21 15:33:21 (Asia/Bangkok, UTC+7)

### ชื่อไฟล์ Quotation PDF: เพิ่ม Quotation No. ไว้หน้าสุด

**คำสั่ง:** ตอน Export PDF ของใบ Quotation ให้ชื่อไฟล์ขึ้นต้นด้วย Quotation No. เช่น `QTM202112001 - ชื่อเรื่อง - job description`

**การเปลี่ยนแปลงทั้งหมด (ไฟล์เดียว: `src/utils/generateQuotationPDF.ts` ท้ายฟังก์ชัน `generateQuotationPDF` ก่อน `pdf.save`):**
- เพิ่ม `fileNamePrefix`: ถ้า `data.quotationNo` มีค่า (หลัง trim) จะเป็น `"<เลขที่> - "` ถ้าไม่มีจะเป็นค่าว่าง ชื่อไฟล์จึงเหมือนเดิม ไม่มี " - " ห้อยข้างหน้า
- ชื่อไฟล์เปลี่ยนจาก ` - .pdf` เป็น ` - .pdf`
- เพิ่มคอมเมนต์ 1 บรรทัด
- ส่วนอื่นของชื่อไฟล์เหมือนเดิม: ชื่อเรื่องคือ Vessel หรือ Project หรือ Customer ตามลำดับ (`getQuotationJobName`) และ Job Description ที่ขึ้นบรรทัดใหม่ถูกแทนด้วยช่องว่าง
- มีผลทั้งปุ่ม Export PDF ในหน้าแก้ไข และปุ่ม Quotation PDF ในหน้า List เพราะใช้ฟังก์ชันเดียวกัน
- เนื้อหาใน PDF ไม่เปลี่ยน เปลี่ยนแค่ชื่อไฟล์
- ไฟล์ยังเป็น CRLF ทั้งไฟล์ (1772 บรรทัด จากเดิม 1769 เพิ่ม 3 บรรทัด)
- **ไม่ได้แตะ:** ไฟล์อื่น, backend, database, git, dev server

**การตรวจสอบที่ทำจริง:**
- test ชั่วคราวผ่าน mock jsPDF (ลบแล้ว ตรวจแล้วว่าไม่มีไฟล์ `zz_` เหลือ):
  - เลขที่ QTM202112001, vessel "M/Y Sea Breeze", job "Impeller" ขึ้นบรรทัดใหม่ "replacement" ได้ชื่อ `QTM202112001 - M/Y Sea Breeze - Impeller replacement.pdf`
  - ไม่มีเลขที่ ได้ชื่อ `Discover Sailing Asia - Job.pdf` เหมือนเดิม
- `npx tsc -p tsconfig.app.json --noEmit`: exit 0
- `npx vitest run`: ผ่าน 197 ไม่ผ่าน 2 เป็นสองตัวเดิมเรื่อง Labor/Labour (รวมเทสต์ชื่อไฟล์เดิมที่บรรทัด 1435-1436 ซึ่งยังผ่าน)

**สิ่งที่ยังไม่ได้ตรวจ:** ยังไม่ได้ดาวน์โหลดจริงผ่าน browser

**ปัญหาที่พบนอกคำสั่ง (รายงานเท่านั้น ไม่ได้แก้):**
- ถ้าชื่อเรื่องมีตัว `/` เช่น "M/Y Sea Breeze" browser มักแทนด้วยอักขระอื่นตอนบันทึก เช่น `_` ชื่อไฟล์จริงจึงอาจไม่ตรงทุกตัวอักษร เป็นพฤติกรรมเดิมที่มีก่อนการแก้นี้แล้ว

## 2026-12-21 09:25:52 (Asia/Bangkok, UTC+7)

### ปุ่ม C&P PDF ในหน้า Quotation List: เปลี่ยนให้ใช้เดือนจาก Issue Date เท่านั้น

**คำสั่ง:** ให้ Cost & Profit ใช้วันที่ตาม Issue Date เท่านั้น ของเดิมเป็นอย่างไรให้คงไว้อย่างนั้น ห้ามเปลี่ยนเด็ดขาด

**การเปลี่ยนแปลงทั้งหมด (ไฟล์เดียว: `src/utils/savedQuotationExports.ts` ซึ่งเป็นไฟล์ที่ผมสร้างในรายงานฉบับก่อนหน้า):**
1. `costProfitMonthFor`: เดิมใช้ `accepted_at` สำหรับ Accepted และ `sent_at` สำหรับ Sent ตอนนี้ใช้ `issue_date.slice(0, 7)` อย่างเดียวทุกสถานะ แบบเดียวกับ `getCostProfitHref` ของลิงก์ Cost & Profit เดิม รับ parameter แค่ `{ issue_date }` และคอมเมนต์ 1 บรรทัดเปลี่ยนตาม
2. ลบฟังก์ชัน `bangkokMonthOf` ซึ่งไม่มีที่ใช้แล้ว (ผมเพิ่มเองในรายงานฉบับก่อนหน้า ไม่ใช่โค้ดเดิมของโปรเจกต์)
- ไฟล์ยังเป็น CRLF
- **ไม่ได้แตะ:** ลิงก์ Cost & Profit เดิม, หน้า Cost & Profit, `generateCostProfitPDF.ts`, `QuotationList.tsx`, `QuotationList.css`, `App.tsx`, backend, database, git, dev server

**การตรวจสอบที่ทำจริง:**
- test ชั่วคราว (ลบแล้ว ตรวจแล้วว่าไม่มีไฟล์ `zz_` เหลือ):
  - Accepted ที่ accepted_at เดือน 4 และ issue เดือน 3 ได้ 2026-03
  - Sent ที่ sent_at เดือน 4 และ issue เดือน 3 ได้ 2026-03
  - draft ได้ 2026-02
  - ไม่มี issue date ได้ null
  - `getCostProfit` ถูกเรียกด้วย ("2026-03", ทุกสถานะ)
- `npx tsc -p tsconfig.app.json --noEmit`: exit 0
- `npx eslint src/utils/savedQuotationExports.ts`: exit 0
- `npx vitest run`: ผ่าน 197 ไม่ผ่าน 2 เป็นสองตัวเดิมเรื่อง Labor/Labour ที่ไม่ผ่านมาก่อนแล้ว

**ผลที่ต้องรู้ (ไม่ได้แก้ เพราะคำสั่งห้ามเปลี่ยนของเดิม):**
- รายงาน Cost & Profit ใน backend (`cost-profit.service.ts`) ยังจัดใบเข้าเดือนตามวันที่ Accept หรือ Sent ใบที่ Accept หรือ Sent คนละเดือนกับ Issue Date จะไม่อยู่ในรายงานเดือนของ Issue Date ปุ่ม C&P PDF จะขึ้น "Quotation not found in the Cost & Profit report for <เดือน>." ซึ่งเป็นพฤติกรรมเดียวกับลิงก์ Cost & Profit เดิมที่หาใบนั้นไม่เจอ

**สิ่งที่ยังไม่ได้ตรวจ:** ยังไม่ได้กดปุ่มจริงกับข้อมูลจริง

## 2026-12-21 09:21:10 (Asia/Bangkok, UTC+7)

### เพิ่มปุ่มดาวน์โหลด Quotation PDF และ Cost & Profit PDF รายใบ ในหน้า Quotation List

**คำสั่ง (ยืนยันกับผู้ใช้แล้ว):** ออก PDF ของแต่ละใบได้จากหน้า Quotation List โดยไม่ต้องเข้าหน้าของมัน
1. Quotation PDF ตัวเดียวกับปุ่ม Export PDF ในหน้าแก้ไข
2. Cost & Profit PDF ตัวเดียวกับปุ่ม PDF ในหน้า Cost & Profit ใช้เรท **Quoted**
3. แสดงกับใบ **ทุกสถานะ**

**การเปลี่ยนแปลงทั้งหมด:**
1. **ไฟล์ใหม่ `src/utils/savedQuotationExports.ts`** (CRLF)
   - `buildSavedQuotationPdfData(data, issuerName)`: แปลงข้อมูลจาก `api.getQuotation(id)` เป็น `QuotationData` ด้วย logic เดียวกับ `App.tsx` ตอนเปิดใบเพื่อแก้ไข (บรรทัด 435-578), `ctlItemsForPdf` (370-406), `validUntil` (413-428) และ `buildQuotationPayload` (999-1081)
   - `exportSavedQuotationPDF(id)`: ใช้ชื่อผู้ออกเอกสารจาก `api.getCurrentUser()` ตรวจช่องที่ต้องมีชุดเดียวกับหน้าแก้ไข (Company, Quotation Date, Customer, Job Description, อย่างน้อย 1 Part หรือ Labor) แล้วเรียก `generateQuotationPDF` ตัวเดิม
   - `costProfitMonthFor(quotation)`: หาเดือนด้วยกฎเดียวกับ backend (`cost-profit.service.ts`): Accepted ใช้ `accepted_at`, Sent ใช้ `sent_at` (แปลงเป็นเดือนตามเวลากรุงเทพ) สถานะอื่น หรือกรณีไม่มีวันที่ ใช้ `issue_date`
   - `exportSavedCostProfitPDF(id)`: ดึง `api.getCostProfit(month, ทุกสถานะ)` หาใบตาม id แล้วเรียก `generateCostProfitPDF(q, 'quoted')` ตัวเดิม ถ้าไม่พบจะแจ้งข้อผิดพลาด
   - มี `eslint-disable @typescript-eslint/no-explicit-any` ที่หัวไฟล์ เพราะข้อมูลจาก API ไม่มี type (App.tsx ใช้ `any` แบบเดียวกัน)
   - คัดลอกตารางราคาน้ำมันตามสถานที่จาก `CTL_LOCATIONS` ใน App.tsx มาเป็น `CTL_LOCATION_FUEL_PRICES` ค่าตรงกันทุกสถานที่ ใช้เฉพาะกรณีแถว gasoline ที่บันทึกไว้ไม่มีเรท
2. **`src/pages/QuotationList.tsx`**
   - import `exportSavedCostProfitPDF` และ `exportSavedQuotationPDF`
   - state ใหม่ `pdfExport` (ใบและชนิดที่กำลังสร้าง) และ `pdfExportError`
   - ฟังก์ชันใหม่ `handlePdfExport(quotation, kind)`
   - แถบแดงใหม่ "PDF export: <เลขที่ใบ>: <ข้อความ>"
   - คอลัมน์ Actions เพิ่มปุ่ม "Quotation PDF" (ทุกคน ทุกสถานะ) และ "C&P PDF" (เฉพาะผู้มีสิทธิ์ `sales.reports.read` เงื่อนไขเดียวกับปุ่ม Cost & Profit เดิม) ระหว่างสร้างขึ้น "Exporting…" และกดปุ่ม PDF อื่นไม่ได้จนกว่าจะเสร็จ
3. **`src/pages/QuotationList.css`** เพิ่ม `.qt-list .quotation-action-pdf` (กินคอลัมน์ 1-2), `.qt-list .quotation-action-cp-pdf` (คอลัมน์ 3) และสไตล์ตอน disabled ปุ่มจึงเป็น 2 แถว: View | Revise | Cost & Profit แล้วตามด้วย Quotation PDF | C&P PDF
- **ไม่ได้แตะ:** `App.tsx`, `generateQuotationPDF.ts`, `generateCostProfitPDF.ts`, backend, database, git, dev server

**การตรวจสอบที่ทำจริง:**
- เทียบโค้ดแปลง stock lines และ external groups กับ `App.tsx` ด้วย diff ที่ตัดช่องว่างออก: ต่างกันแค่การตัดบรรทัด logic ตรงกัน ส่วน CTL คัดลอกมาจากบรรทัด 370-406 และ 533-575
- test ชั่วคราวผ่าน mock jsPDF และ API (ลบแล้ว ตรวจแล้วว่าไม่มีไฟล์ `zz_` เหลือ):
  - ใบตัวอย่างได้ `missing=[]`, discount 18, note เป็นค่าที่บันทึกไว้, validUntil 2026-04-13
  - gasoline ที่ Chalong 2 วันได้ 1000 (ราคา 1070 รวม VAT), labour ที่ override 4800
  - PDF มีรายการ, Shipping, "Estimated delivery time is 3 - 5 Days.", ชุด CTL และชื่อผู้ออก ชื่อไฟล์ "M/Y Sea Breeze - New Replacement Impeller.pdf"
  - ไม่มี Job Description: ขึ้น "Cannot export until required fields are complete: Job Description"
  - กฎเดือน: accepted_at 2026-03-31T18:30Z ได้ 2026-04 (ข้ามเดือนตามเวลากรุงเทพ), sent ได้ 2026-04, sent ที่ไม่มี sent_at ได้ 2026-03 (issue date), draft ได้ 2026-02
  - `getCostProfit` ถูกเรียกด้วย ("2026-04", ทุกสถานะ) ถ้าไม่พบใบจะขึ้นข้อความแจ้ง
- `npx tsc -p tsconfig.app.json --noEmit`: ผ่าน (exit 0)
- `npx vitest run`: ผ่าน 197 ไม่ผ่าน 2 เป็น 2 ตัวเดิมเรื่อง Labor/Labour ที่ไม่ผ่านมาก่อนแล้ว
- `npx eslint` ไฟล์ใหม่ไม่มี error ส่วน `QuotationList.tsx` มี 1 error (`react-hooks/set-state-in-effect` ที่ `useEffect` โหลดรายการเดิม บรรทัด 258 เลื่อนจากเดิมเพราะมีโค้ดเพิ่มด้านบน) มีมาก่อนแล้ว ไม่ได้แก้

**สิ่งที่ยังไม่ได้ตรวจ:**
- ยังไม่ได้กดปุ่มจริงในเว็บกับข้อมูลจริง เพราะไม่ได้แตะ dev server และฐานข้อมูลจริง และกฎห้ามใช้ browser แบบ screenshot
- ยังไม่ได้เทียบไฟล์ PDF จากหน้า List กับไฟล์จากหน้าแก้ไขของใบเดียวกันแบบทีละไบต์ ที่ยืนยันได้คือใช้ logic แปลงข้อมูลเดียวกันและตัวสร้าง PDF ตัวเดียวกัน
- เส้นทางสร้าง Cost & Profit PDF สำเร็จ (ส่งเข้า `generateCostProfitPDF`) ทดสอบด้วย mock แค่กรณีไม่พบใบ แต่ตัวสร้าง PDF เป็นตัวเดียวกับที่หน้า Cost & Profit ใช้อยู่แล้ว

**ความเสี่ยงที่ควรรู้:**
- โค้ดแปลงข้อมูลซ้ำกับ `App.tsx` ถ้าวันหน้าแก้วิธีโหลดหรือคำนวณใน App.tsx ต้องแก้ `savedQuotationExports.ts` ตามด้วย ไม่เช่นนั้น PDF จากหน้า List จะไม่ตรงกับหน้าแก้ไข

**ปัญหาที่พบนอกคำสั่ง (รายงานเท่านั้น ไม่ได้แก้):**
- ปุ่มลิงก์ Cost & Profit เดิมในหน้า List (`getCostProfitHref` ใน `QuotationList.tsx`) ส่งเดือนจาก **issue date** แต่รายงาน Cost & Profit จัดเดือนตามวันที่ Accept หรือ Sent ใบที่ Accept หรือ Sent คนละเดือนกับวันออกใบจึงอาจไม่พบเมื่อกดลิงก์นั้น
- `useEffect` โหลดรายการใน `QuotationList.tsx` ติด eslint `react-hooks/set-state-in-effect` (มีมาก่อน)
- backend `findAllList` มี `LIMIT 200` หน้า List จึงแสดงได้สูงสุด 200 ใบ (รายงานไว้แล้วครั้งก่อน)

## 2026-12-21 09:12:19 (Asia/Bangkok, UTC+7)

### Quotation List "Export PDF" (list-level reports): built by misunderstanding, then fully reverted

**What happened:** the user asked to get the Quotation PDF and the Cost & Profit PDF from the Quotation List page. I misunderstood this as two list-level summary reports (one table of all filtered quotations) and built them. The user clarified that they want each quotation's own Quotation PDF and Cost & Profit PDF, downloadable from its row without opening its page. Per the standing rule (anything not ordered must be restored), all of the list-report work was reverted on the user's instruction.

**Changes that were made and then reverted (net change in the project: none):**
1. `src/utils/generateQuotationListReports.ts`: new file (list-level Quotation Report and Cost & Profit Report PDF builders). **Deleted.**
2. `src/pages/QuotationList.tsx`: 4 edits (report-builder import; 3 state hooks `exportMenuOpen`/`exporting`/`exportError`; `canExportCostProfit`, outside-click `useEffect` and `handleExport`; an "Export PDF ▾" menu wrapped with the result count in a new `quotation-list-toolbar-right` div, plus an `exportError` alert). **All 4 reverted** with exact reverse edits.
3. `src/pages/QuotationList.css`: appended styles `.quotation-list-toolbar-right`, `.quotation-export`, `.quotation-export-menu`. **Removed.** The first removal left a stray `CRLF . CRLF` (5 bytes) at the end of the file. I removed it, so the file again ends with `}` CRLF, matching the `od` dump taken before the append. 22265 bytes, CRLF.
4. Temporary test files `src/utils/zz_scratch_*.test.ts` were created and deleted in the same command each time. None remain (checked).
5. Test PDFs were written only to the session scratchpad, outside the project.

**Verification of the revert (actually run):**
- `QuotationList.tsx`: 734 lines (same as the original read), CRLF. The edited regions (imports at lines 1-4, state near line 158, `selectedCompanyName` near line 324, toolbar/result count near lines 495-503) read identically to the original content I read before editing. A grep for every identifier I added (`exportMenu`, `exporting`, `exportError`, `ListReport`, `toolbar-right`, `quotation-export`) finds nothing in the .tsx or .css.
- `npx tsc -p tsconfig.app.json --noEmit`: exit 0 after the revert.
- **Not verifiable byte-for-byte:** I had no pre-edit backup of `QuotationList.tsx`/`QuotationList.css`, and git was not used (per instruction). The checks above are by content and line count, not by hash.

**Untouched:** backend, database, git, dev servers, and the earlier Estimated Delivery changes (`estimatedDelivery.ts`, `generateQuotationPDF.ts`), which remain as reported below.

**Noticed outside the order (reported, NOT fixed):**
- `npx eslint src/pages/QuotationList.tsx` reports `react-hooks/set-state-in-effect` on the existing initial-load `useEffect` (`loadQuotations()` at line ~240). This already existed and is not from my edits.
- The backend list query (`ems-backend/.../quotations.service.ts` `findAllList`) has `LIMIT 200`, so the Quotation List never shows more than 200 quotations.

**Next (awaiting the user's confirmation, nothing started):** per-row buttons on the Quotation List to download that quotation's own Quotation PDF and Cost & Profit PDF.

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
