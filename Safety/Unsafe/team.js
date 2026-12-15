// หน้าประจำฝ่าย (engineering / facilities / production / others) — ใช้ window.TEAM = eng|fac|prod|other
const TEAM = window.TEAM;
const TEAM_LABEL = CFG.TEAMS[TEAM].label;
const actor = initActor($('#actorInput'), $('#actorList'), $('#actorInfo'), {
  key: 'unsafe_actor_' + TEAM,
  getScope: () => teamScope(TEAM)             // กรอกรหัสได้เฉพาะพนักงานของฝ่ายนี้
});
(async () => {
  const names = (await getDepts()).filter(d => groupOfDept(d) === TEAM).map(d => d.code || d.name);
  const { codes } = await teamScope(TEAM);
  $('#scope').textContent = 'เฉพาะพนักงานแผนก: ' + (names.join(' / ') || '(ยังไม่มีแผนก)') +
    (codes.length ? ` + สมาชิกเพิ่มเติม ${codes.length} คน` : '') + ' · ตั้งค่าได้ที่หน้า "ตั้งค่า"';
})();

const WORK_STATUSES = ['open', 'in_progress', 'rework'];
let selected = null;

// แสดงเฉพาะงานที่ส่งถึงฝ่ายนี้ (หรือส่งถึงทุกฝ่าย)
async function teamFilter(rows) {
  const depts = await getDepts();
  return rows.filter(r => { const g = groupOfReport(r, depts); return g === TEAM || g === 'all'; });
}
const refreshList = () => loadList($('#list'), WORK_STATUSES, openReport, selected, teamFilter);
refreshList();

async function openReport(id) {
  selected = id;
  $('#detail').hidden = false;
  refreshList();
  const { report, photos } = await renderDetail($('#detailBody'), id);
  const act = $('#actions');

  if (!WORK_STATUSES.includes(report.status)) {
    act.innerHTML = `<div class="msg info">งานนี้อยู่สถานะ "${STATUS[report.status]}" — ไม่ต้องดำเนินการในหน้านี้</div>`;
    return;
  }

  const existing = photos.filter(p => p.stage === 'after' && p.round === report.rework_count).length;
  act.innerHTML = `
    <div class="card">
      <h3>บันทึกการทำงาน${report.status === 'rework' ? ` <span class="badge s-rework">แก้ไขครั้งที่ ${report.rework_count + 1}</span>` : ''}</h3>
      <label>หมายเหตุ</label>
      <textarea id="note" placeholder="รายละเอียดการแก้ไข / ปัญหาที่พบ (ไม่บังคับ)"></textarea>
      ${existing
        ? `<div class="msg info">มีรูปหลังแก้ไขของรอบนี้บันทึกไว้แล้ว ${existing} รูป</div>`
        : `<label>รูปหลังแก้ไข (บังคับ 1–2 รูป) <span class="req">*</span></label><div id="photos"></div>`}
      <div id="msg" class="msg" hidden></div>
      <div class="btns">
        <button id="btnStart" class="btn warn" ${report.status === 'in_progress' ? 'disabled' : ''}>
          ${report.status === 'in_progress' ? '⏳ กำลังดำเนินการอยู่' : '▶ กำลังดำเนินการ'}</button>
        <button id="btnFinish" class="btn ok">✔ เสร็จสิ้น</button>
      </div>
    </div>`;

  const picker = existing ? null : createPhotoPicker($('#photos'), { max: 2 });
  const msg = $('#msg');
  const uploaded = new Set();

  const guard = async fn => {
    showMsg(msg, '');
    const a = actor.get();
    if (!a) return showMsg(msg, `กรุณากรอกรหัสพนักงานของ${TEAM_LABEL}ด้านบนก่อน`);
    const btns = act.querySelectorAll('button');
    btns.forEach(b => b.disabled = true);
    try { await fn(a); }
    catch (e) { showMsg(msg, 'เกิดข้อผิดพลาด: ' + (e.message || e)); btns.forEach(b => b.disabled = false); }
  };

  $('#btnStart').onclick = () => guard(async a => {
    await transition(id, 'start', a, $('#note').value);
    await refreshList(); await openReport(id);
  });

  $('#btnFinish').onclick = () => guard(async a => {
    if (picker && picker.count() < 1) throw new Error('ต้องแนบรูปหลังแก้ไขอย่างน้อย 1 รูป');
    if (picker) await uploadPhotos(picker.blobs(), report, 'after', report.rework_count, a, uploaded);
    await transition(id, 'finish', a, $('#note').value);
    selected = null;
    await refreshList();
    $('#detailBody').innerHTML = '';
    act.innerHTML = `<div class="msg ok">✅ บันทึกเรียบร้อย — ส่ง ${esc(report.report_no)} ให้ผู้ตรวจสอบแล้ว</div>`;
  });
}
