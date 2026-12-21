<div align="center">
  <img src="frontend/src/assets/cirrus-logo-hd.png" alt="Cirrus Group" width="180" />

  <h1>Cirrus Quotations</h1>
  <p><strong>Quotations, from first detail to final approval.</strong></p>
  <p>Items, costs, revisions, PDF exports and Cost &amp; Profit reports — connected to the Cirrus EMS backend.</p>
  <p>
    <img src="https://img.shields.io/badge/React-19-102D40?style=flat-square&logo=react&logoColor=2DD4BF" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-6-102D40?style=flat-square&logo=typescript&logoColor=2DD4BF" alt="TypeScript 6" />
    <img src="https://img.shields.io/badge/Vite-8-102D40?style=flat-square&logo=vite&logoColor=2DD4BF" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-102D40?style=flat-square&logo=tailwindcss&logoColor=2DD4BF" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Vitest-5-102D40?style=flat-square&logo=vitest&logoColor=2DD4BF" alt="Vitest 5" />
  </p>
  <p><a href="#the-workspace">The workspace</a> · <a href="#getting-started">Getting started</a> · <a href="#project-guide">Project guide</a> · <a href="#ทำอะไรไปแล้วบ้าง">Change log</a></p>
</div>

---

## The workspace

Cirrus Quotations helps the sales team prepare, track and review marine quotations in one place — from selecting customers and vessels, pulling stock or supplier items, calculating discounts and VAT, to exporting quotation and Cost &amp; Profit PDFs. Authentication and permissions are governed by the Cirrus EMS backend.

| Area | What you'll find |
| --- | --- |
| **Quotation List** | Search, company/status/date filters, KPI summary cards, sorting (`Dates` / `Total`), pagination (`15 / 30 / 50`), status updates, revision shortcut, and direct PDF downloads |
| **Create &amp; Edit Quotation** | Stock item picker, external supplier part groups with exchange rates, CTL cost estimation, live VAT &amp; total summary, section jump bar, and validation checklist |
| **Quotation View &amp; Revisions** | Read-only quotation detail, notes &amp; financial summary, status control, and non-destructive Draft revision workflow |
| **Cost &amp; Profit Reports** | Monthly project-level Cost &amp; Profit report and dashboard, linked directly from each quotation row (gated by `sales.reports.read`) |

## Getting started

Install dependencies and start the frontend development server:

```bash
cd frontend
npm install
npm run dev
```

The Vite development server listens on port **5000** by default (`http://localhost:5000`). Sign in with a Cirrus EMS account or open the app via Cirrus EMS SSO.

### API configuration

Configure `frontend/.env` with the EMS backend and frontend URLs for your environment. Restart the development server after changing it.

```dotenv
VITE_API_MODE=ems
VITE_EMS_API_URL=https://api.cirrusgroupworkspace.com
VITE_EMS_FRONTEND_URL=https://cirrus-ems-frontend.vercel.app/
```

Vite exposes `VITE_` variables to browser code, so keep credentials and other secrets out of them. Legacy Express/PostgreSQL files remain in `backend/` strictly for rollback reference.

### Checks

```bash
cd frontend
npm run build
npm test
npm run lint
```

## Project guide

| Path | Purpose |
| --- | --- |
| `frontend/src/App.tsx` | Application shell, create/edit quotation workflow, and logout confirmation modal |
| `frontend/src/pages/` | Quotation list, quotation view, login screen, and Cost &amp; Profit report/dashboard |
| `frontend/src/components/` | Stock item picker, search controls, and external supplier part form |
| `frontend/src/services/` | EMS and legacy API clients, auth/SSO handling, stock and exchange-rate requests |
| `frontend/src/utils/` | Pricing, allocation, validation, and PDF generation helpers |
| `backend/` | Retired Express &amp; PostgreSQL backend kept for rollback |
| [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) | Detailed repository map and data-flow notes |
| [CUTOVER.md](CUTOVER.md) | EMS cutover history and rollback instructions |
| [backend/RETIRED.md](backend/RETIRED.md) | Legacy backend retirement notice |
| [AGENTS.md](AGENTS.md) | Project scope, conventions, and documentation instructions |

---

## ทำอะไรไปแล้วบ้าง

