/* guard.js — ตรวจสิทธิ์เข้าหน้า + เมนูตามสิทธิ์
   โหลดหลัง common.js แล้วเรียก Guard.init('<key>') โดย key คือ
     deposit  : พนักงานทุกคนที่ล็อกอิน
     approve  : ผู้ตรวจ (app_inspectors) และแอดมิน; รปภ. (ล็อกอินด้วย PIN) เข้าได้หน้านี้หน้าเดียว
     admin    : แอดมินเท่านั้น
     track    : ติดตามและค้นหางาน (ดูอย่างเดียว) พนักงานที่ล็อกอินทุกคน ยกเว้น รปภ. (PIN)
     portal   : หน้าหลัก (ทางเข้าทุกหน้าที่มีสิทธิ์) ทุกคนที่ล็อกอิน
     manual   : คู่มือการใช้งาน ทุกคนที่ล็อกอิน (รวม รปภ.)
     case-a   : ผู้มีสิทธิ์ a_rm / a_qc / a_acc   |  case-b..case-f : ผู้มีสิทธิ์ b..f  (ตาราง app_case_roles)
     outbound : ฝ่ายขาย (out_sales) / พขร. (out_driver) / ผู้ตรวจ / รปภ. (PIN)
   Guard.roles = ผลจาก my_roles หลัง init เสร็จ
   หมายเหตุ: นี่คือการควบคุมหน้าจอ ส่วนการป้องกันจริงอยู่ที่ฟังก์ชันในฐานข้อมูล */
document.documentElement.style.visibility = 'hidden';   // ซ่อนหน้าไว้จนกว่าจะตรวจสิทธิ์เสร็จ

