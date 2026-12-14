// หน้าผู้ตรวจสอบ (inspector.html)
// ผู้ปฏิบัติ = ผู้ใช้ที่ล็อกอินด้วย Supabase Auth
let currentActor = null;
const actor = { get: () => currentActor };
const FILTERS = {
  new: ['new'],
  fixed: ['fixed'],
  active: ['new', 'open', 'in_progress', 'fixed', 'rework'],
  closed: ['closed'],
  all: ['new', 'open', 'in_progress', 'fixed', 'rework', 'closed']
};
let selected = null;

// รายชื่อแผนกสำหรับ "ส่งต่อ" — ดึงจากตาราง departments (ตัดแผนก placeholder "ว่าง"/code Free ออก)
async function loadDepts() {
  const rows = (await getDepts()).filter(d => d.code !== 'Free' && d[CFG.DEPT_NAME_COL]);
  return rows.map(d => ({ name: String(d[CFG.DEPT_NAME_COL]), group: groupOfDept(d) }));
}

const refreshList = () => loadList($('#list'), FILTERS[$('#filter').value], openReport, selected);
$('#filter').onchange = refreshList;

// ---------- เข้าสู่ระบบ ----------
function applyUser(user) {
  $('#loading').hidden = true;
  if (user) {
    const meta = user.user_metadata || {};
    currentActor = { id: user.email, name: meta.full_name || meta.name || user.email };
    $('#whoami').textContent = currentActor.name + (currentActor.name !== user.email ? ` (${user.email})` : '');
    $('#loginBox').hidden = true;
    $('#appBox').hidden = false;
    refreshList();
  } else {
    currentActor = null; selected = null;
    $('#appBox').hidden = true;
    $('#detail').hidden = true;
    $('#loginBox').hidden = false;
  }
}
const loginMsg = $('#loginMsg');
const thaiAuthError = m => /invalid login credentials/i.test(m) ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  : /email not confirmed/i.test(m) ? 'อีเมลนี้ยังไม่ได้ยืนยัน — ให้ผู้ดูแลกด Confirm ใน Authentication > Users'
  : /signups not allowed|not allowed/i.test(m) ? 'อีเมลนี้ยังไม่ได้รับอนุญาตให้ใช้งาน'
  : m;

$('#loginBox').addEventListener('submit', async ev => {
  ev.preventDefault();
  showMsg(loginMsg, '');
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#password').value });
  if (error) showMsg(loginMsg, thaiAuthError(error.message));
});
$('#btnMagic').onclick = async () => {
  const email = $('#email').value.trim();
  if (!email) return showMsg(loginMsg, 'กรุณากรอกอีเมลก่อน');
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  showMsg(loginMsg, error ? thaiAuthError(error.message) : 'ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว — เปิดลิงก์ในอีเมลเพื่อเข้าใช้งาน', error ? 'err' : 'ok');
};
$('#btnLogout').onclick = () => sb.auth.signOut();

sb.auth.onAuthStateChange((_e, session) => applyUser(session && session.user));
sb.auth.getSession().then(({ data }) => applyUser(data.session && data.session.user));

