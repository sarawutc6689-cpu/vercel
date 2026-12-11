/* ui.js — กล่องยืนยันกลาง (ใช้แทน confirm() ของเบราว์เซอร์)
   ใช้: if (!await confirmBox({ title, message, rows: [['งาน','AMS-...']], okText })) return; */
(() => {
  const css = `.cfm{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:20px;
  background:rgba(15,10,10,.55);backdrop-filter:blur(3px);opacity:0;transition:opacity .18s}
.cfm.show{opacity:1}
.cfm .box{width:100%;max-width:380px;background:#fff;border-radius:18px;padding:26px 22px 20px;text-align:center;
  box-shadow:0 24px 60px rgba(0,0,0,.28);transform:translateY(14px) scale(.96);transition:transform .2s cubic-bezier(.2,.9,.3,1.2)}
.cfm.show .box{transform:none}
.cfm .ico{width:56px;height:56px;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;
  background:var(--ok-soft);color:var(--ok);font-size:28px;font-weight:700}
.cfm .ico.warn{background:#fff3cd;color:#8a6500}
.cfm h3{margin:0 0 6px;font-size:19px}
.cfm .msg{margin:0 0 14px;color:var(--muted);font-size:14px;line-height:1.6}
.cfm .sum{text-align:left;background:#f6f7f9;border-radius:12px;padding:10px 14px;margin-bottom:16px;font-size:14px}
.cfm .sum div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
.cfm .sum span:first-child{color:var(--muted);white-space:nowrap}
.cfm .sum span:last-child{font-weight:600;text-align:right;word-break:break-word}
.cfm .row{display:flex;gap:10px}
.cfm .row .btn{flex:1;margin:0}
@media (prefers-reduced-motion:reduce){.cfm,.cfm .box{transition:none}}`;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);

  window.confirmBox = function ({ title, message = '', rows = [], okText = 'ยืนยัน', cancelText = 'ยกเลิก', icon = '✓', warn = false }) {
    return new Promise(resolve => {
      const prev = document.activeElement;
      const el = document.createElement('div');
      el.className = 'cfm';
      el.innerHTML = `<div class="box" role="alertdialog" aria-modal="true" aria-labelledby="cfmT">
        <div class="ico ${warn ? 'warn' : ''}" aria-hidden="true">${icon}</div>
        <h3 id="cfmT">${esc(title)}</h3>
        ${message ? `<p class="msg">${esc(message)}</p>` : ''}
        ${rows.length ? `<div class="sum">${rows.map(r => `<div><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>` : ''}
        <div class="row"><button class="btn ghost" type="button" data-x="0">${esc(cancelText)}</button>
          <button class="btn" type="button" data-x="1">${esc(okText)}</button></div></div>`;
      document.body.appendChild(el);
      requestAnimationFrame(() => el.classList.add('show'));
      el.querySelector('[data-x="1"]').focus();
      const done = v => {
        document.removeEventListener('keydown', onKey, true);
        el.classList.remove('show'); setTimeout(() => el.remove(), 180);
        if (prev && prev.focus) prev.focus();
        resolve(v);
      };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); done(false); }
        else if (e.key === 'Tab') {
          const f = [...el.querySelectorAll('button')], i = f.indexOf(document.activeElement);
          e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
        }
      };
      document.addEventListener('keydown', onKey, true);
      el.onclick = e => { const b = e.target.closest('[data-x]'); if (b) done(b.dataset.x === '1'); else if (e.target === el) done(false); };
    });
  };
})();
