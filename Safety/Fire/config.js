/* ===================== CONFIG ===================== */
window.APP_CONFIG = {
  SUPABASE_URL: "https://zsdcjutavrodcvkoolge.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpzZGNqdXRhdnJvZGN2a29vbGdlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODczNTUxOTksImV4cCI6MjEwMjkzMTE5OX0.zdgDFGwXZmUbfx7kYawi1fhm-vdCg_bILO9yFLED-eY",   // Supabase > Project Settings > API > anon public

  // รูปถ่ายเก็บใน Google Drive ผ่าน Apps Script (ดู Code.gs + README)
  // ถ้าเว้นว่างไว้ ระบบจะอัปโหลดรูปไป Supabase Storage (bucket fireext-photos) แทน
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxnMmuIG_FuEF_6O6yrsWM3eWT_DZFL0tTeWvSREH5buOLAU2cVBrEGR00lqyOAf2mx/exec",                             // เช่น https://script.google.com/macros/s/xxxx/exec
  UPLOAD_TOKEN: "mm169Moo4",    // ต้องตรงกับ TOKEN ใน Code.gs

  BUCKET: "fireext-photos",
  MAX_IMG_SIDE: 1280,                              // ย่อรูปก่อนอัปโหลด (px)
  JOB_PREFIX: "SF-FR"                              // ใช้แสดงตัวอย่างเลขที่งานเท่านั้น (ตัวจริงสร้างโดยฐานข้อมูล)
};
/* ================================================== */