เพิ่มรายการพร้อมวันที่ไว้ด้านบนของบันทึกนี้ทุกครั้งที่มีการเปลี่ยนแปลง โดยระบุสิ่งที่เปลี่ยน ผลการตรวจสอบ และข้อจำกัดที่ยังค้าง

### 2026-12-21 — ปรับ Layout และเมนูจุดสามจุดหน้า Quotation List

- ปรับ `README.md` เป็นรูปแบบ Cirrus (Hero logo, badges, ตาราง The workspace, Getting started, Project guide และพับบันทึกเก่าไว้ใน `<details>`) พร้อมอัปเดตค่า API/Frontend URL ล่าสุด
- ย้ายปุ่ม `Quotation PDF` และ `C&P PDF` เข้าไปในเมนูปุ่มไอคอนดาวน์โหลด (`Quotation PDF` / `Cost & Profit PDF`) และคง `View`, `Revise` (ตามสิทธิ์) และ `Cost & Profit` ไว้ในแถวเดียว
- ปรับ layout เป็น Clean Compact Table (7 คอลัมน์): รวม `Created By` ไว้ใต้ `Dates`, ขยายความกว้างหน้าจาก `1440px` เป็น `1680px`, และขยายพื้นที่ให้คอลัมน์ `Job Description` (คงขนาดหัวแถบและการ์ดสรุป 6 ใบเต็มขนาดเดิม)
- ปรับลำดับความสำคัญทางสายตา (visual hierarchy): เน้นเลขใบเสนอราคา, ชื่อลูกค้า, ยอดรวม (`Total`), การ์ดสถานะที่เลือกอยู่ และปุ่ม `View` เป็นจุดหลัก พร้อมลดน้ำหนักสี/ขนาดข้อมูลรอง (`Issued`/`Valid until`/`By`, ปุ่ม `Cost & Profit`, และปุ่ม `⋮`)
- ปรับลิงก์ **Back to Cirrus** (`EMS_FRONTEND_URL` ใน `frontend/src/services/api.ts` และ `VITE_EMS_FRONTEND_URL` ใน `frontend/.env`) ให้ชี้ไปที่ `https://cirrus-ems-frontend.vercel.app/` และเปิดในแท็บใหม่ (`target="_blank" rel="noopener noreferrer"`)
- เปลี่ยนค่า **EMS API URL** (`EMS_ROOT` ใน `frontend/src/services/api.ts` และ `VITE_EMS_API_URL` ใน `frontend/.env`) เป็น `https://api.cirrusgroupworkspace.com` (ตัด `?fbclid=...` และ `/` ท้าย URL ออก)
- ปรับแถบปุ่มหัวหน้า Quotation List, New/Edit Quotation และปุ่มย้อนกลับหน้า Quotations ตามแนวทาง `ui-ux-pro-max` (แยกไอคอนไม่ซ้ำกัน: List สำหรับ `Quotation List`, External Link สำหรับ `Back to Cirrus`, และ Log-out สำหรับ `Log out` ด้วย SVG 16×16 `currentColor` stroke 1.6 สม่ำเสมอ, เส้นคั่นกลุ่มนำทาง/บัญชีกับกลุ่มคำสั่งหน้า, และปรับความคมชัด/ลำดับความเด่นบนพื้น navy)
- เพิ่ม modal ยืนยันก่อนออกจากระบบ (`Log out`) ใน `frontend/src/App.tsx` และ `frontend/src/index.css` ใช้ได้ทั้งหน้า Quotation List และ New/Edit Quotation (รองรับกด `Esc`, คลิกพื้นหลังเพื่อปิด และปิด animation เมื่อตั้งค่า `prefers-reduced-motion`)
- เพิ่ม pagination ฝั่ง frontend หน้า Quotation List (เลือกแสดง `15 / 30 / 50` รายการต่อหน้า, ปุ่ม `Previous` / `Next`, ตัวบอกหน้า, รีเซ็ตกลับหน้า 1 เมื่อเปลี่ยนตัวกรอง/sort/page size และเลื่อนขึ้นบนตารางอัตโนมัติ)
- เพิ่ม UX เสริมหน้า Quotation List: spinner บนปุ่ม `⋮` ระหว่าง export PDF, เปิดเมนูขึ้นด้านบนอัตโนมัติสำหรับ 2 แถวท้าย, เรียงลำดับหัวตาราง (`Dates / Created By` และ `Total`), loading skeleton 6 แถวแทนข้อความรอโหลด และ hover/focus popover สำหรับ `Job Description` ที่ยาวเกิน 2 บรรทัด
- ปรับแถบนำทางส่วนย่อย (`.qt-section-nav`) ใต้หัวหน้า New Quotation ให้กลมกลืนกับธีม Navy + Sky จัด `Details` ชิดขอบซ้ายตรงกับหัวข้อ/การ์ด และวาง `Review & save` ชิดขวาตรงกับคอลัมน์ `Summary`
- ปรับหน้า Login (`LoginScreen.tsx` / `index.css`): ย้ายปุ่ม Show/Hide password จากเหนือช่องกรอกเข้ามาอยู่ในช่อง Password ด้านขวาเป็นไอคอนรูปตา (Eye / Eye-Off) และเปลี่ยนโลโก้เป็นไฟล์ความละเอียดสูงที่ครอปพอดี (`frontend/src/assets/cirrus-logo-hd.png`)
- แก้เฉพาะ `frontend/src/pages/QuotationList.tsx`, `frontend/src/pages/QuotationList.css`, `frontend/src/pages/CostAndProfitPage.tsx`, `frontend/src/pages/LoginScreen.tsx`, `frontend/src/index.css`, `frontend/src/App.tsx`, `frontend/src/services/api.ts` และ `frontend/.env` โดยรักษา API และสิทธิ์เดิม
- **ผลตรวจ**: `npm run build` (`tsc -b && vite build`) ผ่าน, `npx vitest run src/pages/QuotationList.test.ts` ผ่าน 5/5 เทสต์ และ `npx vitest run src/services/` ผ่าน 32/32 เทสต์ (ทั้งชุดเดิมมี 2 เทสต์ที่ไม่ผ่านใน `src/utils/quotationPdfConfig.test.ts` เรื่องตัวสะกด `Labour`/`Labor` ซึ่งไม่เกี่ยวกับการแก้ไขนี้)

