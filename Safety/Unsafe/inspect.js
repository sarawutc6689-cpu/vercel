// หน้าผู้ตรวจสอบ (inspector.html)
const actor = initActor($('#actorInput'), $('#actorList'), $('#actorInfo'));
const FILTERS = {
  new: ['new'],
  fixed: ['fixed'],
  active: ['new', 'open', 'in_progress', 'fixed', 'rework'],
  closed: ['closed'],
  all: ['new', 'open', 'in_progress', 'fixed', 'rework', 'closed']
};
let selected = null;

// รายชื่อแผนกสำหรับ "ส่งต่อ" — ดึงจากตาราง departments (ตัดแผนก placeholder "ว่าง"/code Free ออก)
let deptCache = null;
async function loadDepts() {
  if (deptCache) return deptCache;
  try {
    const { data, error } = await sb.from(CFG.DEPT_TABLE).select('*').order(CFG.DEPT_NAME_COL);
    if (error) throw error;
    deptCache = (data || [])
      .filter(d => d.code !== 'Free' && d[CFG.DEPT_NAME_COL])
      .map(d => String(d[CFG.DEPT_NAME_COL]));
  } catch (e) { deptCache = []; }
  if (!deptCache.length) deptCache = [...CFG.FORWARD_UC];   // อ่านตารางไม่ได้ → ใช้รายการสำรองใน config.js
  return deptCache;
}

const refreshList = () => loadList($('#list'), FILTERS[$('#filter').value], openReport, selected);
$('#filter').onchange = refreshList;
refreshList();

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
      const opts = (await loadDepts()).map(d => `<option>${esc(d)}</option>`).join('');
      // UA: ค่าเริ่มต้นคือ "ทุกฝ่าย" (ตามผังงาน) แต่เลือกแผนกเฉพาะได้ / UC: ต้องเลือกแผนก
      fwd.innerHTML = (t === 'UA' ? `<option>${esc(CFG.FORWARD_UA)}</option>` : '<option value="">— เลือกแผนก —</option>') + opts;
      fwd.disabled = false;
    };
    setForward(null);
    act.querySelectorAll('input[name=type]').forEach(r => r.onchange = () => setForward(r.value));

    $('#btnClassify').onclick = async () => {
      showMsg(msg, '');
      const a = actor.get();
      if (!a) return showMsg(msg, 'กรุณาเลือกชื่อผู้ตรวจสอบด้านบนก่อน');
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
    if (!a) return showMsg(msg, 'กรุณาเลือกชื่อผู้ตรวจสอบด้านบนก่อน');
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
