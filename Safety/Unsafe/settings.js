// หน้าตั้งค่า: เพิ่ม/แก้ไข/ลบ unsafe_departments, unsafe_areas, unsafe_team_members — เฉพาะผู้ตรวจสอบที่ล็อกอิน
const TEAM_KEYS = ['eng', 'fac', 'prod', 'other'];
const teamLabel = k => (CFG.TEAMS[k] || {}).label || k;
const teamOptions = sel => TEAM_KEYS.map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(teamLabel(k))}</option>`).join('');

function errText(e) {
  const m = e && e.message ? e.message : String(e);
  if (e && e.code === '23505') return 'ข้อมูลซ้ำกับที่มีอยู่แล้ว (รหัสหรือชื่อซ้ำ)';
  if ((e && e.code === '42501') || /row-level security|permission denied/i.test(m)) return 'ไม่มีสิทธิ์แก้ไข — ต้องล็อกอินเป็นผู้ตรวจสอบ';
  return m;
}
// ผลของ update/delete ที่ RLS กันไว้จะไม่ error แต่ได้ 0 แถว
const needRows = (data, what) => { if (!data || !data.length) throw new Error(`${what}ไม่สำเร็จ — ไม่พบข้อมูล หรือไม่มีสิทธิ์ (ต้องล็อกอินผู้ตรวจสอบ)`); };

// ---------- ตารางแก้ไขในแถว (ใช้ร่วมกันของแผนก / พื้นที่) ----------
function makeCrud({ table, body, countEl, msgEl, cols, order, noun, usage, onChange }) {
  let rows = [], editing = null;

  async function load() {
    const { data, error } = await sb.from(table).select('*').order(order);
    if (error) { showMsg(msgEl, errText(error)); return; }
    rows = data; render();
  }
  function render() {
    countEl.textContent = `ทั้งหมด ${rows.length} รายการ`;
    body.innerHTML = rows.length ? rows.map(r => r.id === editing ? editRow(r) : viewRow(r)).join('')
      : `<tr><td colspan="${cols.length + 1}" class="hint">ยังไม่มีข้อมูล</td></tr>`;
  }
  const cell = (c, r) => c.type === 'team' ? esc(teamLabel(r[c.key])) : esc(r[c.key] ?? '-');
  const viewRow = r => `<tr>${cols.map(c => `<td>${cell(c, r)}</td>`).join('')}
    <td class="nw"><button class="btn ghost sm" data-act="edit" data-id="${r.id}">แก้ไข</button>
    <button class="btn danger sm" data-act="del" data-id="${r.id}">ลบ</button></td></tr>`;
  const editRow = r => `<tr>${cols.map(c => `<td>${c.type === 'team'
      ? `<select data-k="${c.key}">${teamOptions(r[c.key])}</select>`
      : `<input data-k="${c.key}" value="${esc(r[c.key] ?? '')}">`}</td>`).join('')}
    <td class="nw"><button class="btn sm" data-act="save" data-id="${r.id}">บันทึก</button>
    <button class="btn ghost sm" data-act="cancel">ยกเลิก</button></td></tr>`;

  const collect = root => {
    const o = {};
    cols.forEach(c => {
      const el = root.querySelector(`[data-k="${c.key}"]`);
      const v = el.value.trim();
      if (c.required && !v) throw new Error(`กรุณากรอก${c.label}`);
      o[c.key] = v === '' ? null : v;
    });
    return o;
  };

  body.addEventListener('click', async ev => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act, id = btn.dataset.id, row = rows.find(r => r.id === id);
    showMsg(msgEl, '');
    try {
      if (act === 'edit') { editing = id; render(); }
      else if (act === 'cancel') { editing = null; render(); }
      else if (act === 'save') {
        const obj = collect(btn.closest('tr'));
        const { data, error } = await sb.from(table).update(obj).eq('id', id).select();
        if (error) throw error;
        needRows(data, 'บันทึก');
        editing = null; await load(); onChange && onChange();
        showMsg(msgEl, 'บันทึกแล้ว', 'ok');
      } else if (act === 'del') {
        let extra = '';
        if (usage) { const n = await usage(row); if (n) extra = `\n\nมีงานเดิมที่เกี่ยวข้อง ${n} งาน (งานเดิมยังแสดงชื่อเดิมต่อไป ไม่ถูกลบ)`; }
        if (!confirm(`ลบ${noun} "${row.name}" ?${extra}`)) return;
        const { data, error } = await sb.from(table).delete().eq('id', id).select();
        if (error) throw error;
        needRows(data, 'ลบ');
        await load(); onChange && onChange();
        showMsg(msgEl, 'ลบแล้ว', 'ok');
      }
    } catch (e) { showMsg(msgEl, errText(e)); }
  });

  return {
    load,
    async add(obj) {
      showMsg(msgEl, '');
      try {
        const { data, error } = await sb.from(table).insert(obj).select();
        if (error) throw error;
        needRows(data, 'เพิ่ม');
        await load(); onChange && onChange();
        showMsg(msgEl, 'เพิ่มแล้ว', 'ok');
        return true;
      } catch (e) { showMsg(msgEl, errText(e)); return false; }
    }
  };
}

const countReports = async (col, val) => {
  const { count } = await sb.from('unsafe_reports').select('id', { count: 'exact', head: true }).eq(col, val);
  return count || 0;
};

const dept = makeCrud({
  table: 'unsafe_departments', order: 'name', noun: 'แผนก',
  body: $('#deptBody'), countEl: $('#deptCount'), msgEl: $('#deptMsg'),
  cols: [{ key: 'code', label: 'รหัสแผนก' }, { key: 'name', label: 'ชื่อแผนก', required: true }, { key: 'team', label: 'ฝ่าย', type: 'team', required: true }],
  usage: r => countReports('forward_to', r.name),
  onChange: () => { _deptRows = null; }      // ล้างแคชรายชื่อแผนกในหน้านี้
});
const area = makeCrud({
  table: 'unsafe_areas', order: 'name', noun: 'พื้นที่',
  body: $('#areaBody'), countEl: $('#areaCount'), msgEl: $('#areaMsg'),
  cols: [{ key: 'name', label: 'ชื่อพื้นที่', required: true }],
  usage: r => countReports('area', r.name)
});

$('#deptTeam').innerHTML = teamOptions('other');
$('#memTeam').innerHTML = teamOptions('fac');

$('#deptAdd').addEventListener('submit', async ev => {
  ev.preventDefault();
  const name = $('#deptName').value.trim();
  if (!name) return showMsg($('#deptMsg'), 'กรุณากรอกชื่อแผนก');
  const ok = await dept.add({ code: $('#deptCode').value.trim() || null, name, team: $('#deptTeam').value });
  if (ok) { $('#deptCode').value = ''; $('#deptName').value = ''; }
});
$('#areaAdd').addEventListener('submit', async ev => {
  ev.preventDefault();
  const name = $('#areaName').value.trim();
  if (!name) return showMsg($('#areaMsg'), 'กรุณากรอกชื่อพื้นที่');
  if (await area.add({ name })) $('#areaName').value = '';
});

// ---------- สมาชิกฝ่ายเพิ่มเติม ----------
let memEmp = null, members = [];
createEmployeePicker($('#memInput'), $('#memList'), e => { memEmp = e; });

async function loadMembers() {
  const { data, error } = await sb.from('unsafe_team_members').select('*').order('team').order('employee_code');
  if (error) return showMsg($('#memMsg'), errText(error));
  members = data;
  const E = CFG.EMP, names = {};
  if (members.length) {
    const r = await sb.from('employees').select(`${E.id},${E.name}`).in(E.id, members.map(m => m.employee_code));
    (r.data || []).forEach(x => { names[x[E.id]] = x[E.name]; });
  }
  $('#memCount').textContent = `ทั้งหมด ${members.length} รายการ`;
  $('#memBody').innerHTML = members.length ? members.map(m => `<tr>
      <td>${esc(teamLabel(m.team))}</td><td>${esc(m.employee_code)}</td><td>${esc(names[m.employee_code] || '-')}</td>
      <td class="nw"><button class="btn danger sm" data-team="${m.team}" data-code="${esc(m.employee_code)}">ลบ</button></td></tr>`).join('')
    : '<tr><td colspan="4" class="hint">ยังไม่มีสมาชิกเพิ่มเติม</td></tr>';
}
$('#memAdd').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#memMsg'); showMsg(msg, '');
  if (!memEmp) return showMsg(msg, 'กรุณาค้นหาและเลือกพนักงานจากรายการ');
  try {
    const { data, error } = await sb.from('unsafe_team_members').insert({ team: $('#memTeam').value, employee_code: memEmp.id }).select();
    if (error) throw error;
    needRows(data, 'เพิ่ม');
    $('#memInput').value = ''; memEmp = null;
    await loadMembers(); showMsg(msg, 'เพิ่มแล้ว', 'ok');
  } catch (e) { showMsg(msg, errText(e)); }
});
$('#memBody').addEventListener('click', async ev => {
  const b = ev.target.closest('button[data-code]'); if (!b) return;
  const msg = $('#memMsg'); showMsg(msg, '');
  if (!confirm(`ลบสมาชิก ${b.dataset.code} ออกจาก${teamLabel(b.dataset.team)} ?`)) return;
  try {
    const { data, error } = await sb.from('unsafe_team_members').delete().eq('team', b.dataset.team).eq('employee_code', b.dataset.code).select();
    if (error) throw error;
    needRows(data, 'ลบ');
    await loadMembers(); showMsg(msg, 'ลบแล้ว', 'ok');
  } catch (e) { showMsg(msg, errText(e)); }
});

// ---------- แท็บ ----------
document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
  ['dept', 'area', 'member'].forEach(k => { $('#tab-' + k).hidden = k !== t.dataset.tab; });
});

// ---------- เข้าสู่ระบบ (Supabase Auth) ----------
let loaded = false;
function applyUser(user) {
  $('#loading').hidden = true;
  if (user) {
    const meta = user.user_metadata || {};
    const name = meta.full_name || meta.name || user.email;
    $('#whoami').textContent = name + (name !== user.email ? ` (${user.email})` : '');
    $('#loginBox').hidden = true;
    $('#appBox').hidden = false;
    if (!loaded) { loaded = true; dept.load(); area.load(); loadMembers(); }
  } else {
    loaded = false;
    $('#appBox').hidden = true;
    $('#loginBox').hidden = false;
  }
}
const loginMsg = $('#loginMsg');
const thaiAuthError = m => /invalid login credentials/i.test(m) ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  : /email not confirmed/i.test(m) ? 'อีเมลนี้ยังไม่ได้ยืนยัน — ให้ผู้ดูแลกด Confirm ใน Authentication > Users' : m;
$('#loginBox').addEventListener('submit', async ev => {
  ev.preventDefault(); showMsg(loginMsg, '');
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#password').value });
  if (error) showMsg(loginMsg, thaiAuthError(error.message));
});
$('#btnLogout').onclick = () => sb.auth.signOut();
sb.auth.onAuthStateChange((_e, session) => applyUser(session && session.user));
sb.auth.getSession().then(({ data }) => applyUser(data.session && data.session.user));
