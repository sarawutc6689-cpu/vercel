// ฟังก์ชันที่ใช้ร่วมกันทุกหน้า
const CFG = window.APP_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

const PRIORITY = {
  emergency: { label: 'ฉุกเฉิน', days: 5 },
  urgent:    { label: 'ด่วน',    days: 10 },
  medium:    { label: 'ปานกลาง', days: 15 },
  low:       { label: 'ต่ำ',     days: 30 }
};
const STATUS = {
  new: 'รอจัดประเภท', open: 'รอดำเนินการ', in_progress: 'กำลังดำเนินการ', fixed: 'รอตรวจสอบ',
  rework: 'ส่งกลับแก้ไข', closed: 'เสร็จสิ้น'
};
const TYPE_LABEL = { UC: 'UC · สภาพการณ์ไม่ปลอดภัย', UA: 'UA · การกระทำไม่ปลอดภัย' };

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = ts => ts ? new Date(ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'medium' }) : '-';
const fmtDate = d => d ? new Date(d + 'T00:00:00+07:00').toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' }) : '-';
const todayBKK = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

function showMsg(el, text, kind = 'err') {
  el.className = 'msg ' + kind;
  el.textContent = text || '';
  el.hidden = !text;
}

// ---------- พนักงาน (ค้นหาจากตาราง employees) ----------
function normalizeEmp(row) {
  const E = CFG.EMP;
  const d = row[CFG.EMP_DEPT_TABLE];                       // ได้จาก embed (many-to-one = object)
  const dept = Array.isArray(d) ? d[0] : d;
  return {
    id: String(row[E.id] ?? ''),
    name: String(row[E.name] ?? ''),
    department: dept && dept[CFG.EMP_DEPT_NAME_COL] != null ? String(dept[CFG.EMP_DEPT_NAME_COL]) : '',
    position: row.position != null ? String(row.position) : ''
  };
}

function createEmployeePicker(input, listEl, onSelect, opts = {}) {
  let timer;
  const hide = () => { listEl.hidden = true; listEl.innerHTML = ''; };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    onSelect(null);
    const q = input.value.trim();
    if (q.length < 2) return hide();
    timer = setTimeout(() => search(q), 250);
  });
  document.addEventListener('click', e => { if (!listEl.contains(e.target) && e.target !== input) hide(); });

  async function search(q) {
    const E = CFG.EMP;
    const safe = q.replace(/[%,()*]/g, ' ');
    let scope = null;
    if (opts.getScope) {
      scope = await opts.getScope();
      if (!scope.deptIds.length && !scope.codes.length) {
        listEl.hidden = false;
        listEl.innerHTML = '<div class="none">ฝ่ายนี้ยังไม่มีแผนกหรือสมาชิก — เพิ่มได้ที่หน้า "ตั้งค่า"</div>';
        return;
      }
    }
    const searchCond = `or(${E.id}.ilike.%${safe}%,${E.name}.ilike.%${safe}%)`;
    const run = async (cols, mode) => {
      let qb = sb.from('employees').select(cols);
      if (!scope) qb = qb.or(`${E.id}.ilike.%${safe}%,${E.name}.ilike.%${safe}%`);
      else if (mode === 'dept') qb = qb.or(`${E.id}.ilike.%${safe}%,${E.name}.ilike.%${safe}%`).in('department_id', scope.deptIds);
      else {
        // พนักงานในแผนกของฝ่าย  หรือ  อยู่ในรายชื่อสมาชิกเพิ่มเติม
        const parts = [];
        if (scope.deptIds.length) parts.push(`department_id.in.(${scope.deptIds.join(',')})`);
        if (scope.codes.length) parts.push(`${E.id}.in.(${scope.codes.map(c => '"' + String(c).replace(/"/g, '') + '"').join(',')})`);
        qb = qb.or(`and(${searchCond},or(${parts.join(',')}))`);
      }
      if (E.active) qb = qb.eq(E.active, true);
      return qb.limit(15);
    };
    // ดึงชื่อแผนกพร้อมกัน ถ้า embed ไม่ได้ให้ดึงเฉพาะพนักงาน
    let { data, error } = await run(`*, ${CFG.EMP_DEPT_TABLE}(*)`);
    if (error) ({ data, error } = await run('*'));
    if (error && scope && scope.deptIds.length) ({ data, error } = await run('*', 'dept'));   // สำรอง: เฉพาะตามแผนก
    listEl.hidden = false;
    if (error) { listEl.innerHTML = `<div class="none">ค้นหาไม่ได้: ${esc(error.message)}</div>`; return; }
    if (!data.length) { listEl.innerHTML = `<div class="none">${opts.getScope ? 'ไม่พบพนักงานของฝ่ายนี้' : 'ไม่พบพนักงาน'}</div>`; return; }
    listEl.innerHTML = '';
    data.map(normalizeEmp).forEach(emp => {
      const d = document.createElement('div');
      d.textContent = `${emp.id} - ${emp.name}${emp.department ? ' (' + emp.department + ')' : ''}`;
      d.onclick = () => { input.value = `${emp.id} - ${emp.name}`; hide(); onSelect(emp); };
      listEl.appendChild(d);
    });
  }
}

