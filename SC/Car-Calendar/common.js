// ===== ตัวช่วยร่วมของทุกหน้า: Supabase client, auth, ฟอร์มเพิ่ม/แก้ไข/ลบ =====
const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);

const MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const STATUS = { planned: 'กำหนดเข้า', done: 'เข้าแล้ว', cancelled: 'ยกเลิก' };

const App = { user: null, isEditor: false, onChange: () => {} };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;          // m = 0-11
const todayStr = () => { const t = new Date(); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); };
const fmtThai = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const hhmm = t => (t || '').slice(0, 5);

function toast(msg, isErr = false) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.className = 'toast' + (isErr ? ' err' : ''); el.style.display = 'block';
  clearTimeout(el._t); el._t = setTimeout(() => (el.style.display = 'none'), 2800);
}

// ---------- modal helper ----------
function showModal(html) {
  let ov = document.getElementById('overlay');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'overlay'; ov.className = 'overlay';
    ov.addEventListener('mousedown', e => { if (e.target === ov) closeModal(); });
    document.body.appendChild(ov);
  }
  ov.innerHTML = `<div class="modal">${html}</div>`;
  ov.classList.add('show');
  return ov.firstElementChild;
}
function closeModal() { document.getElementById('overlay')?.classList.remove('show'); }

// ---------- auth ----------
async function refreshAuth() {
  const { data: { session } } = await sb.auth.getSession();
  App.user = session?.user || null;
  App.isEditor = false;
  if (App.user) {
    const { data, error } = await sb.rpc('is_editor');   // true ถ้า id อยู่ในตาราง profiles
    App.isEditor = !error && data === true;
  }
  renderAuthBar();
  return App;
}

function renderAuthBar() {
  const box = document.getElementById('authBar');
  if (!box) return;
  const page = location.pathname.includes('settings') ? 'settings' : 'index';
  const link = page === 'settings'
    ? '<a href="index.html">📅 ปฏิทิน</a>'
    : '<a href="settings.html">⚙️ ตั้งค่า</a>';
  box.innerHTML = App.user
    ? `${link}<span class="who">${esc(App.user.email)}${App.isEditor ? ' (แก้ไขได้)' : ' (ดูอย่างเดียว)'}</span><button id="btnLogout">ออกจากระบบ</button>`
    : `${link}<button id="btnLogin">🔐 เข้าสู่ระบบ</button>`;
  document.getElementById('btnLogin')?.addEventListener('click', openLogin);
  document.getElementById('btnLogout')?.addEventListener('click', async () => { await sb.auth.signOut(); await refreshAuth(); App.onChange(); });
}

function openLogin() {
  const m = showModal(`
    <h3>🔐 เข้าสู่ระบบ</h3>
    <form id="loginForm">
      <div class="field"><label>อีเมล</label><input type="email" id="lgEmail" required autocomplete="username"></div>
      <div class="field"><label>รหัสผ่าน</label><input type="password" id="lgPass" required autocomplete="current-password"></div>
      <div class="actions"><button type="button" class="btn gray" onclick="closeModal()">ยกเลิก</button><button class="btn">เข้าสู่ระบบ</button></div>
    </form>`);
  m.querySelector('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: m.querySelector('#lgEmail').value.trim(), password: m.querySelector('#lgPass').value });
    if (error) return toast('เข้าสู่ระบบไม่สำเร็จ: ' + error.message, true);
    closeModal(); await refreshAuth(); toast('เข้าสู่ระบบสำเร็จ'); App.onChange();
  });
}

