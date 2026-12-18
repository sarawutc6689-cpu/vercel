// Supabase > Project Settings > API
// anon key เป็นคีย์สาธารณะ (ปลอดภัยเมื่อเปิด RLS ตาม schema.sql) — ห้ามใส่ service_role key เด็ดขาด
window.APP_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',
  BUCKET: 'product-images',
  MAX_IMAGES: 5
};