// ผู้ปฏิบัติ (ช่าง/ผู้ตรวจสอบ) — เลือกพนักงานครั้งเดียว จำไว้ในเครื่อง
function initActor(input, listEl, infoEl, opts = {}) {
  const KEY = opts.key || 'unsafe_actor';
  let actor = null;
  try { actor = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  const paint = () => {
    infoEl.textContent = actor ? `✔ ผู้ปฏิบัติงาน: ${actor.name} (${actor.id})` : 'กรุณาค้นหาและเลือกชื่อของคุณก่อนทำรายการ';
    infoEl.className = 'hint';
  };
  if (actor) input.value = `${actor.id} - ${actor.name}`;
  paint();
  createEmployeePicker(input, listEl, emp => {
    if (emp) { actor = emp; try { localStorage.setItem(KEY, JSON.stringify(emp)); } catch (e) {} }
    else actor = null;
    paint();
  }, opts);
  return { get: () => actor };
}

// ---------- รูปภาพ: ย่อให้ไม่เกิน 2 MB ----------
async function compressImage(file, maxBytes = 2 * 1024 * 1024) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  let q = 0.85;
  for (let i = 0; i < 10; i++) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= maxBytes * 0.95) return blob;
    q -= 0.1;
    if (q < 0.5) { q = 0.75; scale *= 0.8; }
  }
  throw new Error('ย่อรูปให้ไม่เกิน 2 MB ไม่สำเร็จ');
}

function createPhotoPicker(root, { max = 2 } = {}) {
  const items = [];
  root.innerHTML = `
    <div class="thumbs"></div>
    <button type="button" class="btn ghost add">📷 ถ่ายรูป / เลือกรูป</button>
    <input type="file" accept="image/*" capture="environment" hidden>
    <div class="hint">บังคับ 1–${max} รูป · ระบบย่อรูปให้ไม่เกิน 2 MB อัตโนมัติ</div>`;
  const thumbs = $('.thumbs', root), addBtn = $('.add', root), input = $('input', root);
  const render = () => {
    thumbs.innerHTML = '';
    items.forEach((it, i) => {
      const d = document.createElement('div');
      d.className = 'thumb';
      d.innerHTML = `<img src="${it.url}" alt=""><span>${(it.blob.size / 1048576).toFixed(2)} MB</span>`;
      const x = document.createElement('button');
      x.type = 'button'; x.textContent = '✕';
      x.onclick = () => { URL.revokeObjectURL(it.url); items.splice(i, 1); render(); };
      d.appendChild(x);
      thumbs.appendChild(d);
    });
    addBtn.hidden = items.length >= max;
  };
  addBtn.onclick = () => input.click();
  input.onchange = async () => {
    for (const f of [...input.files]) {
      if (items.length >= max) break;
      try { const blob = await compressImage(f); items.push({ blob, url: URL.createObjectURL(blob) }); }
      catch (e) { alert(e.message); }
    }
    input.value = '';
    render();
  };
  render();
  return {
    blobs: () => items.map(i => i.blob),
    count: () => items.length,
    clear: () => { items.splice(0).forEach(i => URL.revokeObjectURL(i.url)); render(); }
  };
}

const blobToBase64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

