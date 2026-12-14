// Dashboard
let ALL = [], DEPTS = [];
const daysAgo = n => { const d = new Date(Date.now() - n * 864e5); return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); };
$('#from').value = daysAgo(90);
$('#to').value = todayBKK();
$('#grp').innerHTML = '<option value="">ทุกฝ่าย</option>' +
  Object.entries(GROUP_LABEL).filter(([k]) => k !== 'all').map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
['from', 'to', 'grp', 'typ'].forEach(i => $('#' + i).onchange = render);

function bars(el, rows, cls = '') {
  const max = Math.max(1, ...rows.map(r => r.value));
  el.innerHTML = rows.length ? rows.map(r => `
    <div class="row"><div title="${esc(r.label)}">${esc(r.label)}</div>
      <div class="track"><div class="fill ${r.cls || cls}" style="width:${(r.value / max) * 100}%"></div></div>
      <div class="n">${r.value}</div></div>`).join('') : '<div class="hint">ไม่มีข้อมูล</div>';
}

function render() {
  const from = $('#from').value, to = $('#to').value, grp = $('#grp').value, typ = $('#typ').value;
  const today = todayBKK();
  const rows = ALL.filter(r => {
    const d = bkkDate(r.created_at);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (typ && r.type !== typ) return false;
    if (grp) { const g = groupOfReport(r, DEPTS); if (g !== grp && g !== 'all') return false; }
    return true;
  });

  const closed = rows.filter(r => r.status === 'closed');
  const overdue = rows.filter(r => r.due_date && r.due_date < today && ['open', 'in_progress', 'rework', 'fixed'].includes(r.status));
  const onTime = closed.filter(r => r.due_date && bkkDate(r.closed_at) <= r.due_date).length;
  const closedWithDue = closed.filter(r => r.due_date).length;
  const avgDays = closed.length ? closed.reduce((s, r) => s + (new Date(r.closed_at) - new Date(r.created_at)) / 864e5, 0) / closed.length : null;
  const cnt = s => rows.filter(r => s.includes(r.status)).length;

  $('#kpis').innerHTML = [
    ['งานทั้งหมด', rows.length, ''],
    ['รอจัดประเภท', cnt(['new']), cnt(['new']) ? 'bad' : ''],
    ['กำลังแก้ไข', cnt(['open', 'in_progress', 'rework']), ''],
    ['รอตรวจสอบ', cnt(['fixed']), ''],
    ['เสร็จสิ้น', closed.length, 'good'],
    ['เลยกำหนด', overdue.length, overdue.length ? 'bad' : 'good'],
    ['ปิดตรงเวลา', closedWithDue ? Math.round(onTime / closedWithDue * 100) + '%' : '-', ''],
    ['เวลาปิดงานเฉลี่ย', avgDays == null ? '-' : avgDays.toFixed(1) + ' วัน', ''],
    ['ส่งกลับแก้ไข (ครั้ง)', rows.reduce((s, r) => s + r.rework_count, 0), '']
  ].map(([l, v, c]) => `<div class="kpi ${c}"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');

  bars($('#bStatus'), Object.entries(STATUS).map(([k, l]) => ({ label: l, value: rows.filter(r => r.status === k).length })));
  bars($('#bPri'), Object.entries(PRIORITY).map(([k, v]) => ({ label: `${v.label} (${v.days} วัน)`, value: rows.filter(r => r.priority === k).length })), 'alt');
  bars($('#bType'), [
    { label: 'UC สภาพการณ์ไม่ปลอดภัย', value: rows.filter(r => r.type === 'UC').length },
    { label: 'UA การกระทำไม่ปลอดภัย', value: rows.filter(r => r.type === 'UA').length },
    { label: 'ยังไม่จัดประเภท', value: rows.filter(r => !r.type).length }
  ]);
  const open = r => ['open', 'in_progress', 'rework', 'fixed'].includes(r.status);
  bars($('#bGrp'), Object.entries(GROUP_LABEL).map(([k, l]) => {
    const rs = rows.filter(r => groupOfReport(r, DEPTS) === k);
    return { label: `${l}  (${rs.length})`, value: rs.filter(open).length };
  }), 'alt');

  const months = {};
  rows.forEach(r => {
    const m = bkkDate(r.created_at).slice(0, 7); (months[m] ||= { c: 0, x: 0 }).c++;
    if (r.closed_at) { const mc = bkkDate(r.closed_at).slice(0, 7); (months[mc] ||= { c: 0, x: 0 }).x++; }
  });
  const mk = Object.keys(months).sort();
  const mrows = []; mk.forEach(m => { mrows.push({ label: m + ' แจ้ง', value: months[m].c }); mrows.push({ label: m + ' ปิดงาน', value: months[m].x, cls: 'ok' }); });
  bars($('#bMonth'), mrows);

  const areas = {}; rows.forEach(r => areas[r.area] = (areas[r.area] || 0) + 1);
  bars($('#bArea'), Object.entries(areas).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([l, v]) => ({ label: l, value: v })), 'bad');

  $('#overdue').innerHTML = overdue.length ? `<div class="tbl-wrap"><table class="t"><thead><tr>
      <th>เลขที่งาน</th><th>ความสำคัญ</th><th>สถานะ</th><th>ส่งต่อ</th><th>พื้นที่</th><th>กำหนด</th><th>เกิน (วัน)</th></tr></thead><tbody>` +
    overdue.sort((a, b) => a.due_date.localeCompare(b.due_date)).map(r => `<tr>
      <td class="nw"><b>${esc(r.report_no)}</b></td><td>${r.priority ? PRIORITY[r.priority].label : '-'}</td><td>${STATUS[r.status]}</td>
      <td>${esc(r.forward_to || '-')}</td><td>${esc(r.area)}</td><td class="nw">${fmtDate(r.due_date)}</td>
      <td class="nw">${Math.round((new Date(today) - new Date(r.due_date)) / 864e5)}</td></tr>`).join('') + '</tbody></table></div>'
    : '<div class="msg ok">ไม่มีงานเลยกำหนด 🎉</div>';
}

(async () => {
  try {
    [DEPTS, ALL] = await Promise.all([getDepts(), fetchAllReports()]);
    render();
  } catch (e) { showMsg($('#msg'), 'โหลดข้อมูลไม่ได้: ' + (e.message || e)); }
})();
