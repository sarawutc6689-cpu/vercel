// ตั้งค่าก่อนใช้งาน (anon key เป็น public key ใส่ในหน้าเว็บได้ — ความปลอดภัยอยู่ที่ RLS/RPC ใน schema.sql)
window.APP_CONFIG = {
   SUPABASE_URL: 'https://zsdcjutavrodcvkoolge.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpzZGNqdXRhdnJvZGN2a29vbGdlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODczNTUxOTksImV4cCI6MjEwMjkzMTE5OX0.zdgDFGwXZmUbfx7kYawi1fhm-vdCg_bILO9yFLED-eY',

  // URL ของ Google Apps Script web app (Code.gs) ลงท้ายด้วย /exec
   APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxZRiHQjT_qkm4PDjdodZeB4e-gdUeshSUfzjzXS4AISSjUstpci0sVKGZdcXe0tFU6/exec',
   UPLOAD_TOKEN: 'mm169Moo4',   // ต้องตรงกับ SECRET ใน Code.gs

  // ตาราง employees: id = รหัสพนักงาน (text), name = ชื่อ, active = คอลัมน์ true/false (ใส่ null ถ้าไม่ต้องกรอง)
  EMP: { id: 'employee_code', name: 'full_name', active: 'is_active' },

  // ชื่อแผนกดึงจากตาราง departments ผ่าน employees.department_id
  // DEPT_NAME_COL = ชื่อคอลัมน์ที่เป็น "ชื่อแผนก" ในตาราง departments (แก้ให้ตรง)
  DEPT_TABLE: 'departments',
  DEPT_NAME_COL: 'name',

  // กลุ่มฝ่าย: กำหนดว่าแผนกไหน (จาก departments.code) อยู่ฝ่ายไหน
  //  - fac: ถ้ายังไม่ทราบ code ให้ใส่ใน codes ได้ (ตอนนี้จับจากชื่อแผนกที่มีคำว่า "อาคาร")
  //  - other: ทุกแผนกที่ไม่อยู่ใน 3 ฝ่ายข้างต้น
  TEAMS: {
    eng:   { label: 'ฝ่ายวิศวกรรม',     codes: ['MA', 'UT', 'PJ'] },
    fac:   { label: 'ฝ่ายอาคารสถานที่', codes: [], nameIncludes: 'อาคาร' },
    prod:  { label: 'ฝ่ายผลิต',         codes: ['PDFST', 'PD1', 'PD2'] },
    other: { label: 'ฝ่ายอื่น ๆ (ทุกแผนก ยกเว้น 3 ฝ่ายข้างต้น)', codes: [] }
  },

  // ส่งต่อ: ดึงรายชื่อแผนกจากตาราง departments (UA มีตัวเลือก FORWARD_UA เป็นค่าเริ่มต้น)
  // FORWARD_UC = รายการสำรอง ใช้เฉพาะกรณีอ่านตาราง departments ไม่ได้
  FORWARD_UC: ['ฝ่ายวิศวกรรม', 'ฝ่ายอาคารสถานที่', 'ฝ่ายผลิต'],
  FORWARD_UA: 'ทุกฝ่าย',

  // ตาราง sub_areas: ชื่อคอลัมน์ที่ใช้เป็นตัวเลือกพื้นที่ (ถ้าไม่มี/ไม่ตรง ระบบจะให้พิมพ์เองได้)
  SUBAREA_NAME_COL: 'name'
};