// อัปโหลดขึ้น Google Drive (ผ่าน Apps Script) แล้วบันทึกลง unsafe_photos
// done = Set ของ index ที่อัปโหลดสำเร็จแล้ว (ใช้กดซ้ำเมื่อเกิด error กลางทาง)
async function uploadPhotos(blobs, report, stage, round, actor, done = new Set()) {
  for (let i = 0; i < blobs.length; i++) {
    if (done.has(i)) continue;
    const key = report.ref_no || report.report_no;   // เลขอ้างอิงตอนแจ้ง (คงที่) ใช้ตั้งชื่อโฟลเดอร์/ไฟล์ใน Drive
    const fileName = stage === 'before'
      ? `${key}_before_${i + 1}.jpg`
      : `${key}_after_${round + 1}_${i + 1}.jpg`;
    const res = await fetch(CFG.APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: CFG.UPLOAD_TOKEN, reportNo: key, fileName,
        mime: 'image/jpeg', data: await blobToBase64(blobs[i])
      })
    });
    const j = await res.json();
    if (!j.ok) throw new Error('อัปโหลดรูปไม่สำเร็จ: ' + j.error);
    const { error } = await sb.rpc('unsafe_add_photo', {
      p_report_id: report.id, p_stage: stage, p_round: round,
      p_file_id: j.fileId, p_url: j.url, p_file_name: fileName,
      p_actor_id: actor.id, p_actor_name: actor.name
    });
    if (error) throw error;
    done.add(i);
  }
}

// ---------- รายการงาน ----------
async function loadList(el, statuses, onPick, selectedId, filterFn) {
  el.innerHTML = '<div class="hint">กำลังโหลด...</div>';
  const { data, error } = await sb.from('unsafe_reports').select('*').in('status', statuses)
    .order('due_date').order('created_at', { ascending: false }).limit(200);
  if (error) { el.innerHTML = `<div class="msg err">${esc(error.message)}</div>`; return; }
  if (filterFn) { const keep = await filterFn(data); data.length = 0; data.push(...keep); }
  if (!data.length) { el.innerHTML = '<div class="hint">ไม่มีงานในหมวดนี้</div>'; return; }
  const today = todayBKK();
  el.innerHTML = '';
  data.forEach(r => {
    const late = r.due_date && r.status !== 'closed' && r.due_date < today;
    const b = document.createElement('button');
    b.className = 'list-item' + (r.id === selectedId ? ' sel' : '');
    b.innerHTML = `
      <div><span class="no">${esc(r.report_no)}</span>
        ${r.type ? `<span class="badge">${r.type}</span>` : ''}
        ${r.priority ? `<span class="badge p-${r.priority}">${PRIORITY[r.priority].label}</span>` : ''}
        <span class="badge s-${r.status}">${STATUS[r.status]}</span>
        ${r.forward_to ? `<span class="badge">→ ${esc(r.forward_to)}</span>` : ''}
        ${r.rework_count ? `<span class="badge s-rework">แก้ไขซ้ำ ${r.rework_count} ครั้ง</span>` : ''}
        ${late ? '<span class="badge late">เลยกำหนด</span>' : ''}</div>
      <div class="sub">${esc(r.area)} · ${esc(r.detail.slice(0, 80))}${r.detail.length > 80 ? '…' : ''}</div>
      <div class="sub">${r.due_date ? 'กำหนดแก้ไข ' + fmtDate(r.due_date) + ' · ' : ''}แจ้งเมื่อ ${fmtTime(r.created_at)}</div>`;
    b.onclick = () => onPick(r.id);
    el.appendChild(b);
  });
}

// ---------- รายละเอียดงาน + เปรียบเทียบก่อน/หลัง + ไทม์ไลน์ ----------
const LOG_LABEL = {
  created: 'แจ้งเหตุ', classify: 'ผู้ตรวจสอบจัดประเภท / ส่งต่อ', start: 'ช่างเริ่มดำเนินการ', finish: 'ช่างแจ้งแก้ไขเสร็จ (รอตรวจสอบ)',
  send_back: 'ผู้ตรวจสอบส่งกลับแก้ไข', close: 'ผู้ตรวจสอบปิดงาน — เสร็จสิ้น'
};

function figureHtml(p) {
  return `<figure><a href="https://drive.google.com/file/d/${esc(p.file_id)}/view" target="_blank" rel="noopener">
    <img loading="lazy" src="${esc(p.url)}" alt="${esc(p.file_name || '')}"></a>
    <figcaption>🕒 ${fmtTime(p.created_at)}<br>${esc(p.uploaded_by || '')}</figcaption></figure>`;
}