<details>
<summary><strong>บันทึกก่อนหน้า (2026-11-21)</strong></summary>

### 2026-11-21 — เตรียม GitHub

- เพิ่มกฎ Git เพื่อกันไฟล์ `.env` และ `.env.*` ทุกโฟลเดอร์ รวมถึง `.env.example` ออกจาก repository และกัน dependencies, ไฟล์ build และ archive ภายในเครื่อง
- แทนค่ารหัสผ่านในตัวอย่างของ `CUTOVER.md` ด้วย placeholder ก่อนจัดเก็บ

### 2026-11-21 — ปุ่มกลับจาก Cost & Profit

- เพิ่มปุ่ม Quotations ในส่วนหัวรายงานและ Dashboard เพื่อกลับไปหน้ารายการใบเสนอราคาโดยตรง ใช้การนำทางฝั่ง frontend และระบบ session เดิม
- ตรวจในเบราว์เซอร์ด้วยบัญชี EMS ว่าปุ่มปรากฏทั้งสองมุมมองและกลับจาก Dashboard ไปยังรายการได้ Vitest ผ่าน 49 เทสต์ และ Vite สร้าง bundle ได้ การกลับหน้ารายการจะเริ่มตัวกรองใหม่

### 2026-11-21 — หัว Quotation View แบบยุบ

- คืนหัว Quotation View เป็นแบบคงที่ตามเดิมตามคำขอ หลังทดลองแถบยุบ–ขยายแล้วทำให้ลายตา
- ปรับให้ขยายและยุบด้วยปุ่ม Show/Hide actions เท่านั้น หลังพบว่าการยุบตามเมาส์ทำให้ลายตา พร้อมนำ transition ของหัวแถบออก
- แก้ให้แถบเริ่มแบบยุบตั้งแต่เปิดหน้าและขยายเมื่อชี้หรือกด Show actions หลังพบว่าเงื่อนไขเดิมต้องเลื่อนหน้าก่อนจึงยุบ ตรวจสถานะเริ่มต้นและการเปิดด้วยคีย์บอร์ดแล้ว
- เมื่อเลื่อนหน้า หัวเอกสารยุบเหลือเลขใบเสนอราคาและสถานะ พร้อมปุ่ม Show actions สำหรับขยายด้วยการแตะหรือคีย์บอร์ด บนอุปกรณ์ที่รองรับ hover สามารถชี้เพื่อขยาย และตั้งค่าลดภาพเคลื่อนไหวเพื่อปิด transition ได้
- ตรวจในเบราว์เซอร์ว่าหัวยุบเมื่อเลื่อนและปุ่มขยาย/ยุบทำงานด้วยคีย์บอร์ดที่ขนาดมือถือ Vitest ผ่าน 49 เทสต์และ Vite สร้าง bundle ได้ ยังไม่ได้ตรวจ hover ด้วยเมาส์จริงในรอบนี้

