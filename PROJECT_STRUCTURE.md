# แผนที่โครงสร้าง Cirrus Quotation

เอกสารนี้ช่วยค้นหาจุดเริ่มต้นสำหรับแก้ไขระบบ สถานะและชื่อไฟล์อ้างอิงจาก workspace ณ 21 พฤศจิกายน 2026 ให้ตรวจโค้ดและคำสั่งจริงอีกครั้งก่อนเปลี่ยนพฤติกรรม

## ภาพรวม

Cirrus Quotation เป็นเว็บสร้างและติดตามใบเสนอราคา มีรายการสินค้า ต้นทุน คำนวณราคา ส่งออก PDF และรายงาน Cost & Profit ส่วนที่ใช้งานหลักคือ React frontend เชื่อม EMS API ซึ่งอยู่ภายนอก workspace นี้ ส่วน Express backend ในโฟลเดอร์ `backend/` เป็น legacy สำหรับย้อนกลับ

## จุดเริ่มต้นที่รากโปรเจกต์

| ตำแหน่ง | หน้าที่ |
| --- | --- |
| `README.md` | ภาพรวมระบบ วิธีเริ่ม frontend และบันทึกงานล่าสุด |
| `AGENTS.md` | แนวทางทำงานและข้อกำหนดอัปเดตบันทึกสำหรับ agent |
| `PROJECT_STRUCTURE.md` | แผนที่ไฟล์และเส้นทางข้อมูลฉบับนี้ |
| `CUTOVER.md` | ประวัติการย้ายไป EMS และแนวทางย้อนกลับ มีรายละเอียดตามช่วงเวลาที่เขียน ควรเทียบกับโค้ดปัจจุบัน |
| `.env` และ `.env.example` | การตั้งค่าในเครื่อง ซึ่งไม่รวมใน Git |
| `frontend.rar` | ไฟล์ archive ของ frontend ตรวจเนื้อหาก่อนอ้างอิง |
| `frontend/` | เว็บ React, TypeScript และ Vite |
| `backend/` | Express API เดิมสำหรับ rollback |

## เส้นทางการทำงานหลัก

1. `frontend/index.html` โหลด `frontend/src/main.tsx` ซึ่งเลือก `CostAndProfitPage` สำหรับ `/cost-and-profit` และโหลด `App.tsx` สำหรับเส้นทางอื่น
2. `App.tsx` จัดการการเข้าสู่ระบบ การนำทางในแอป และฟอร์มสร้างหรือแก้ไขใบเสนอราคา โดยใช้หน้ารายการ รายละเอียด และคอมโพเนนต์จากโฟลเดอร์ `pages/` และ `components/`
3. `services/api.ts` เลือกโหมด EMS หรือ legacy จาก `VITE_API_MODE` ดูแล session, SSO, สิทธิ์ฝั่ง UI และเรียก API ข้อมูลจริงและการบังคับสิทธิ์ของ EMS อยู่ใน EMS backend ภายนอกโปรเจกต์
4. `utils/quotationRows.ts`, `externalPartsAllocation.ts` และตัวช่วยที่เกี่ยวข้องจัดเตรียมรายการและยอด ฝั่ง PDF ใช้ `generateQuotationPDF.ts` หรือ `generateCostProfitPDF.ts` ตามเอกสารที่ส่งออก

## Frontend

### การตั้งค่าและไฟล์เริ่มต้น

| ไฟล์ | หน้าที่ |
| --- | --- |
| `frontend/package.json` | dependencies และ scripts สำหรับ dev, build, lint, preview และ test |
| `frontend/package-lock.json` | ล็อกเวอร์ชัน npm dependencies |
| `frontend/vite.config.ts` | ตั้ง Vite และ dev server พอร์ต 5000 |
| `frontend/tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json` | การตั้ง TypeScript สำหรับแอปและเครื่องมือ |
| `frontend/eslint.config.js` | กฎ ESLint |
| `frontend/.env` | การตั้งค่าในเครื่องสำหรับ Vite ซึ่งไม่รวมใน Git |
| `frontend/.gitignore` | รายการที่ frontend ไม่ติดตาม เช่น dependencies, build และไฟล์ env |
| `frontend/index.html` | HTML entry point |
| `frontend/src/main.tsx` | เลือกหน้าเริ่มต้นจาก pathname และ mount React |
| `frontend/src/App.tsx` | ฟอร์มใบเสนอราคา สถานะ การนำทาง การตรวจข้อมูล และการเรียกบันทึก/ส่งออก |
| `frontend/src/index.css` | CSS หลัก รวมหน้า Login และ New/Edit Quotation |
| `frontend/src/App.css` | stylesheet ที่มีอยู่ ตรวจ imports ก่อนแก้หรืออ้างว่าใช้งาน |
| `frontend/README.md` | README ย่อยปัจจุบันมีเพียงชื่อโปรเจกต์ |

