// ตั้งค่าก่อนใช้งาน (anon key เป็น public key ใส่ในหน้าเว็บได้ — ความปลอดภัยอยู่ที่ RLS/RPC ใน schema.sql)
window.APP_CONFIG = {
  SUPABASE_URL: 'https://zsdcjutavrodcvkoolge.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpzZGNqdXRhdnJvZGN2a29vbGdlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODczNTUxOTksImV4cCI6MjEwMjkzMTE5OX0.zdgDFGwXZmUbfx7kYawi1fhm-vdCg_bILO9yFLED-eY',

  // URL ของ Google Apps Script web app (Code.gs) ลงท้ายด้วย /exec
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxZRiHQjT_qkm4PDjdodZeB4e-gdUeshSUfzjzXS4AISSjUstpci0sVKGZdcXe0tFU6/exec',
  UPLOAD_TOKEN: 'mm169Moo4',   // ต้องตรงกับ SECRET ใน Code.gs

  // ชื่อคอลัมน์ในตาราง employees ของคุณ (แก้ให้ตรง) — คอลัมน์ id และ name ควรเป็นชนิด text
  EMP: { id: 'employee_id', name: 'name', dept: 'department' },

  // ตาราง sub_areas: ชื่อคอลัมน์ที่ใช้เป็นตัวเลือกพื้นที่ (ถ้าไม่มี/ไม่ตรง ระบบจะให้พิมพ์เองได้)
  SUBAREA_NAME_COL: 'name'
};