const Guard = (() => {
  const PAGES = [
    { key: 'portal',  href: 'portal.html',  label: 'หน้าหลัก',            need: null, guard: true, group: '', icon: '🏠', desc: 'ทางเข้าทุกหน้าที่คุณใช้ได้' },
    { key: 'deposit', href: 'deposit.html', label: 'รับของฝาก',          need: null, group: 'งานประจำวัน', icon: '📥', desc: 'บันทึกรับของฝากกลับโรงงาน ถ่ายรูป และดูรายการที่คุณรับ' },
    { key: 'track',   href: 'track.html',   label: 'ติดตาม/ค้นหา',        need: null, group: 'งานประจำวัน', icon: '🔎', desc: 'ค้นหางาน ดูว่าอยู่ขั้นไหน พร้อมรูปและหมายเหตุ' },
    { key: 'approve', href: 'approve.html', label: 'ตรวจรับ / อนุมัติ',   need: 'inspector', guard: true, group: 'ตรวจรับและอนุมัติ', icon: '✅', desc: 'รปภ. → ฝ่ายบุคคล → ผู้จัดการ และเลือกประเภท Case' },
    { key: 'case-a',  href: 'case-a.html',  label: 'โครงยางเก่า/ฝากทิ้ง', cases: ['a_rm', 'a_qc', 'a_acc'], group: 'ขั้นตอนของแต่ละ Case', icon: '🛞', desc: 'Case A · RM → QC → ACC' },
    { key: 'case-b',  href: 'case-b.html',  label: 'ฝากวัด/แกะแบบ',     cases: ['b'], group: 'ขั้นตอนของแต่ละ Case', icon: '📐', desc: 'Case B · แผนกออกแบบรับยอด' },
    { key: 'case-c',  href: 'case-c.html',  label: 'ฝากอัดกะทะ',    cases: ['c'], group: 'ขั้นตอนของแต่ละ Case', icon: '🔧', desc: 'Case C · แผนกเซอร์วิสรับยอด' },
    { key: 'case-d',  href: 'case-d.html',  label: 'พัสดุ',       cases: ['d'], group: 'ขั้นตอนของแต่ละ Case', icon: '📦', desc: 'Case D · รับยอดพัสดุ' },
    { key: 'case-e',  href: 'case-e.html',  label: 'อุปกรณ์',     cases: ['e'], group: 'ขั้นตอนของแต่ละ Case', icon: '🧰', desc: 'Case E · รับยอดอุปกรณ์' },
    { key: 'case-f',  href: 'case-f.html',  label: 'เอกสาร',      cases: ['f'], group: 'ขั้นตอนของแต่ละ Case', icon: '📄', desc: 'Case F · รับยอดเอกสาร' },
    { key: 'outbound', href: 'outbound.html', label: 'ฝากขาออก',        cases: ['out_sales', 'out_driver'], inspectorOk: true, guard: true, group: 'ขาออก', icon: '🚚', desc: 'ใบนำของออก → รปภ. ตรวจขาออก → พขร. นำส่ง → ลูกค้ารับ' },
    { key: 'admin',   href: 'admin.html',   label: 'จัดการระบบ',          need: 'admin', group: 'ผู้ดูแลระบบ', icon: '⚙️', desc: 'ผู้ตรวจ สิทธิ์ผู้ใช้ และรายชื่อ รปภ./ผู้อนุมัติ' },
    { key: 'report',  href: 'report.html',  label: 'รายงาน',               need: null, guard: true, group: 'ช่วยเหลือ', icon: '📖', desc: 'รายงาน' },
    { key: 'manual',  href: 'manual.html',  label: 'คู่มือ',               need: null, guard: true, group: 'ช่วยเหลือ', icon: '📖', desc: 'วิธีใช้งานแต่ละขั้นตอน' },
  ];
  const CSS = `#hdr select{display:none!important}
#gnav{display:flex;gap:6px;flex-wrap:wrap;padding:8px 16px;background:#fff;border-bottom:1px solid var(--line)}
#gnav a{padding:6px 12px;border-radius:99px;font-size:14px;font-weight:500;color:var(--muted);text-decoration:none}
#gnav a:hover{color:var(--red)}
#gnav a.on{background:var(--red);color:#fff;font-weight:700}
#gfoot{margin:30px 0 22px;padding:0 16px;text-align:center;color:var(--muted);font-size:12.5px;line-height:1.7}
/* ขยายทุกหน้าให้เต็มจอ (ค่า max-width เดิมของ common.css แคบสำหรับมือถือ) */
.wrap{max-width:1680px!important;width:100%;box-sizing:border-box;margin-left:auto!important;margin-right:auto!important;padding-left:clamp(16px,2vw,32px)!important;padding-right:clamp(16px,2vw,32px)!important}
.pg-manual .wrap{max-width:1100px!important}
@media(min-width:1000px){
  #detailView{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:0 20px;align-items:start}
  #detailView>:not(.card){grid-column:1/-1}
  #detailView[hidden],#main[hidden]{display:none}
  #detailView>button{justify-self:start}
  #list,#queue{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));column-gap:20px;align-content:start}
  #main{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:0 20px;align-items:start}
}
@media print{#gnav,#gfoot{display:none!important}}`;

  const FOOTER = 'รับของฝากกลับโรงงาน | ใช้ภายในบริษัทเท่านั้น | พัฒนาโดย Sarawut.C';
  let current = { admin: false, inspector: false, guard: false, cases: [] };
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), ms))]);
  const show = () => { document.documentElement.style.visibility = ''; };
  const can = (p, r) => {
    if (r.guard) return !!p.guard;                                      // รปภ. (PIN): เฉพาะหน้าที่ระบุ guard: true
    if (p.cases && p.cases.some(c => (r.cases || []).includes(c))) return true;
    if (p.inspectorOk && r.inspector) return true;                      // ผู้ตรวจเข้าได้ (ขั้นตรวจขาออก)
    return !p.cases && (!p.need || !!r[p.need]);
  };

  async function init(key) {
    try {
      const page = PAGES.find(p => p.key === key);
      document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
      document.body.classList.add('pg-' + key);

      let roles = current;
      try { roles = { ...current, ...((await withTimeout(rpc('my_roles'), 8000)) || {}) }; } catch { /* ถือว่าเป็นพนักงานทั่วไป */ }
      current = roles;

      if (!can(page, roles)) {
        if (roles.guard) { location.replace('approve.html'); return false; }   // รปภ. ไปหน้าตรวจรับ (หน้าแรกของ รปภ.)
        try { sessionStorage.setItem('guard_denied', '1'); } catch {}
        location.replace('deposit.html');
        return false;
      }

      // เมนูแสดงเฉพาะหน้าที่เข้าได้ (ถ้ามีหน้าเดียวไม่ต้องแสดง)
      const allowed = PAGES.filter(p => can(p, roles));
      if (allowed.length > 1) {
        const nav = document.createElement('nav');
        nav.id = 'gnav';
        nav.innerHTML = allowed.map(p => `<a href="${p.href}" class="${p.key === key ? 'on' : ''}">${p.label}</a>`).join('');
        document.getElementById('hdr').insertAdjacentElement('afterend', nav);
      }

      if (key === 'deposit') {
        try {
          if (sessionStorage.getItem('guard_denied')) {
            sessionStorage.removeItem('guard_denied');
            toast('คุณไม่มีสิทธิ์เข้าหน้านั้น', 'error');
          }
        } catch {}
      }
      if (!document.getElementById('gfoot')) {
        const f = document.createElement('footer');
        f.id = 'gfoot';
        f.textContent = FOOTER;
        document.body.appendChild(f);
      }
      show();
      return true;
    } catch { show(); return false; }
  }
  return { init, get roles() { return current; }, get pages() { return PAGES.filter(p => can(p, current)); } };
})();
