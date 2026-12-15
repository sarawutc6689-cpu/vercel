// ตั้งค่าก่อนใช้งาน (anon key เป็น public key ใส่ในหน้าเว็บได้ — ความปลอดภัยอยู่ที่ RLS/RPC ใน schema.sql)
window.APP_CONFIG = {
  SUPABASE_URL: 'https://zsdcjutavrodcvkoolge.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpzZGNqdXRhdnJvZGN2a29vbGdlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODczNTUxOTksImV4cCI6MjEwMjkzMTE5OX0.zdgDFGwXZmUbfx7kYawi1fhm-vdCg_bILO9yFLED-eY',

  // URL ของ Google Apps Script web app (Code.gs) ลงท้ายด้วย /exec
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxZRiHQjT_qkm4PDjdodZeB4e-gdUeshSUfzjzXS4AISSjUstpci0sVKGZdcXe0tFU6/exec',
  UPLOAD_TOKEN: 'mm169Moo4',   // ต้องตรงกับ SECRET ใน Code.gs

  // ตาราง employees: id = รหัสพนักงาน (text), name = ชื่อ, active = คอลัมน์ true/false (ใส่ null ถ้าไม่ต้องกรอง)
  EMP: { id: 'employee_code', name: 'full_name', active: 'is_active' },

  // แผนกของ "ผู้แจ้ง" (แสดงอย่างเดียว) ดึงจากตาราง departments เดิมผ่าน employees.department_id
  EMP_DEPT_TABLE: 'departments',
  EMP_DEPT_NAME_COL: 'name',

  // ชื่อฝ่าย (4 กลุ่ม) — การกำหนดว่าแผนกไหนอยู่ฝ่ายไหน ทำในหน้า "ตั้งค่า" (ตาราง unsafe_departments)
  TEAMS: {
    eng:   { label: 'ฝ่ายวิศวกรรม' },
    fac:   { label: 'ฝ่ายอาคารสถานที่' },
    prod:  { label: 'ฝ่ายผลิต' },
    other: { label: 'ฝ่ายอื่น ๆ' }
  },
  FORWARD_UA: 'ทุกฝ่าย'   // ค่าที่ใช้กับงานเก่าที่ส่งต่อ "ทุกฝ่าย"
};
