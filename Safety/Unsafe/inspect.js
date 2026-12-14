// หน้าผู้ตรวจสอบ (inspector.html)
const actor = initActor($('#actorInput'), $('#actorList'), $('#actorInfo'));
const FILTERS = {
  fixed: ['fixed'],
  active: ['open', 'in_progress', 'fixed', 'rework'],
  closed: ['closed'],
  all: ['open', 'in_progress', 'fixed', 'rework', 'closed']
};
let selected = null;

const refreshList = () => loadList($('#list'), FILTERS[$('#filter').value], openReport, selected);
$('#filter').onchange = refreshList;
refreshList();

async function openReport(id) {
  selected = id;
  $('#detail').hidden = false;
  refreshList();
  const { report } = await renderDetail($('#detailBody'), id);
  const act = $('#actions');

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
