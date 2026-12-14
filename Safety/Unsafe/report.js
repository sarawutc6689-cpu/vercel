// หน้าแจ้งเหตุ (index.html)
let emp = null;
let report = null;            // เก็บงานที่สร้างแล้ว เผื่ออัปโหลดรูปพลาดแล้วกดส่งซ้ำ
const uploaded = new Set();

createEmployeePicker($('#empInput'), $('#empList'), e => {
  emp = e;
  $('#empInfo').textContent = e ? `✔ ${e.name}${e.department ? ' · แผนก ' + e.department : ''}` : '';
});
const photos = createPhotoPicker($('#photos'), { max: 2 });

// ตัวเลือกพื้นที่จากตาราง sub_areas (ถ้าอ่านไม่ได้ก็พิมพ์เองได้)
(async () => {
  try {
    const { data } = await sb.from('sub_areas').select('*').limit(500);
    const col = CFG.SUBAREA_NAME_COL;
    const names = [...new Set((data || []).map(r => r[col]).filter(Boolean))];
    $('#areaList').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  } catch (e) { /* ไม่เป็นไร */ }
})();

$('#form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#msg');
  showMsg(msg, '');
  if (!emp) return showMsg(msg, 'กรุณาเลือกพนักงานผู้แจ้งจากรายการที่ค้นหา');
  if (photos.count() < 1) return showMsg(msg, 'ต้องแนบรูปอย่างน้อย 1 รูป');

  const btn = $('#submit');
  btn.disabled = true; btn.textContent = 'กำลังส่ง...';
  try {
    if (!report) {
      const { data, error } = await sb.rpc('create_unsafe_report', {
        p_type: document.querySelector('input[name=type]:checked').value,
        p_reporter_id: emp.id, p_reporter_name: emp.name, p_department: emp.department,
        p_area: $('#area').value, p_position: $('#pos').value,
        p_detail: $('#detail').value, p_priority: $('#priority').value
      });
      if (error) throw error;
      report = data;
    }
    await uploadPhotos(photos.blobs(), report, 'before', 0, emp, uploaded);

    $('#form').hidden = true;
    $('#done').hidden = false;
    $('#doneNo').textContent = report.report_no;
    $('#doneInfo').textContent = `บันทึกเมื่อ ${fmtTime(report.created_at)} · กำหนดแก้ไขภายใน ${fmtDate(report.due_date)}`;
  } catch (err) {
    showMsg(msg, 'เกิดข้อผิดพลาด: ' + (err.message || err) +
      (report ? `\n(สร้างเลขที่งาน ${report.report_no} แล้ว — กด "ส่งรายงาน" อีกครั้งเพื่ออัปโหลดรูปต่อ)` : ''));
    btn.disabled = false; btn.textContent = 'ส่งรายงาน';
  }
});