// ---------- CRUD ----------
function openEntryForm(entry = null, defaultDate = todayStr()) {
  if (!App.isEditor) return toast('ไม่มีสิทธิ์แก้ไข', true);
  const e = entry || { entry_date: defaultDate, status: 'planned' };
  const m = showModal(`
    <h3>${entry ? '✏️ แก้ไขรายการ' : '➕ เพิ่มรายการรถเข้า'}</h3>
    <form id="entryForm">
      <div class="row2">
        <div class="field"><label>วันที่เข้า *</label><input type="date" name="entry_date" value="${esc(e.entry_date)}" required></div>
        <div class="field"><label>เวลาเข้า</label><input type="time" name="time_in" value="${esc(hhmm(e.time_in))}"></div>
      </div>
      <div class="row2">
        <div class="field"><label>ทะเบียนรถ *</label><input name="plate" value="${esc(e.plate)}" required placeholder="เช่น กข 1234"></div>
        <div class="field"><label>ผู้ขับ</label><input name="driver" value="${esc(e.driver)}"></div>
      </div>
      <div class="field"><label>สถานที่ / หน่วยงาน</label><input name="destination" value="${esc(e.destination)}"></div>
      <div class="field"><label>วัตถุประสงค์</label><input name="purpose" value="${esc(e.purpose)}"></div>
      <div class="field"><label>สถานะ</label>
        <select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${e.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>หมายเหตุ</label><textarea name="note" rows="2">${esc(e.note)}</textarea></div>
      <div class="actions">
        ${entry ? '<button type="button" class="btn red" id="btnDel" style="margin-right:auto">🗑 ลบ</button>' : ''}
        <button type="button" class="btn gray" onclick="closeModal()">ยกเลิก</button>
        <button class="btn green">บันทึก</button>
      </div>
    </form>`);
  m.querySelector('#entryForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    const row = {
      entry_date: f.entry_date, plate: f.plate.trim(), driver: f.driver.trim() || null,
      time_in: f.time_in || null, destination: f.destination.trim() || null,
      purpose: f.purpose.trim() || null, status: f.status, note: f.note.trim() || null
    };
    const q = entry ? sb.from('bkk_car_entries').update(row).eq('id', entry.id) : sb.from('bkk_car_entries').insert(row);
    const { error } = await q;
    if (error) return toast('บันทึกไม่สำเร็จ: ' + error.message, true);
    closeModal(); toast('บันทึกแล้ว'); App.onChange();
  });
  m.querySelector('#btnDel')?.addEventListener('click', () => deleteEntry(entry));
}

async function deleteEntry(entry) {
  if (!App.isEditor) return toast('ไม่มีสิทธิ์แก้ไข', true);
  if (!confirm(`ลบรายการ ${entry.plate} วันที่ ${fmtThai(entry.entry_date)} ?`)) return;
  const { error } = await sb.from('bkk_car_entries').delete().eq('id', entry.id);
  if (error) return toast('ลบไม่สำเร็จ: ' + error.message, true);
  closeModal(); toast('ลบแล้ว'); App.onChange();
}

function entryCardHTML(e, withActions) {
  return `<div class="entry">
    <div class="top"><span class="plate">🚗 ${esc(e.plate)}</span><span class="badge ${esc(e.status)}">${STATUS[e.status] || esc(e.status)}</span></div>
    <div class="meta">
      ${e.time_in ? '🕒 ' + hhmm(e.time_in) + ' · ' : ''}${e.driver ? '👤 ' + esc(e.driver) : ''}<br>
      ${e.destination ? '📍 ' + esc(e.destination) + '<br>' : ''}${e.purpose ? '📝 ' + esc(e.purpose) + '<br>' : ''}${e.note ? '💬 ' + esc(e.note) : ''}
    </div>
    ${withActions ? `<div class="actions" style="margin-top:6px"><button class="btn sm" data-edit="${e.id}">แก้ไข</button><button class="btn sm red" data-del="${e.id}">ลบ</button></div>` : ''}
  </div>`;
}

function footerHTML() {
  return `คลิกที่วันเพื่อดูรายละเอียด<br>ปฏิทินรถเข้า กทม. © ${new Date().getFullYear()} | พัฒนาโดย ${esc(CONFIG.AUTHOR)}<br>${esc(CONFIG.ORG_NOTE)}`;
}