### หน้าจอ `frontend/src/pages/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `LoginScreen.tsx` | ฟอร์มเข้าสู่ระบบ EMS และสถานะแสดงรหัสผ่าน/ข้อผิดพลาด |
| `QuotationList.tsx` | รายการ ค้นหา ตัวกรอง สรุปสถานะ เปลี่ยนสถานะ และเปิดรายการ/รายงาน |
| `QuotationList.css` | สไตล์หน้ารายการ |
| `quotationListHelpers.ts` | ตัวช่วยแสดงข้อมูลหน้ารายการ |
| `QuotationView.tsx`, `QuotationView.css` | หน้าและสไตล์รายละเอียดใบเสนอราคา |
| `CostAndProfitPage.tsx` | โหลดข้อมูลและจัดการหน้ารายงาน Cost & Profit |
| `CostProfitDashboard.tsx` | แสดงข้อมูลรายงาน Cost & Profit |
| `QuotationList.test.ts` | ทดสอบตัวช่วยหน้ารายการ |

### คอมโพเนนต์ `frontend/src/components/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `ComboInput.tsx` | ช่องพิมพ์และเลือกจากรายการ ใช้กับโครงการและลูกค้า |
| `StockItemPicker.tsx` | ตัวเลือกสินค้าจากสต็อก |
| `ExternalPartForm.tsx` | ฟอร์มกลุ่มสินค้าและต้นทุนจากแหล่งภายนอก |

### การเชื่อมต่อ `frontend/src/services/`

| ไฟล์ | หน้าที่ |
| --- | --- |
| `api.ts` | API client กลาง เลือก EMS/legacy จัดการ token, session, SSO และสิทธิ์ฝั่ง UI รวมชนิดข้อมูล API |
| `inventoryApi.ts` | ตัวเรียกข้อมูลสต็อกผ่าน API client |
| `exchangeRate.ts` | ดึงและเลือกอัตราแลกเปลี่ยน พร้อมคำนวณ buffer |
| `quotationNumber.ts` | ตัวสร้างเลขใบเสนอราคาผ่าน Firebase Realtime Database ตรวจผู้เรียกปัจจุบันก่อนนำไปใช้ |
| `api.*.test.ts` | ทดสอบสิทธิ์ session และ authentication flows ของ API client |

### ตัวช่วยและชนิดข้อมูล

| ไฟล์ | หน้าที่ |
| --- | --- |
| `frontend/src/utils/quotationRows.ts` | สร้างแถวแสดงผล/PDF และคำนวณยอดจากรายการ |
| `frontend/src/utils/externalPartsAllocation.ts` | ชนิดและการคำนวณรายการภายนอก ค่าขนส่ง ภาษี และการจัดสรรต้นทุน |
| `frontend/src/utils/ctlConfig.ts` | ค่าตั้งต้นและชนิดข้อมูล CTL/บุคลากร |
| `frontend/src/utils/estimatedDelivery.ts` | แปลงและคำนวณระยะเวลาส่งมอบ |
| `frontend/src/utils/money.ts` | ตัวช่วยปัดเศษจำนวนเงิน |
| `frontend/src/utils/quotationNoteTemplate.ts` | สร้างข้อความหมายเหตุใบเสนอราคา |
| `frontend/src/utils/quotationPdfConfig.ts` | การตั้งค่า PDF ข้อมูลบริษัท ธนาคาร และ CTL |
| `frontend/src/utils/generateQuotationPDF.ts` | สร้าง PDF ใบเสนอราคา |
| `frontend/src/utils/generateCostProfitPDF.ts` | สร้าง PDF รายงานต้นทุนและกำไร |
| `frontend/src/utils/externalPartsAllocation.test.ts` | ทดสอบการคำนวณรายการภายนอก |
| `frontend/src/types/QuoteItem.ts`, `inventory.ts` | ชนิดข้อมูลรายการใบเสนอราคาและสินค้าคงคลัง |