### 2026-11-21 — เพิ่ม motion เปลี่ยนหน้า

- เพิ่มการค่อย ๆ ปรากฏสั้น ๆ เมื่อเปิดหน้ารายการ สร้าง/แก้ไข และรายละเอียดใบเสนอราคา โดยปิดแอนิเมชันเมื่อผู้ใช้ตั้งค่าลดภาพเคลื่อนไหว
- ตรวจการนำทางระหว่างรายการและรายละเอียดในเบราว์เซอร์แล้ว เครื่องทดสอบเปิดการลดภาพเคลื่อนไหว จึงยืนยันได้ว่าแอนิเมชันถูกปิดในโหมดดังกล่าว ส่วนการแสดง motion เมื่อปิดโหมดลดภาพเคลื่อนไหวยังไม่ได้ตรวจด้วยสายตา

### 2026-11-21 — ปรับส่วนหัวหน้า Quotation View

- ขยายเนื้อหาในหัวแถบให้ใช้ความกว้างหน้าจอ หลังจากพบว่าการจำกัดไว้ตรงกลางทำให้เหลือขอบว่างมาก ตรวจบนจอคอมและมือถือแล้วว่าแสดงครบ
- จัดทางกลับ เลขเอกสารและป้ายสถานะให้เป็นกลุ่มเดียวกัน ข้อมูลบริษัท ลูกค้า และโครงการอยู่บรรทัดรอง จัดปุ่มและตัวเลือกสถานะให้สัมพันธ์กับความกว้างเนื้อหา พร้อมรองรับจอเล็กและโฟกัสคีย์บอร์ด
- ตรวจหน้ารายละเอียด EMS ว่าปุ่มกลับไปหน้ารายการทำงานและหน้าไม่ล้นแนวนอนบนจอมือถือ Vitest ผ่าน 49 เทสต์และ Vite สร้าง bundle ได้ ใช้ API และสิทธิ์เดิม

### 2026-11-21 — จัด Notes และ Financial summary ในหน้า View

- จัด Notes อยู่ซ้ายและ Financial summary อยู่ขวาบนจอใหญ่ ส่วนจอแคบเรียงการ์ดตามแนวตั้ง ใช้ข้อมูลและยอดเดิม หากไม่มี Notes จะแสดงเฉพาะสรุปทางขวาบนจอใหญ่
- ตรวจหน้า View ด้วยข้อมูล EMS ในเบราว์เซอร์แล้วว่าการ์ดอยู่แถวเดียวกันบนจอ 1600 พิกเซล และเรียงแนวตั้งโดยหน้าไม่ล้นแนวนอนบนจอมือถือ กรณีข้อมูลไม่มี Notes ตรวจจากเงื่อนไขและ CSS ยังไม่ได้ตรวจด้วยข้อมูลจริง

### 2026-11-21 — จัดส่วนสินค้า ต้นทุน CTL และสรุปยอดใน New Quotation

