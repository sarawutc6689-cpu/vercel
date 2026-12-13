/* case-simple.js — หน้ารับยอดของ Case B-F (1 ขั้น: ผู้มีสิทธิ์ของ Case นั้นกดยืนยันรับยอด)
   ใช้: CaseSimple.start({ key: 'b', page: 'case-b', title: 'Case B : ฝากวัด/แกะแบบ', dept: 'แผนกออกแบบ' })
   Case B และ C มี 3 สถานะ: รอดำเนินการ -> กำลังดำเนินการ (กดเริ่ม) -> เสร็จสิ้น (กดรับยอด)  ส่วน D/E/F ยังมี 2 สถานะ */
const CaseSimple = {
  start(cfg) {
    if (!requireLogin()) return;
    renderHeader(cfg.title);
    $('lTitle').textContent = `รายการงาน ${cfg.title}`;

    const progress = ['b', 'c'].includes(cfg.key);          // มีสถานะ "กำลังดำเนินการ"
    let jobs = [], job = null, tab = 'pend';
    const ERR = { WRONG_STAGE: 'งานนี้ถูกดำเนินการไปแล้ว (รีเฟรชรายการให้)', FORBIDDEN: 'คุณไม่มีสิทธิ์ทำรายการนี้',
                  NOT_STARTED: 'ต้องกด "เริ่มดำเนินการ" ก่อนจึงจะยืนยันเสร็จสิ้นได้' };
    const st = j => j.receipt ? 'done' : (progress && j.work) ? 'work' : 'pend';
    const PILL = { pend: 'รอดำเนินการ', work: 'กำลังดำเนินการ', done: 'เสร็จสิ้น' };
    if (progress) {
      document.head.insertAdjacentHTML('beforeend', '<style>.pill.work{background:#e0ecff;color:#1d4ed8}</style>');
      $('tPend').innerHTML = 'รอดำเนินการ (<span id="cPend">0</span>)';      // ให้ป้ายตรงกันทุกหน้า ไม่ว่า HTML ของหน้าจะเขียนไว้อย่างไร
      $('tDone').innerHTML = 'เสร็จสิ้น (<span id="cDone">0</span>)';
      if (!$('tWork')) {
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'tWork'; b.innerHTML = 'กำลังดำเนินการ (<span id="cWork">0</span>)';
        $('tPend').insertAdjacentElement('afterend', b);
      }
    }
    const errMsg = e => /FORBIDDEN/.test(e?.message || '') ? ERR.FORBIDDEN : 'บันทึกไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    const items = j => j.items.map(i => esc(i.product_name) + ' ×' + esc(i.qty) + (i.unit ? ' ' + esc(i.unit) : '')).join('<br>');

    async function load(openId) {
      try {
        jobs = await rpc('case_simple_list', { p_key: cfg.key });
        const cur = openId && jobs.find(j => j.id === openId);
        return cur ? openJob(cur) : showList();
      } catch (e) { $('list').innerHTML = `<span class="mute">${/FORBIDDEN/.test(e?.message || '') ? ERR.FORBIDDEN : 'โหลดรายการไม่สำเร็จ ลองใหม่อีกครั้ง'}</span>`; }
    }

    function showList() { job = null; $('detailView').hidden = true; $('listView').hidden = false; renderList(); }
    function renderList() {
      const q = $('filter').value.trim().toLowerCase();
      const hit = j => !q || [j.job_no, j.customer_name, j.department, j.items.map(i => i.product_name).join(' ')].join(' ').toLowerCase().includes(q);
      const g = { pend: [], work: [], done: [] };
      jobs.filter(hit).forEach(j => g[st(j)].push(j));
      $('cPend').textContent = g.pend.length; $('cDone').textContent = g.done.length;
      if (progress) $('cWork').textContent = g.work.length;
      $('tPend').classList.toggle('on', tab === 'pend'); $('tDone').classList.toggle('on', tab === 'done');
      if (progress) $('tWork').classList.toggle('on', tab === 'work');
      const rows = g[tab];
      const empty = { pend: `ไม่มีงานรอดำเนินการ (งานจะเข้าที่นี่เมื่อเลือก ${esc(cfg.title.split(' : ')[0])} ในขั้นตอนตรวจรับ / อนุมัติ)`,
                      work: 'ยังไม่มีงานที่กำลังดำเนินการ', done: 'ยังไม่มีงานที่เสร็จสิ้น' }[tab];
      $('list').innerHTML = rows.length ? rows.map(j => `<div class="q" data-id="${j.id}" tabindex="0">
          <div><span class="no">${esc(j.job_no)}</span> <span class="pill ${st(j) === 'done' ? 'ok' : st(j) === 'work' ? 'work' : ''}">${PILL[st(j)]}</span></div>
          <div>${esc(j.customer_name)} · ${j.items.map(i => esc(i.product_name) + ' ×' + i.qty).join(', ')}</div>
          <div class="mute">${j.department ? 'ส่งแผนก ' + esc(j.department) + ' · ' : ''}${fmtDate(j.created_at)}${j.work && st(j) === 'work' ? ' · เริ่มโดย ' + esc(j.work.name) : ''}</div></div>`).join('')
        : `<span class="mute">${empty}</span>`;
    }
    $('filter').oninput = renderList;
    $('tPend').onclick = () => { tab = 'pend'; renderList(); };
    $('tDone').onclick = () => { tab = 'done'; renderList(); };
    if (progress) $('tWork').onclick = () => { tab = 'work'; renderList(); };
    const openFrom = e => { const q = e.target.closest('.q'); if (q) openJob(jobs.find(j => j.id == q.dataset.id)); };
    $('list').onclick = openFrom;
    $('list').onkeydown = e => { if (e.key === 'Enter') openFrom(e); };
    $('back').onclick = () => load();

    function openJob(j) {
      job = j;
      $('listView').hidden = true; $('detailView').hidden = false; window.scrollTo(0, 0);
      $('dTitle').textContent = j.job_no;
      $('dInfo').innerHTML = `<table class="info">
        <tr><th>ลูกค้า</th><td>${esc(j.customer_name)}</td></tr>
        <tr><th>สินค้า</th><td>${items(j)}</td></tr>
        <tr><th>ประเภท</th><td>${esc(j.type)}</td></tr>
        <tr><th>ส่งแผนก</th><td>${esc(j.department || '-')}</td></tr>
        <tr><th>ผู้รับของ</th><td>${esc(j.emp_code)} ${esc(j.emp_name)} · ${fmtDate(j.created_at)}</td></tr>
        ${j.remark ? `<tr><th>หมายเหตุ</th><td>${esc(j.remark)}</td></tr>` : ''}
        ${j.hr_job_no ? `<tr><th>เลขงาน HR</th><td>${esc(j.hr_job_no)}</td></tr>` : ''}
        ${j.work ? `<tr><th>เริ่มดำเนินการ</th><td>${esc(j.work.name)} · ${fmtDate(j.work.at)}</td></tr>` : ''}
      </table>
      ${j.photos.length ? `<div class="gallery">${j.photos.map(p => `<a href="${fileUrl(p)}" target="_blank" rel="noopener"><img src="${fileUrl(p)}" alt="รูปสินค้า"></a>`).join('')}</div>` : ''}`;
      renderAction();
    }

    function renderAction() {
      const who = esc(Auth.get()?.name || '');
      if (job.receipt) {
        $('aTitle').textContent = progress ? 'เสร็จสิ้น' : 'รับยอดเรียบร้อย';
        $('action').innerHTML = `<div class="okbox">✓ ${esc(cfg.dept)}${progress ? 'ดำเนินการเสร็จสิ้นและรับยอดแล้ว' : 'รับยอดแล้ว'}<br><span class="mute">โดย ${esc(job.receipt.name)} · ${fmtDate(job.receipt.at)}</span></div>`;
        return;
      }
      if (progress && !job.work) {
        $('aTitle').textContent = `${cfg.dept}เริ่มดำเนินการ`;
        $('action').innerHTML = `<div class="mute" style="margin-bottom:12px">กดเมื่อเริ่มทำงานนี้ เพื่อให้คนอื่นเห็นว่า "กำลังดำเนินการ" ผู้ยืนยัน: <b>${who}</b> (จากบัญชีที่ล็อกอิน)</div>
          <button class="btn" id="ok">เริ่มดำเนินการ</button>`;
        $('ok').onclick = startWork;
        return;
      }
      $('aTitle').textContent = progress ? `${cfg.dept}ยืนยันเสร็จสิ้น` : `${cfg.dept}รับยอด`;
      $('action').innerHTML = `${progress ? `<div class="okbox" style="background:#e0ecff;color:#1d4ed8;margin-bottom:12px">กำลังดำเนินการ<br><span class="mute">เริ่มโดย ${esc(job.work.name)} · ${fmtDate(job.work.at)}</span></div>` : ''}
        <div class="mute" style="margin-bottom:12px">ผู้ยืนยัน: <b>${who}</b> (จากบัญชีที่ล็อกอิน)</div>
        <button class="btn" id="ok">${progress ? 'ยืนยันเสร็จสิ้น (รับยอด)' : 'ยืนยันรับยอด'}</button>`;
      $('ok').onclick = submit;
    }

    async function startWork() {
      if (!await confirmBox({ title: 'เริ่มดำเนินการ?', message: 'สถานะงานจะเปลี่ยนเป็น "กำลังดำเนินการ"',
            rows: [['งาน', job.job_no], ['ลูกค้า', job.customer_name], ['ผู้เริ่ม', Auth.get()?.name || '']], okText: 'เริ่มดำเนินการ' })) return;
      $('ok').disabled = true; $('ok').textContent = 'กำลังบันทึก...';
      try {
        const r = await rpc('case_simple_start', { p_job_id: job.id, p_key: cfg.key });
        if (!r.ok) { toast(ERR[r.error] || 'ไม่สำเร็จ', 'error'); return load(); }
        toast('เปลี่ยนสถานะเป็นกำลังดำเนินการแล้ว'); tab = 'work'; load(job.id);
      } catch (e) {
        toast(errMsg(e), 'error'); $('ok').disabled = false; $('ok').textContent = 'เริ่มดำเนินการ';
      }
    }

    async function submit() {
      const who = Auth.get()?.name || '';
      const t = progress ? 'ยืนยันเสร็จสิ้น?' : 'ยืนยันรับยอด?', okText = progress ? 'ยืนยันเสร็จสิ้น' : 'ยืนยันรับยอด';
      if (!await confirmBox({ title: t, message: 'เมื่อยืนยันแล้วจะแก้ไขไม่ได้',
            rows: [['งาน', job.job_no], ['ลูกค้า', job.customer_name], ['ผู้ยืนยัน', who]], okText })) return;
      const label = $('ok').textContent;
      $('ok').disabled = true; $('ok').textContent = 'กำลังบันทึก...';
      try {
        const r = await rpc('case_simple_receive', { p_job_id: job.id, p_key: cfg.key });
        if (!r.ok) { toast(ERR[r.error] || 'ไม่สำเร็จ', 'error'); return load(); }
        toast(progress ? 'บันทึกเสร็จสิ้นแล้ว' : 'บันทึกการรับยอดแล้ว'); tab = 'done'; load(job.id);
      } catch (e) {
        toast(errMsg(e), 'error'); $('ok').disabled = false; $('ok').textContent = label;
      }
    }

    Guard.init(cfg.page).then(ok => { if (ok) load(); });
  },
};
