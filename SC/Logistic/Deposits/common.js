// ===== ตั้งค่า: ใส่ค่าจาก Supabase > Project Settings > API =====
// ใช้ "anon public key" เท่านั้น ห้ามใช้ service_role key ในไฟล์ฝั่งหน้าเว็บ
const SB_URL = 'https://unemvbgepocnhroysgmk.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVuZW12YmdlcG9jbmhyb3lzZ21rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNjYzNDUsImV4cCI6MjExMTk0MjM0NX0.Zmw9DhNA3jpKG4m7nQ5ctn6t5McGuCGzoCIRGVGD_Hk';
// ==============================================================

const sb = supabase.createClient(SB_URL, SB_KEY);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = d => new Date(d).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
// path ที่ขึ้นต้นด้วย drive: คือไฟล์ใน Google Drive, นอกนั้นเป็นไฟล์ใน Supabase Storage (รองรับของเก่า)
const fileUrl = path => path && path.startsWith('drive:')
  ? `https://lh3.googleusercontent.com/d/${path.slice(6)}=w1000`
  : sb.storage.from('job-files').getPublicUrl(path).data.publicUrl;
// บางเบราว์เซอร์โหลดลิงก์ lh3 ไม่ได้ -> สลับไปลิงก์ thumbnail ของ Drive หนึ่งครั้ง
document.addEventListener('error', e => {
  const im = e.target, m = im.tagName === 'IMG' && im.src.match(/lh3\.googleusercontent\.com\/d\/([\w-]+)=/);
  if (m && !im.dataset.fb) { im.dataset.fb = '1'; im.src = `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1000`; }
}, true);
const LOGO = 'https://lh3.googleusercontent.com/d/1g6UjqdgR1SZ8WWHI5pFA5fkeIRRTJtfr=w200';

// เพิ่มโมดูลใหม่ที่นี่ แล้วจะขึ้นในเมนูทุกหน้า
const MODULES = [
  { name: 'รับของฝาก', url: 'deposit.html' },
  { name: 'ตรวจรับ / อนุมัติ', url: 'approve.html' },
];

const Auth = {
  get() { try { return JSON.parse(localStorage.getItem('sess') || 'null'); } catch { return null; } },
  set(s) { localStorage.setItem('sess', JSON.stringify(s)); },
  clear() { localStorage.removeItem('sess'); },
};

// เรียกฟังก์ชันในฐานข้อมูลพร้อมแนบ token ถ้า session หมดอายุจะเด้งกลับหน้า Login
async function rpc(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, { p_token: Auth.get()?.token, ...args });
  if (error) {
    if (/SESSION_EXPIRED/.test(error.message)) { Auth.clear(); location.href = 'index.html'; }
    throw error;
  }
  return data;
}

function requireLogin() {
  if (!Auth.get()) { location.href = 'index.html'; return false; }
  return true;
}

async function logout() {
  try { await rpc('logout_employee'); } catch (e) { /* ออกจากระบบฝั่งเครื่องต่อได้ */ }
  Auth.clear(); location.href = 'index.html';
}

function renderHeader(title) {
  const s = Auth.get();
  const nav = MODULES.length > 1
    ? `<select id="nav" aria-label="เปลี่ยนระบบ" style="width:auto;padding:5px 8px;font-size:13px">${MODULES.map(m =>
        `<option value="${m.url}" ${location.pathname.endsWith(m.url) ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>` : '';
  $('hdr').className = 'hdr';
  $('hdr').innerHTML = `<span class="logo"><img src="${LOGO}" alt="Tokai" onerror="this.parentNode.style.display='none'"></span>
    <h1>${esc(title)}</h1>${nav}
    <div class="who">${esc(s?.name || '')}</div><button id="btnLogout">ออกจากระบบ</button>`;
  $('btnLogout').onclick = logout;
  if ($('nav')) $('nav').onchange = e => location.href = e.target.value;
}

let toastTimer;
function toast(msg, type = '') {
  const t = $('toast'); t.textContent = msg; t.className = 'toast show ' + type;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', 3500);
}

// ย่อรูปก่อนอัปโหลด (ประหยัดเน็ตมือถือ) -> Blob jpeg
function resizeImage(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? resolve(b) : reject(new Error('resize failed')), 'image/jpeg', 0.8);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('โหลดรูปไม่ได้'));
    img.src = URL.createObjectURL(file);
  });
}

// อัปโหลดไป Google Drive ผ่าน Edge Function upload-drive คืนค่า 'drive:<fileId>' เก็บลงฐานข้อมูล
async function uploadFile(path, blob, contentType) {
  const r = await fetch(SB_URL + '/functions/v1/upload-drive', {
    method: 'POST',
    headers: { 'Content-Type': contentType, 'x-session-token': Auth.get()?.token || '',
               'x-file-name': encodeURIComponent(path.replace(/\//g, '_')),
               apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
    body: blob,
  });
  const j = await r.json().catch(() => ({}));
  // ออกจากระบบเฉพาะเมื่อ "เซสชันหมดอายุจริง" (401 จากประตูของ Supabase เช่น Invalid JWT ไม่ใช่เซสชันหมดอายุ)
  if (r.status === 401 && j.error === 'SESSION_EXPIRED') { Auth.clear(); location.href = 'index.html'; }
  if (!r.ok || !j.ok) { console.error('upload-drive', r.status, j); throw new Error(j.error || j.message || 'upload ' + r.status); }
  if (j.shared === false) console.warn('ตั้งสิทธิ์ดูไฟล์ไม่สำเร็จ: รูปอาจไม่แสดง (ตรวจนโยบายแชร์ของ Google Workspace)');
  return 'drive:' + j.id;
}

// ช่องเซ็นลายเซ็น (เมาส์/นิ้ว/ปากกา) คืนค่า {clear, isEmpty, blob}
function makePad(canvas) {
  const ctx = canvas.getContext('2d'); let drawn = false, down = false;
  function fit() {
    const r = canvas.getBoundingClientRect(), k = window.devicePixelRatio || 1;
    canvas.width = r.width * k; canvas.height = r.height * k; ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#111'; drawn = false;
  }
  const xy = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.onpointerdown = e => { down = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...xy(e)); };
  canvas.onpointermove = e => { if (!down) return; ctx.lineTo(...xy(e)); ctx.stroke(); drawn = true; };
  canvas.onpointerup = canvas.onpointercancel = () => down = false;
  fit();
  return { clear: fit, isEmpty: () => !drawn, blob: () => new Promise(r => canvas.toBlob(r, 'image/png')) };
}