- แยกปุ่มเพิ่มสินค้าจากสต็อกและซัพพลายเออร์ให้เห็นชัด จัดปุ่มให้พอดีกับจอเล็ก และทำให้ตารางสินค้าและ CTL ใช้คีย์บอร์ดเข้าถึงพื้นที่เลื่อนได้
- แบ่ง CTL เป็นข้อมูลหน้างาน จำนวนคน และต้นทุนที่จะรวมในใบเสนอราคา เพิ่มตัวคั่นส่วน VAT ในสรุป และแสดงจำนวนรายการที่ต้องกรอกในแถบ Review & save โดยอ้างอิงกฎตรวจข้อมูลและสูตรเดิม
- ตรวจในเบราว์เซอร์ด้วย EMS ว่าปุ่มทั้งสองเปิดฟอร์มเดิม กรอกค่าทดสอบ CTL แล้ว Total Due อัปเดตเป็น ฿107.00 จำนวนรายการที่ต้องกรอกลดลง ปุ่มบันทึกยังปิดเมื่อข้อมูลไม่ครบ และหน้าไม่ล้นแนวนอนที่ความกว้างเนื้อหา 375 พิกเซล การตรวจใช้ฟอร์มที่ยังไม่ได้บันทึก ตัวเลือกสต็อกเปิดได้แต่ไม่พบสินค้าในรอบทดสอบ
- Vitest ผ่าน 49 เทสต์และ Vite สร้าง bundle ได้ ส่วน `npm run build` ยังติดข้อผิดพลาด TypeScript เดิม

### 2026-11-21 — แผนที่โครงสร้างสำหรับ AI agent

- ปรับระยะห่างและขยายพื้นที่ปุ่ม View, Revise และ Cost & Profit ในตาราง โดยคงแนวปุ่มให้ตรงกัน ตรวจในเบราว์เซอร์กับแถวที่มีและไม่มี Revise บนจอกว้าง 1600 พิกเซลแล้วว่าปุ่มแสดงครบ
- เพิ่ม [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) อธิบายโฟลเดอร์ ไฟล์สำคัญ เส้นทางข้อมูล และจุดเริ่มต้นของงานแต่ละประเภท พร้อมเชื่อมจาก `AGENTS.md` ตรวจชื่อไฟล์และหน้าที่จากโครงสร้างและโค้ดใน workspace แล้ว
- จัดปุ่ม View, Revise และ Cost & Profit ในหน้ารายการให้ตรงกันทุกแถว โดยเว้นตำแหน่ง Revise ในแถวที่ไม่มีปุ่มนี้ ตรวจในเบราว์เซอร์กับรายการจริงที่มีและไม่มี Revise แล้ว

### 2026-11-21 — ปรับหน้า Login

- ปรับข้อความหน้าเข้าสู่ระบบและส่วนแบรนด์ให้กระชับ เพิ่มความชัดของข้อความช่วยเหลือ ขยายพื้นที่ฟอร์ม และลดความสูงส่วนแบรนด์บนมือถือ
- ข้อความผิดพลาดหายเมื่อผู้ใช้แก้ข้อมูล คำเตือน Caps Lock หายเมื่อออกจากช่องรหัสผ่าน รองรับการลดภาพเคลื่อนไหว และไม่เปิดคีย์บอร์ดอัตโนมัติเมื่อเข้าหน้าบนมือถือ ใช้การเข้าสู่ระบบและ API เดิม
- ตรวจขนาดจอ 390 พิกเซล ปุ่มแสดงรหัสผ่าน และเข้าสู่ระบบด้วย Enter กับ EMS แล้ว Vitest ผ่าน 49 เทสต์ และ Vite สร้าง bundle ได้ `npm run build` ยังมีข้อผิดพลาด TypeScript เดิมตามบันทึกก่อนหน้า

### 2026-11-21 — ปรับหน้ารายการใบเสนอราคา