async function renderDetail(container, reportId) {
  container.innerHTML = '<div class="hint">กำลังโหลด...</div>';
  const [r, p, l] = await Promise.all([
    sb.from('unsafe_reports').select('*').eq('id', reportId).single(),
    sb.from('unsafe_photos').select('*').eq('report_id', reportId).order('created_at'),
    sb.from('unsafe_logs').select('*').eq('report_id', reportId).order('created_at')
  ]);
  const err = r.error || p.error || l.error;
  if (err) { container.innerHTML = `<div class="msg err">${esc(err.message)}</div>`; throw err; }
  const report = r.data, photos = p.data, logs = l.data;

  const before = photos.filter(x => x.stage === 'before');
  const afterAll = photos.filter(x => x.stage === 'after');
  const rounds = [...new Set(afterAll.map(x => x.round))].sort((a, b) => b - a);
  const latest = rounds[0];
  const latestPhotos = afterAll.filter(x => x.round === latest);
  const olderRounds = rounds.slice(1);
  const late = report.due_date && report.status !== 'closed' && report.due_date < todayBKK();

  container.innerHTML = `
    <div class="card">
      <div class="big-no">${esc(report.report_no)}</div>
      <div>
        <span class="badge">${report.type ? TYPE_LABEL[report.type] : 'ยังไม่จัดประเภท'}</span>
        ${report.priority ? `<span class="badge p-${report.priority}">${PRIORITY[report.priority].label} · ${PRIORITY[report.priority].days} วัน</span>` : ''}
        <span class="badge s-${report.status}">${STATUS[report.status]}</span>
        ${late ? '<span class="badge late">เลยกำหนด</span>' : ''}
      </div>
      <div class="grid">
        <div><div class="k">ผู้แจ้ง</div>${esc(report.reporter_name)} (${esc(report.reporter_id)})</div>
        <div><div class="k">แผนก</div>${esc(report.department || '-')}</div>
        <div><div class="k">พื้นที่</div>${esc(report.area)}</div>
        <div><div class="k">ตำแหน่ง</div>${esc(report.position_detail || '-')}</div>
        <div><div class="k">แจ้งเมื่อ</div>${fmtTime(report.created_at)}</div>
        ${report.due_date ? `<div><div class="k">กำหนดแก้ไขภายใน</div>${fmtDate(report.due_date)}</div>` : ''}
        ${report.forward_to ? `<div><div class="k">ส่งต่อ</div>${esc(report.forward_to)}</div>` : ''}
        ${report.classified_at ? `<div><div class="k">จัดประเภทโดย</div>${esc(report.classified_by || '-')} · ${fmtTime(report.classified_at)}</div>` : ''}
        ${report.ref_no && report.ref_no !== report.report_no ? `<div><div class="k">เลขอ้างอิงตอนแจ้ง</div>${esc(report.ref_no)}</div>` : ''}
        ${report.closed_at ? `<div><div class="k">ปิดงานเมื่อ</div>${fmtTime(report.closed_at)}</div>` : ''}
      </div>
      <div class="k" style="color:var(--mut);font-size:12px">รายละเอียด</div>
      <div style="white-space:pre-wrap">${esc(report.detail)}</div>
      ${report.rework_count
        ? `<div class="msg warn">⚠ เลขที่งานนี้ถูกส่งกลับให้แก้ไขแล้ว <b>${report.rework_count} ครั้ง</b></div>`
        : `<div class="hint" style="margin-top:8px">ยังไม่เคยถูกส่งกลับให้แก้ไข (0 ครั้ง)</div>`}
    </div>

    <div class="card">
      <h3>เปรียบเทียบรูปก่อน / หลัง</h3>
      <div class="compare">
        <div class="col"><h4>ก่อนแก้ไข</h4>${before.map(figureHtml).join('') || '<div class="hint">ไม่มีรูป</div>'}</div>
        <div class="col"><h4>หลังแก้ไข${latest !== undefined ? ` (ครั้งที่ ${latest + 1})` : ''}</h4>
          ${latestPhotos.map(figureHtml).join('') || '<div class="hint">ยังไม่มีรูปหลังแก้ไข</div>'}</div>
      </div>
      ${olderRounds.map(rd => `<details><summary>รูปหลังแก้ไขครั้งที่ ${rd + 1} (ก่อนถูกส่งกลับ)</summary>
        <div class="compare" style="margin-top:8px"><div>${afterAll.filter(x => x.round === rd).map(figureHtml).join('')}</div></div></details>`).join('')}
    </div>

    <div class="card">
      <h3>ประวัติการดำเนินการ (Timestamp)</h3>
      <ul class="timeline">
        ${logs.map(g => `<li>
          <div class="t">🕒 ${fmtTime(g.created_at)}</div>
          <b>${LOG_LABEL[g.action] || esc(g.action)}${g.action === 'send_back' ? ` (ครั้งที่ ${g.round})` : ''}</b>
          — ${esc(g.actor_name || '')} ${g.actor_id ? '(' + esc(g.actor_id) + ')' : ''}
          ${g.note ? `<div>หมายเหตุ: ${esc(g.note)}</div>` : ''}</li>`).join('')}
      </ul>
    </div>`;
  return { report, photos, logs };
}

