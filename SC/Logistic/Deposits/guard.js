/* guard.js — ตรวจสิทธิ์เข้าหน้า + เมนูตามสิทธิ์
   โหลดหลัง common.js แล้วเรียก Guard.init('deposit' | 'approve' | 'admin')
   - deposit : พนักงานทุกคนที่ล็อกอิน
   - approve : ผู้ตรวจ (ตาราง app_inspectors) และแอดมิน
   - admin   : แอดมิน (ตาราง app_admins) เท่านั้น
   หมายเหตุ: นี่คือการควบคุมหน้าจอ ส่วนการป้องกันจริงอยู่ที่ฟังก์ชันในฐานข้อมูล (ดู permissions.sql) */
document.documentElement.style.visibility = 'hidden';   // ซ่อนหน้าไว้จนกว่าจะตรวจสิทธิ์เสร็จ

const Guard = (() => {
  const PAGES = [
    { key: 'deposit', href: 'deposit.html', label: 'รับของฝาก',        need: null },
    { key: 'approve', href: 'approve.html', label: 'ตรวจรับ / อนุมัติ', need: 'inspector' },
    { key: 'admin',   href: 'admin.html',   label: 'จัดการระบบ',        need: 'admin' },
  ];
  const CSS = `#hdr select{display:none!important}
#gnav{display:flex;gap:6px;flex-wrap:wrap;padding:8px 16px;background:#fff;border-bottom:1px solid var(--line)}
#gnav a{padding:6px 12px;border-radius:99px;font-size:14px;font-weight:500;color:var(--muted);text-decoration:none}
#gnav a:hover{color:var(--red)}
#gnav a.on{background:var(--red);color:#fff;font-weight:700}`;

  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), ms))]);
  const show = () => { document.documentElement.style.visibility = ''; };

  async function init(key) {
    try {
      const page = PAGES.find(p => p.key === key);
      document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);

      let roles = { admin: false, inspector: false, guard: false };
      try { roles = (await withTimeout(rpc('my_roles'), 8000)) || roles; } catch { /* ถือว่าเป็นพนักงานทั่วไป */ }

      // รปภ. (ล็อกอินด้วย PIN) ใช้ได้เฉพาะหน้าตรวจรับ
      if (roles.guard) {
        if (key !== 'approve') { location.replace('approve.html'); return false; }
      } else if (page.need && !roles[page.need]) {
        try { sessionStorage.setItem('guard_denied', '1'); } catch {}
        location.replace('deposit.html');
        return false;
      }

      // เมนูแสดงเฉพาะหน้าที่เข้าได้ (ถ้ามีหน้าเดียวไม่ต้องแสดง)
      const allowed = roles.guard ? PAGES.filter(p => p.key === 'approve') : PAGES.filter(p => !p.need || roles[p.need]);
      if (allowed.length > 1) {
        const nav = document.createElement('nav');
        nav.id = 'gnav';
        nav.innerHTML = allowed.map(p => `<a href="${p.href}" class="${p.key === key ? 'on' : ''}">${p.label}</a>`).join('');
        const hdr = document.getElementById('hdr');
        hdr.insertAdjacentElement('afterend', nav);
      }

      if (key === 'deposit') {
        try {
          if (sessionStorage.getItem('guard_denied')) {
            sessionStorage.removeItem('guard_denied');
            toast('คุณไม่มีสิทธิ์เข้าหน้านั้น', 'error');
          }
        } catch {}
      }
      show();
      return true;
    } catch { show(); return false; }
  }
  return { init };
})();