- ปรับตารางให้เลื่อนตามหน้าแทนแถบเลื่อนแนวตั้งภายใน ตรวจบนจอคอมพิวเตอร์แล้วว่าหัวตารางติดด้านบนขณะเลื่อน และตรวจบนจอ 390 พิกเซลแล้วว่ายังเลื่อนตารางแนวนอนได้ บนจอแคบหัวตารางเลื่อนไปพร้อมตาราง
- ปรับช่องกรองวันที่ให้แสดง `dd/mm/yyyy` และวันที่ที่เลือกในรูปแบบเดียวกัน ตรวจการเลือกวันจากปฏิทิน การกรอง และปุ่ม Clear dates ในเบราว์เซอร์แล้ว ขณะกำลังแก้ไขและภายในปฏิทิน ภาษายังคงขึ้นกับเบราว์เซอร์
- แก้ตารางที่ปุ่มด้านขวาถูกตัด โดยจัดความกว้างคอลัมน์และให้ปุ่มขึ้นบรรทัดใหม่เมื่อพื้นที่จำกัด ตรวจในเบราว์เซอร์ที่ความกว้าง 1440 และ 1600 พิกเซลแล้วว่าตารางและปุ่มอยู่ในพื้นที่แสดงผล
- การ์ดจำนวนแต่ละสถานะใช้กรองรายการได้และแสดงสถานะที่เลือก เชื่อมกับตัวกรองสถานะเดิม
- เพิ่มป้าย Issued และ Valid until ในตาราง เพิ่มพื้นที่คำอธิบายและขนาดข้อความ ปรับปุ่มในแต่ละแถว และทำให้หัวตารางอยู่กับที่ขณะเลื่อนภายในตาราง บนจอแคบสามารถเลื่อนตารางแนวนอนได้
- ตรวจด้วยบัญชี EMS ว่าการ์ด Accepted กรองได้ 3 รายการและเลือก Total เพื่อกลับมาทั้งหมดได้ ตรวจป้ายวันที่และการเลื่อนตาราง Vitest ผ่าน 49 เทสต์ และ Vite สร้าง bundle ได้ การทดสอบกรอกวันที่ผ่านเครื่องมือเบราว์เซอร์ไม่กระตุ้นตัวกรอง จึงยังไม่ได้ยืนยันปุ่มล้างวันที่จากการทดสอบรอบนี้
- การปรับอยู่ใน frontend และใช้ API และสิทธิ์เดิม คำสั่ง `npm run build` ยังติดปัญหา TypeScript เดิมตามบันทึกก่อนหน้า

### 2026-11-21 — ปรับการกรอกหน้า New Quotation

- เพิ่มแถบลัดสำหรับรายละเอียด รายการสินค้า ต้นทุน CTL หมายเหตุ และสรุปยอด ใช้ได้ระหว่างเลื่อนฟอร์ม ปรับระยะขอบบนมือถือ และให้สรุปยอดเลื่อนตามหน้าเมื่อพื้นที่จอจำกัด
- รายการที่ต้องกรอกก่อนบันทึกพาไปยังช่องหรือปุ่มที่เกี่ยวข้องได้ รวมถึงช่องลูกค้าและปุ่มเพิ่มสินค้าจากสต็อก เพิ่มการเชื่อมป้ายกำกับกับช่องโครงการ ลูกค้า หมายเหตุ และส่วนลด ใช้ขั้นตอนคำนวณ ตรวจข้อมูล บันทึก และเรียก API เดิม
- ตรวจในเบราว์เซอร์หลังเข้าสู่ EMS แล้วว่าลิงก์ไปยังส่วนรายการและสรุปยอดทำงาน เช็กลิสต์ย้ายโฟกัสไปยังช่องลูกค้าและปุ่มเพิ่มสินค้าได้ ปุ่มบันทึกยังปิดขณะข้อมูลไม่ครบ และหน้าบนจอมือถือไม่มีการเลื่อนแนวนอน การตรวจใช้ฟอร์มที่ยังไม่ได้บันทึก
- Vitest ผ่าน 49 เทสต์ และ Vite สร้าง bundle ได้ ส่วน `npm run build` ยังติดข้อผิดพลาด TypeScript เดิม
- หลังตรวจ Impeccable เปลี่ยนกล่องรายละเอียดค่าแรง CTL จากแถบสีด้านข้างเป็นพื้นสีอ่อนและขอบรอบกล่อง ตรวจแล้วว่า Vite ยังสร้าง bundle ได้

### 2026-11-21 — ปรับ UI/UX หน้า login และหัวหน้าจอ