// เรียก RPC เปลี่ยนสถานะ
async function transition(reportId, action, actor, note) {
  const { data, error } = await sb.rpc('unsafe_transition', {
    p_report_id: reportId, p_action: action,
    p_actor_id: actor.id, p_actor_name: actor.name, p_note: note || null
  });
  if (error) throw error;
  return data;
}


// ---------- แผนก / กลุ่มฝ่าย (ตาราง unsafe_departments) ----------
let _deptRows = null;
async function getDepts() {
  if (_deptRows) return _deptRows;
  const { data, error } = await sb.from('unsafe_departments').select('*').order('name');
  _deptRows = error ? [] : data;
  return _deptRows;
}
const GROUP_LABEL = { eng: 'ฝ่ายวิศวกรรม', fac: 'ฝ่ายอาคารสถานที่', prod: 'ฝ่ายผลิต', other: 'ฝ่ายอื่น ๆ', all: 'ทุกฝ่าย' };

const groupOfDept = d => d.team || 'other';

// กลุ่มฝ่ายของงาน (งานเก่าที่ยังไม่มี forward_group คำนวณจากชื่อแผนก)
function groupOfReport(r, depts) {
  if (r.forward_group) return r.forward_group;
  if (!r.forward_to) return null;
  if (r.forward_to === CFG.FORWARD_UA) return 'all';
  const d = depts.find(x => x.name === r.forward_to);
  return d ? groupOfDept(d) : 'other';
}
// ขอบเขตพนักงานที่ใช้หน้าฝ่ายได้: พนักงานในแผนกของฝ่าย + สมาชิกเพิ่มเติม (unsafe_team_members)
async function teamScope(team) {
  const deptIds = (await getDepts()).filter(d => groupOfDept(d) === team).map(d => d.id);
  const { data } = await sb.from('unsafe_team_members').select('employee_code').eq('team', team);
  return { deptIds, codes: (data || []).map(x => x.employee_code) };
}

// ดึงรายงานทั้งหมด (แบ่งหน้าละ 1000)
async function fetchAllReports() {
  let out = [], from = 0;
  for (;;) {
    const { data, error } = await sb.from('unsafe_reports').select('*')
      .order('created_at', { ascending: false }).range(from, from + 999);
    if (error) throw error;
    out = out.concat(data);
    if (data.length < 1000) break;
    from += 1000;
  }
  return out;
}
const bkkDate = ts => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

// ---------- เมนู ----------
(function renderNav() {
  const el = document.getElementById('nav');
  if (!el) return;
  const links = [
    ['index', 'แจ้งเหตุ'], ['inspector', 'ผู้ตรวจสอบ'],
    ['engineering', 'วิศวกรรม'], ['facilities', 'อาคารสถานที่'], ['production', 'ผลิต'], ['others', 'ฝ่ายอื่น ๆ'],
    ['dashboard', 'Dashboard'], ['reports', 'รายงาน'], ['settings', 'ตั้งค่า']
  ];
  const cur = location.pathname.replace(/\.html$/, '').split('/').pop() || 'index';
  el.innerHTML = links.map(([h, l]) => `<a href="${h}.html"${h === cur ? ' class="active"' : ''}>${l}</a>`).join('');
})();

// ---------- footer ทุกหน้า ----------
(function renderFooter() {
  if (document.querySelector('.foot')) return;
  const f = document.createElement('footer');
  f.className = 'foot';
  f.innerHTML = 'รายงาน Unsafe<span class="sep">|</span>ใช้ภายในบริษัทเท่านั้น<span class="sep">|</span>พัฒนาโดย <b>Sarawut.C</b>';
  document.body.appendChild(f);
})();