async function openReport(id) {
  selected = id;
  $('#detail').hidden = false;
  refreshList();
  const { report } = await renderDetail($('#detailBody'), id);
  const act = $('#actions');

  // ---- งานใหม่: ผู้ตรวจสอบจัดประเภท UC/UA + ลำดับความสำคัญ + ส่งต่อฝ่าย ----
  if (report.status === 'new') {
    act.innerHTML = `
      <div class="card">
        <h3>จัดประเภทและกำหนดลำดับความสำคัญ</h3>
        <label>ประเภท <span class="req">*</span></label>
        <div class="radio-row">
          <label><input type="radio" name="type" value="UC"> <b>UC</b> — สภาพการณ์ไม่ปลอดภัย</label>
          <label><input type="radio" name="type" value="UA"> <b>UA</b> — การกระทำไม่ปลอดภัย</label>
        </div>
        <label>ลำดับความสำคัญ <span class="req">*</span></label>
        <select id="priority">
          <option value="">— เลือก —</option>
          ${Object.entries(PRIORITY).map(([k, v]) => `<option value="${k}">${v.label} — แก้ไขภายใน ${v.days} วัน</option>`).join('')}
        </select>
        <label>ส่งต่อ <span class="req">*</span></label>
        <select id="forward" disabled></select>
        <label>หมายเหตุ</label>
        <textarea id="note" placeholder="ข้อสังเกตเพิ่มเติม (ไม่บังคับ)"></textarea>
        <div id="msg" class="msg" hidden></div>
        <div class="btns"><button id="btnClassify" class="btn">✔ จัดประเภทและส่งต่อ</button></div>
        <div class="hint">เมื่อจัดประเภทแล้ว ระบบจะออกเลขที่งาน SF-UC/UA-วันที่แจ้ง-ลำดับ และนับกำหนดแก้ไขจากวันนี้</div>
      </div>`;
    const msg = $('#msg'), fwd = $('#forward');
    const setForward = async t => {
      if (!t) {
        fwd.innerHTML = '<option value="">เลือกประเภทก่อน</option>';
        fwd.disabled = true;
        return;
      }
      fwd.disabled = true;
      fwd.innerHTML = '<option value="">กำลังโหลดแผนก...</option>';
      // UC → เฉพาะแผนกของ 3 ฝ่าย (วิศวกรรม / อาคารสถานที่ / ผลิต) · UA → เฉพาะแผนกที่เหลือ
      const allowed = t === 'UC' ? ['eng', 'fac', 'prod'] : ['other'];
      const list = (await loadDepts()).filter(d => allowed.includes(d.group));
      const opts = list.map(d => `<option value="${esc(d.name)}" data-group="${d.group}">${esc(d.name)} · ${GROUP_LABEL[d.group]}</option>`).join('');
      fwd.innerHTML = '<option value="">— เลือกแผนก —</option>' + opts;
      if (!list.length) fwd.innerHTML = '<option value="">ไม่พบแผนก — ตรวจ TEAMS ใน config.js</option>';
      fwd.disabled = false;
    };
    setForward(null);
    act.querySelectorAll('input[name=type]').forEach(r => r.onchange = () => setForward(r.value));

    $('#btnClassify').onclick = async () => {
      showMsg(msg, '');
      const a = actor.get();
      if (!a) return showMsg(msg, 'กรุณาเข้าสู่ระบบก่อน');
      const type = (act.querySelector('input[name=type]:checked') || {}).value;
      const priority = $('#priority').value;
      if (!type) return showMsg(msg, 'กรุณาเลือกประเภท UC หรือ UA');
      if (!priority) return showMsg(msg, 'กรุณาเลือกลำดับความสำคัญ');
      if (!fwd.value) return showMsg(msg, 'กรุณาเลือกแผนกที่ส่งต่อ');
      const btns = act.querySelectorAll('button');
      btns.forEach(b => b.disabled = true);
      try {
        const { error } = await sb.rpc('unsafe_classify', {
          p_report_id: id, p_type: type, p_priority: priority,
          p_forward_to: fwd.value,
          p_forward_group: fwd.selectedOptions[0].dataset.group,
          p_actor_id: a.id, p_actor_name: a.name, p_note: $('#note').value || null
        });
        if (error) throw error;
        await refreshList();
        await openReport(id);
      } catch (e) {
        showMsg(msg, 'เกิดข้อผิดพลาด: ' + (e.message || e));
        btns.forEach(b => b.disabled = false);
      }
    };
    return;
  }

  if (report.status !== 'fixed') {
    act.innerHTML = report.status === 'closed'
      ? '<div class="msg ok">งานนี้ปิดเรียบร้อยแล้ว</div>'
      : `<div class="msg info">งานนี้อยู่สถานะ "${STATUS[report.status]}" — ยังรออยู่ที่ช่าง</div>`;
    return;
  }

  act.innerHTML = `
    <div class="card">
      <h3>ผลการตรวจสอบ</h3>
      <div class="msg info">ช่างแจ้งแก้ไขเสร็จแล้ว · งานนี้ถูกส่งกลับแก้ไขมาแล้ว <b>${report.rework_count}</b> ครั้ง</div>
      <label>หมายเหตุ <span class="hint" style="display:inline">(บังคับเมื่อส่งกลับแก้ไข)</span></label>
      <textarea id="note" placeholder="ผลการตรวจสอบ / สิ่งที่ต้องแก้ไขเพิ่ม"></textarea>
      <div id="msg" class="msg" hidden></div>
      <div class="btns">
        <button id="btnClose" class="btn ok">✔ เสร็จสิ้น (ไม่ต้องแก้ไขเพิ่ม)</button>
        <button id="btnBack" class="btn danger">↩ ส่งกลับแก้ไข (ครั้งที่ ${report.rework_count + 1})</button>
      </div>
      <div class="hint">เมื่อส่งกลับ ระบบใช้เลขที่งานเดิมและนับจำนวนครั้งการแก้ไขให้อัตโนมัติ</div>
    </div>`;

  const msg = $('#msg');
  const run = (action, needNote) => async () => {
    showMsg(msg, '');
    const a = actor.get();
    if (!a) return showMsg(msg, 'กรุณาเข้าสู่ระบบก่อน');
    const note = $('#note').value.trim();
    if (needNote && !note) return showMsg(msg, 'กรุณาระบุหมายเหตุเมื่อส่งกลับแก้ไข');
    const btns = act.querySelectorAll('button');
    btns.forEach(b => b.disabled = true);
    try {
      await transition(id, action, a, note);
      await refreshList();
      await openReport(id);
    } catch (e) {
      showMsg(msg, 'เกิดข้อผิดพลาด: ' + (e.message || e));
      btns.forEach(b => b.disabled = false);
    }
  };
  $('#btnClose').onclick = run('close', false);
  $('#btnBack').onclick = run('send_back', true);
}
