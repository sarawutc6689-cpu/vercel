// รายงาน + ส่งออก CSV
let ALL = [], DEPTS = [], VIEW = [];
const SHOW_MAX = 500;

$('#grp').innerHTML = '<option value="">ทุกฝ่าย</option>' + Object.entries(GROUP_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#pri').innerHTML = '<option value="">ทั้งหมด</option>' + Object.entries(PRIORITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
$('#sts').innerHTML = '<option value="">ทั้งหมด</option>' + Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('#from').value = new Date(Date.now() - 90 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
$('#to').value = todayBKK();
['from', 'to', 'grp', 'typ', 'pri', 'sts'].forEach(i => $('#' + i).onchange = render);
$('#q').oninput = render;

const COLS = [
  ['เลขที่งาน', r => r.report_no], ['เลขอ้างอิง', r => r.ref_no],
  ['ประเภท', r => r.type || ''], ['ความสำคัญ', r => r.priority ? PRIORITY[r.priority].label : ''],
  ['สถานะ', r => STATUS[r.status]], ['ส่งต่อ', r => r.forward_to || ''],
  ['ผู้แจ้ง', r => `${r.reporter_id || ''} ${r.reporter_name || ''}`.trim()], ['แผนกผู้แจ้ง', r => r.department || ''],
  ['พื้นที่', r => r.area], ['ตำแหน่ง', r => r.position_detail || ''], ['รายละเอียด', r => r.detail],
  ['แจ้งเมื่อ', r => fmtTime(r.created_at)], ['จัดประเภทเมื่อ', r => r.classified_at ? fmtTime(r.classified_at) : ''],
  ['กำหนดแก้ไข', r => r.due_date || ''], ['ปิดงานเมื่อ', r => r.closed_at ? fmtTime(r.closed_at) : ''],
  ['แก้ไขซ้ำ (ครั้ง)', r => r.rework_count]
];
$('#thead').innerHTML = COLS.map(c => `<th>${c[0]}</th>`).join('');

function render() {
  const from = $('#from').value, to = $('#to').value, grp = $('#grp').value, typ = $('#typ').value,
        pri = $('#pri').value, sts = $('#sts').value, q = $('#q').value.trim().toLowerCase();
  VIEW = ALL.filter(r => {
    const d = bkkDate(r.created_at);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (typ && r.type !== typ) return false;
    if (pri && r.priority !== pri) return false;
    if (sts && r.status !== sts) return false;
    if (grp && groupOfReport(r, DEPTS) !== grp) return false;
    if (q && !`${r.report_no} ${r.area} ${r.reporter_name} ${r.reporter_id} ${r.detail}`.toLowerCase().includes(q)) return false;
    return true;
  });
  $('#count').textContent = `พบ ${VIEW.length} รายการ` + (VIEW.length > SHOW_MAX ? ` (แสดง ${SHOW_MAX} รายการแรก — ไฟล์ CSV มีครบทุกรายการ)` : '');
  const today = todayBKK();
  $('#tbody').innerHTML = VIEW.slice(0, SHOW_MAX).map(r => {
    const late = r.due_date && r.due_date < today && r.status !== 'closed' && r.status !== 'new';
    return '<tr' + (late ? ' style="background:#fff3f1"' : '') + '>' + COLS.map((c, i) =>
      `<td${i === 0 || i >= 11 ? ' class="nw"' : ''}>${esc(c[1](r))}</td>`).join('') + '</tr>';
  }).join('');
}

$('#csv').onclick = () => {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [COLS.map(c => q(c[0])).join(',')].concat(VIEW.map(r => COLS.map(c => q(c[1](r))).join(','))).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });   // BOM ให้ Excel อ่านภาษาไทยได้
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `unsafe-report-${todayBKK()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

(async () => {
  try { [DEPTS, ALL] = await Promise.all([getDepts(), fetchAllReports()]); render(); }
  catch (e) { showMsg($('#msg'), 'โหลดข้อมูลไม่ได้: ' + (e.message || e)); }
})();