### Assets และไฟล์ชั่วคราว

- `frontend/src/assets/cirrusLogoBase64.ts` และ `fonts/sarabunBase64.ts` เก็บโลโก้และฟอนต์ที่โค้ดใช้งาน ส่วน `CirrusLogo.png`, `hero.png`, `react.svg`, `vite.svg` เป็นไฟล์ภาพใน assets
- `frontend/public/` เก็บ `favicon.svg` และ `icons.svg` ซึ่ง Vite เสิร์ฟเป็น static assets
- `AppTemp.tsx`, `ExternalPartFormTwmp.tsx`, `generateQuotationPDFTemp.ts` และ `utils/temp.txt` เป็นไฟล์ลักษณะสำเนาหรือชั่วคราว ตรวจ imports และ callers ก่อนอ้างว่าเป็น entry point หรือแก้ไข ไฟล์ TypeScript เหล่านี้ยังอาจถูกตรวจโดยคำสั่ง build
- `node_modules/`, `dist/`, ไฟล์ `*.tsbuildinfo` และ `frontend/.impeccable/hook.cache.json` เป็น dependencies หรือผลสร้างจากเครื่องมือ

## Legacy backend

อ่าน `backend/RETIRED.md` ก่อนทำงานกับ backend นี้ โดยระบบหลักใช้ EMS ภายนอก workspace

| ไฟล์ | หน้าที่ |
| --- | --- |
| `backend/index.js` | เริ่ม Express, CORS, health endpoint และติดตั้ง routers |
| `backend/db.js` | PostgreSQL pool และ transaction wrapper |
| `backend/routes/inventory.js` | API อ่านสินค้าและหน่วย |
| `backend/routes/quotations.js` | API โครงการ รายการ รายละเอียด บันทึก และสถานะใบเสนอราคา |
| `backend/services/saveQuotation.js` | บันทึกข้อมูลใบเสนอราคา |
| `backend/services/buildLines.js` | สร้างกลุ่มและรายการสำหรับบันทึก |
| `backend/services/mapPayload.js` | แปลง payload จากแอปเป็นรูปแบบสำหรับบันทึก |
| `backend/services/quotationNumber.js` | สร้างเลขใบเสนอราคาของ legacy backend |
| `backend/services/defaultUser.js` | หา default user สำหรับ legacy backend |
| `backend/package.json`, `package-lock.json` | dependencies และ scripts ของ backend |

## เริ่มแก้งานจากตรงไหน

- รายการ ค้นหา ตัวกรอง หรือปุ่มในตาราง เริ่มที่ `QuotationList.tsx` และ `QuotationList.css`
- ฟอร์มสร้าง/แก้ใบเสนอราคา เริ่มที่ `App.tsx`, คอมโพเนนต์ที่เกี่ยวข้อง และ `index.css`
- การเข้าสู่ระบบหรือ SSO อ่าน `LoginScreen.tsx`, `services/api.ts` และ authentication tests
- ตัวเลข รายการ CTL ค่าขนส่ง ภาษี หรือ PDF ไล่จาก `App.tsx` ไปยัง utils ที่เกี่ยวข้องและดูเส้นทางแสดงรายละเอียด/PDF ด้วย
- API หรือสิทธิ์ EMS ตรวจ `services/api.ts` และสัญญาของ EMS backend ที่ใช้งานจริง เพราะ source ของ EMS backend ไม่อยู่ใน workspace นี้

## ตรวจงานและบันทึก

ใน `frontend/` ใช้ `npm run dev`, `npm test`, `npm run lint` และ `npm run build` ตามขอบเขตงาน ดูสถานะข้อผิดพลาดที่บันทึกล่าสุดใน `README.md` และรันใหม่เมื่อจำเป็น คำสั่ง `backend` test ใน package ปัจจุบันเป็น placeholder

เมื่อเปลี่ยนโครงสร้างหรือความรับผิดชอบของไฟล์ ให้อัปเดตเอกสารนี้และบันทึกงานใน `README.md` ตาม `AGENTS.md` ในงานเดียวกัน
