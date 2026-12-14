# ระบบ Unsafe (UC / UA) — Supabase + GitHub + Vercel

## โครงสร้างไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` + `report.js` | หน้าแจ้งเหตุ (ค้นหาพนักงานจาก `employees`, ออกเลข `SF-UC-yyyyMMdd-0001`) |
| `technician.html` + `tech.js` | หน้าช่าง: กำลังดำเนินการ / เสร็จสิ้น + รูป 1–2 รูป + หมายเหตุ |
| `inspector.html` + `inspect.js` | หน้าผู้ตรวจสอบ: เสร็จสิ้น / ส่งกลับแก้ไข + นับจำนวนครั้งที่แก้ไข |
| `common.js`, `style.css`, `config.js` | โค้ดร่วม / สไตล์ / ค่าตั้งต้น |
| `schema.sql` | ตารางและฟังก์ชันใน Supabase |
| `Code.gs` | Google Apps Script สำหรับอัปโหลดรูปเข้า Google Drive |

## ขั้นตอนติดตั้ง
1. **Supabase** → SQL Editor → วางและรัน `schema.sql`
   - ถ้าตาราง `employees` เปิด RLS ให้เพิ่ม policy อ่าน (ดูท้ายไฟล์ schema.sql)
2. **Google Drive** → เข้า https://script.google.com → New project → วาง `Code.gs`
   - แก้ `SECRET` เป็นรหัสลับของคุณ
   - Deploy → New deployment → Web app → Execute as **Me** → Who has access **Anyone** → คัดลอก URL `/exec`
   - ครั้งแรกจะมีหน้าขอสิทธิ์เข้าถึง Drive ให้กดอนุญาต
3. แก้ `config.js`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APPS_SCRIPT_URL`, `UPLOAD_TOKEN` (ตรงกับ SECRET)
   และชื่อคอลัมน์ใน `EMP` ให้ตรงกับตาราง `employees` จริง
4. **GitHub** → push ทุกไฟล์ขึ้น repo
5. **Vercel** → Import repo → Framework: Other → Deploy (เป็น static ไม่ต้องตั้งค่า build)

## การไหลของงาน
`open` → (ช่างกด กำลังดำเนินการ) `in_progress` → (ช่างแนบรูป + เสร็จสิ้น) `fixed`
→ ผู้ตรวจสอบ: **เสร็จสิ้น** `closed` หรือ **ส่งกลับแก้ไข** `rework` (rework_count +1, เลขที่งานเดิม)

กำหนดแก้ไข: ฉุกเฉิน 5 วัน · ด่วน 10 วัน · ปานกลาง 15 วัน · ต่ำ 30 วัน (นับจากวันที่แจ้ง)

## หมายเหตุด้านความปลอดภัย
- ตารางเขียนได้เฉพาะผ่านฟังก์ชัน RPC (ไม่เปิดสิทธิ์ insert/update ตรง)
- หน้าช่าง/ผู้ตรวจสอบระบุตัวตนด้วยการเลือกพนักงาน (ยังไม่มีรหัสผ่าน) — หากต้องจำกัดสิทธิ์จริง ควรเพิ่ม Supabase Auth
- `UPLOAD_TOKEN` อยู่ในโค้ดฝั่งหน้าเว็บ เป็นเพียงด่านกันมั่วเบื้องต้น
- รูปถูกตั้งค่า "ทุกคนที่มีลิงก์ดูได้" เพื่อแสดงในหน้าเว็บ
