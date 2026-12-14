// ตั้งค่าก่อนใช้งาน (anon key เป็น public key ใส่ในหน้าเว็บได้ — ความปลอดภัยอยู่ที่ RLS/RPC ใน schema.sql)
window.APP_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',

  // URL ของ Google Apps Script web app (Code.gs) ลงท้ายด้วย /exec
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
  UPLOAD_TOKEN: 'เปลี่ยนเป็นรหัสลับของคุณ',   // ต้องตรงกับ SECRET ใน Code.gs

  // ตาราง employees: id = รหัสพนักงาน (text), name = ชื่อ, active = คอลัมน์ true/false (ใส่ null ถ้าไม่ต้องกรอง)
  EMP: { id: 'employee_code', name: 'full_name', active: 'is_active' },

  // ชื่อแผนกดึงจากตาราง departments ผ่าน employees.department_id
  // DEPT_NAME_COL = ชื่อคอลัมน์ที่เป็น "ชื่อแผนก" ในตาราง departments (แก้ให้ตรง)
  DEPT_TABLE: 'departments',
  DEPT_NAME_COL: 'name',

  // ตาราง sub_areas: ชื่อคอลัมน์ที่ใช้เป็นตัวเลือกพื้นที่ (ถ้าไม่มี/ไม่ตรง ระบบจะให้พิมพ์เองได้)
  SUBAREA_NAME_COL: 'name'
};
