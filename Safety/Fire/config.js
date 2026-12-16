/* ===================== CONFIG ===================== */
window.APP_CONFIG = {
  SUPABASE_URL: "https://zsdcjutavrodcvkoolge.supabase.co",
  SUPABASE_ANON_KEY: "PASTE_YOUR_ANON_KEY_HERE",   // Supabase > Project Settings > API > anon public

  // รูปถ่ายเก็บใน Google Drive ผ่าน Apps Script (ดู Code.gs + README)
  // ถ้าเว้นว่างไว้ ระบบจะอัปโหลดรูปไป Supabase Storage (bucket fireext-photos) แทน
  APPS_SCRIPT_URL: "",                             // เช่น https://script.google.com/macros/s/xxxx/exec
  UPLOAD_TOKEN: "CHANGE_ME_TO_A_RANDOM_STRING",    // ต้องตรงกับ TOKEN ใน Code.gs

  BUCKET: "fireext-photos",
  MAX_IMG_SIDE: 1280,                              // ย่อรูปก่อนอัปโหลด (px)
  JOB_PREFIX: "SF-FR"                              // ใช้แสดงตัวอย่างเลขที่งานเท่านั้น (ตัวจริงสร้างโดยฐานข้อมูล)
};
/* ================================================== */
