<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>รายงาน</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600&display=swap" rel="stylesheet">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="theme.css"></head><body><header class="top"><div><h1>ระบบตัดจำหน่ายสินทรัพย์และอุปกรณ์</h1><small>FOM 001 CBG</small><nav><a href="./">ขอตัดจำหน่าย</a><a href="track.html">ติดตามสถานะ</a><a href="report.html" class=on>รายงาน</a><a href="admin.html">จัดการผู้ใช้</a><a href="manual.html">คู่มือ</a></nav></div></header>
<main><p id="msg" role="alert"></p>
<section class="filters"><label>ตั้งแต่<input id="from" type="date"></label><label>ถึง<input id="to" type="date"></label>
<label>สถานะ<select id="st"><option value="">ทั้งหมด</option></select></label>
<button id="csv">ดาวน์โหลด CSV</button><button id="print" class="ghost">พิมพ์ / PDF</button></section>
<div class="stats" id="stats"></div><div class="scroll card"><table id="tb"></table></div></main>
<footer>แบบฟอร์มการขอตัดทรัพย์สิน | ใช้ภายในบริษัทเท่านั้น | พัฒนาโดย Sarawut.C</footer>
<script src="config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>
<script src="report.js"></script>
</body></html>