- **หน้า login** เปลี่ยนเป็นเลย์เอาต์สองคอลัมน์ ฝั่งซ้ายเป็นแบรนด์เนวีพร้อมโลโก้จริงและจุดเด่นของระบบ ฝั่งขวาเป็นฟอร์ม พร้อมสถานะกำลังเข้าสู่ระบบ ข้อความผิดพลาด และคำใบ้ Caps Lock เพิ่มไอคอนในช่องกรอก ปุ่มแสดงรหัสผ่าน และป้ายกำกับสำหรับโปรแกรมอ่านหน้าจอ ใช้เฉพาะ `LoginScreen.tsx` และ CSS โดยไม่แก้ `api.login()`, payload หรือสิทธิ์การเข้าถึง
- **ระบบภาพรวม** ปรับโทนสี ระยะห่าง เงา และโฟกัสให้ตรงกันทั้งแอป ผ่านตัวแปรใน `index.css` พร้อมปรับปุ่ม `.btn`, การ์ด และตารางให้มีสถานะ hover/focus ชัดเจนขึ้น
- **หน้ารายการใบเสนอราคา** เพิ่มปุ่มย้อนกลับไป Cirrus, ออกจากระบบ และสร้างใบเสนอราคาใหม่ในหัวหน้า พร้อมปรับหัวหน้าให้จัดปุ่มได้สวยบนจอเล็ก ลดระยะขอบตารางเพื่อไม่ให้ตารางล้นในความกว้าง 1440px และตรึงหัวตารางขณะเลื่อน
- **หน้าสร้างใบเสนอราคา** ปรับปุ่ม "Back to Cirrus" และ "Log out" ให้กลมกลืนกับหัวหน้าเนวี และจัดปุ่มใหม่บนจอมือถือ
- **ผลตรวจ** เข้าสู่ระบบจริงผ่าน EMS ด้วยบัญชีแอดมินสำเร็จ เปิดหน้ารายการ สร้างใหม่ และดูรายละเอียดได้ตามปกติ ตรวจภาพหน้าจอที่ความกว้าง 1440px, 500px และ 390px ไม่พบการเลื่อนแนวนอนของหน้า และ Vitest ผ่าน 49 เทสต์
- **ข้อจำกัด** `npm run build` ยังติด TypeScript ในไฟล์เดิม เช่น `App.tsx`, `AppTemp.tsx` และ `QuotationView.tsx` (ไม่ได้เกิดจากงานรอบนี้) ESLint ยังเตือน `useEffect` ของหน้ารายการเดิม ปัญหาฟอนต์ไทยใน PDF ยังไม่ได้รับการแก้ไข และยังไม่ได้เพิ่ม automated browser test สำหรับหน้า login

### 2026-11-21

- **UI/UX หน้ารายการใบเสนอราคา** แสดงสถานะโหลด ล้มเหลว ไม่มีรายการ และค้นหาไม่เจอด้วยข้อความเฉพาะ มีปุ่มลองใหม่เมื่อโหลดไม่ได้ เพิ่มชื่อช่องค้นหาและการประกาศจำนวนผลลัพธ์สำหรับโปรแกรมอ่านหน้าจอ และจัดช่องค้นหา ตัวกรอง และการ์ดสรุปให้ใช้พื้นที่จอมือถือได้ดีขึ้น การลองใหม่ใช้ API อ่านข้อมูลเดิม การแก้ไขอยู่ใน `QuotationList.tsx` และ `QuotationList.css` ฝั่ง frontend
- **การเชื่อมต่อ EMS** นำค่าที่ตั้งไว้ไปไว้ใน `frontend/.env` ให้ Vite โหลดโหมด EMS จากตำแหน่งที่ถูกต้อง ตรวจพบว่า frontend บนพอร์ต 5000 ใช้ค่าใหม่ และ EMS ตอบ HTTP 401 เมื่อเรียกปลายทาง SSO โดยไม่มีเซสชัน
- **เอกสารโครงการ** เพิ่มคำอธิบายระบบ แผนที่โฟลเดอร์ และบันทึกความคืบหน้า พร้อมระบุใน `AGENTS.md` ให้ผู้ช่วยอัปเดต README เมื่อทำงานในโปรเจกต์ครั้งต่อไป
- **ผลตรวจ** Vitest ผ่าน 49 เทสต์ และ Vite สร้าง bundle ได้ คำสั่ง `npm run build` ติด TypeScript ในไฟล์อื่น เช่น `App.tsx` และ `QuotationView.tsx` ส่วน ESLint ยังแจ้งเตือนเรื่องการโหลดรายการจาก `useEffect` ยังไม่ได้ตรวจหน้ารายการในเบราว์เซอร์ด้วยบัญชี EMS

</details>

<div align="center">
  <br />
  <strong>Cirrus Marine Group</strong>
  <br />
  <sub>Built for the people who keep operations moving.</sub>
</div>
