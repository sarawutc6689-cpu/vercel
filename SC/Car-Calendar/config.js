// ใส่ค่าจาก Supabase > Project Settings > API
// anon key ปลอดภัยที่จะอยู่ฝั่ง client เพราะสิทธิ์ถูกควบคุมด้วย RLS (ดู schema.sql)
window.CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',
  ORG_NOTE: 'สำหรับใช้ภายในองค์กรเท่านั้น',
  AUTHOR: 'Sarawut.C'
};
