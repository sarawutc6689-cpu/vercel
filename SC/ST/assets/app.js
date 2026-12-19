/* ===== Shared helpers: Supabase client, nav, auth, image picker ===== */
(function () {
  var cfg = window.APP_CONFIG || {};
  var BUCKET = cfg.BUCKET || 'product-images';
  var MAX = cfg.MAX_IMAGES || 5;

  window.$ = function (id) { return document.getElementById(id); };
  window.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var configured = cfg.SUPABASE_URL && cfg.SUPABASE_URL.indexOf('YOUR-PROJECT') < 0 && cfg.SUPABASE_ANON_KEY;
  window.sb = configured ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  // ---------- toast / lightbox ----------
  var tt;
  window.toast = function (msg, type) {
    var n = $('toast'); if (!n) return;
    n.textContent = msg; n.className = 'toast show ' + (type || '');
    clearTimeout(tt); tt = setTimeout(function () { n.className = 'toast'; }, 3200);
  };
  window.bigUrl = function (u) { return String(u).replace(/sz=w\d+/, 'sz=w1600'); };   // รูปเก่าจาก Google Drive
  window.openLightbox = function (url) {
    var d = document.createElement('div'); d.className = 'lightbox';
    d.innerHTML = '<img referrerpolicy="no-referrer" src="' + esc(url) + '">';
    d.onclick = function () { d.remove(); };
    document.body.appendChild(d);
  };
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.closest) { var b = t.closest('.tile, .thumb'); if (b) b.classList.add('broken'); }
  }, true);

  // ---------- error text ----------
  window.errMsg = function (e) {
    var m = (e && e.message) || String(e);
    if (e && e.code === '23505') return 'รหัส ITEMS นี้มีอยู่แล้ว';
    if ((e && e.code === '42501') || /row-level security|JWT|not authorized/i.test(m)) return 'ไม่มีสิทธิ์ดำเนินการ กรุณาเข้าสู่ระบบใหม่';
    return m;
  };

  // ---------- auth + nav ----------
  var PAGES = [['index.html', 'ค้นหา', 'fa-search'], ['add.html', 'เพิ่มสินค้า', 'fa-plus-circle'],
               ['edit.html', 'แก้ไข', 'fa-edit'], ['delete.html', 'ลบ', 'fa-trash-alt']];
  var current = (location.pathname.split('/').pop() || 'index.html');

  window.requireAuth = async function () {
    if (!sb) return null;
    var r = await sb.auth.getSession();
    if (!r.data.session) { location.replace('login.html?next=' + encodeURIComponent(current)); return null; }
    return r.data.session;
  };

  window.initPage = async function () {
    var nav = $('nav'), session = null;
    if (!sb) {
      var b = document.createElement('div'); b.className = 'banner';
      b.textContent = 'ยังไม่ได้ตั้งค่า assets/config.js (SUPABASE_URL / SUPABASE_ANON_KEY)';
      document.body.insertBefore(b, document.body.firstChild);
    } else {
      session = (await sb.auth.getSession()).data.session;
    }
    if (nav) {
      nav.className = 'nav';
      nav.innerHTML = PAGES.map(function (p) {
        return '<a class="' + (p[0] === current ? 'on' : '') + '" href="' + p[0] + '"><i class="fas ' + p[2] + '"></i> ' + p[1] + '</a>';
      }).join('') + '<span class="grow"></span>' +
      (session
        ? '<span class="user"><i class="fas fa-user"></i> ' + esc(session.user.email) + '</span><a href="#" class="out" id="logout"><i class="fas fa-sign-out-alt"></i> ออก</a>'
        : '<a href="login.html?next=' + encodeURIComponent(current) + '"><i class="fas fa-sign-in-alt"></i> เข้าสู่ระบบ</a>');
      var lo = $('logout');
      if (lo) lo.onclick = async function (e) { e.preventDefault(); await sb.auth.signOut(); location.href = 'index.html'; };
    }
    return session;
  };

  // ---------- products ----------
  function likeEscape(s) { return String(s).replace(/[\\%_]/g, '\\$&'); }
  // หาสินค้าจาก ITEMS (ไม่สนตัวพิมพ์เล็ก/ใหญ่)
  window.findByItems = async function (items) {
    var r = await sb.from('products').select('*').ilike('items', likeEscape(items.trim())).limit(1);
    if (r.error) throw r.error;
    return r.data[0] || null;
  };

  // ---------- storage: Google Drive (ผ่าน Apps Script) + รองรับรูปเก่าใน Supabase Storage ----------
  var DRIVE_URL = cfg.DRIVE_URL || '';
  var THUMB = 'https://drive.google.com/thumbnail?id=';
  function driveId(url) {
    var m = String(url).match(/^https:\/\/drive\.google\.com\/thumbnail\?id=([\w-]+)/);
    return m ? m[1] : null;
  }
  async function driveCall(payload) {
    if (!DRIVE_URL || DRIVE_URL.indexOf('YOUR-') >= 0) throw new Error('ยังไม่ได้ตั้งค่า DRIVE_URL ใน config.js');
    var s = (await sb.auth.getSession()).data.session;
    if (!s) throw new Error('ไม่มีสิทธิ์ดำเนินการ กรุณาเข้าสู่ระบบใหม่');
    payload.token = s.access_token;
    // ใช้ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight (Apps Script ไม่รองรับ OPTIONS)
    var res = await fetch(DRIVE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
    var j;
    try { j = JSON.parse(await res.text()); }
    catch (e) { throw new Error('เชื่อมต่อ Google Drive ไม่ได้ (ตรวจว่า Deploy Apps Script เป็น Anyone)'); }
    if (!j.ok) throw new Error(j.error === 'unauthorized' ? 'ไม่มีสิทธิ์อัปโหลด กรุณาเข้าสู่ระบบใหม่' : 'Google Drive: ' + j.error);
    return j;
  }

  function publicBase() { return sb.storage.from(BUCKET).getPublicUrl('x').data.publicUrl.slice(0, -1); }
  function storagePath(url) {                              // เฉพาะรูปเก่าที่อยู่ใน Supabase Storage
    var b = publicBase();
    return String(url).indexOf(b) === 0 ? decodeURIComponent(String(url).slice(b.length)) : null;
  }
  window.removeImages = async function (urls) {            // ลบรูปใน Drive (ย้ายไปถังขยะ) และรูปเก่าใน Supabase
    urls = urls || [];
    var ids = urls.map(driveId).filter(Boolean);
    var paths = urls.map(storagePath).filter(Boolean);
    try { if (ids.length) await driveCall({ action: 'delete', ids: ids }); } catch (e) { console.error(e); }
    try { if (paths.length) await sb.storage.from(BUCKET).remove(paths); } catch (e) { console.error(e); }
  };
  window.uploadImages = async function (dataUrls) {
    var urls = [];
    try {
      for (var i = 0; i < dataUrls.length; i++) {
        var j = await driveCall({ action: 'upload', data: dataUrls[i].split(',')[1] });
        urls.push(THUMB + j.id + '&sz=w400');                // หน้าเว็บขยายเป็น w1600 เองตอนกดดูรูปใหญ่ (bigUrl)
      }
    } catch (e) { await removeImages(urls); throw e; }
    return urls;
  };

  // ย่อรูปด้านยาวสุด 1280px แล้วแปลงเป็น JPEG
  window.compressImage = function (file, maxSide, quality) {
    maxSide = maxSide || 1280; quality = quality || 0.82;
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('อ่านไฟล์ไม่ได้')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('ไฟล์ไม่ใช่รูปภาพ')); };
        img.onload = function () {
          var s = Math.min(1, maxSide / Math.max(img.width, img.height));
          var w = Math.round(img.width * s), h = Math.round(img.height * s);
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  };

  // ---------- image picker (รูปเดิม kind=old + รูปใหม่ kind=new) ----------
  window.ImagePicker = function (root) {
    var self = this;
    this.max = MAX; this.items = []; this.busy = 0;
    root.innerHTML =
      '<div class="dropzone" tabindex="0"><i class="fas fa-cloud-upload-alt"></i>' +
      '<p>คลิกเพื่อเลือกรูป หรือลากไฟล์มาวางที่นี่</p>' +
      '<small>JPG, PNG · สูงสุด ' + this.max + ' รูป (ระบบย่อขนาดให้อัตโนมัติ)</small></div>' +
      '<input type="file" accept="image/*" multiple class="hidden">' +
      '<div class="pick-count"></div><div class="thumb-grid"></div>';
    this.zone = root.querySelector('.dropzone'); this.input = root.querySelector('input');
    this.count = root.querySelector('.pick-count'); this.grid = root.querySelector('.thumb-grid');
    this.zone.addEventListener('click', function () { self.input.click(); });
    this.zone.addEventListener('dragover', function (e) { e.preventDefault(); self.zone.classList.add('over'); });
    this.zone.addEventListener('dragleave', function () { self.zone.classList.remove('over'); });
    this.zone.addEventListener('drop', function (e) { e.preventDefault(); self.zone.classList.remove('over'); self.addFiles(e.dataTransfer.files); });
    this.input.addEventListener('change', function () { self.addFiles(self.input.files); self.input.value = ''; });
    this.grid.addEventListener('click', function (e) {
      var rm = e.target.closest('.rm');
      if (rm) { self.items.splice(+rm.dataset.i, 1); self.render(); return; }
      var im = e.target.closest('img'); if (im) openLightbox(im.dataset.full || im.src);
    });
    this.render();
  };
  var P = ImagePicker.prototype;
  P.addFiles = function (list) {
    var self = this, files = Array.prototype.slice.call(list || []);
    var room = this.max - this.items.length - this.busy;
    if (room <= 0) { toast('เลือกรูปครบ ' + this.max + ' รูปแล้ว', 'warn'); return; }
    if (files.length > room) toast('เพิ่มได้อีก ' + room + ' รูปเท่านั้น', 'warn');
    files.slice(0, room).forEach(function (f) {
      if (!/^image\//.test(f.type)) { toast(f.name + ' ไม่ใช่ไฟล์รูปภาพ', 'err'); return; }
      if (f.size > 20 * 1024 * 1024) { toast(f.name + ' ใหญ่เกิน 20MB', 'err'); return; }
      self.busy++; self.render();
      compressImage(f).then(function (d) { self.items.push({ kind: 'new', url: d }); })
        .catch(function (err) { toast(f.name + ': ' + err.message, 'err'); })
        .then(function () { self.busy--; self.render(); });
    });
  };
  P.setExisting = function (urls) { this.items = (urls || []).map(function (u) { return { kind: 'old', url: u }; }); this.render(); };
  P.getKeep = function () { return this.items.filter(function (i) { return i.kind === 'old'; }).map(function (i) { return i.url; }); };
  P.getNew = function () { return this.items.filter(function (i) { return i.kind === 'new'; }).map(function (i) { return i.url; }); };
  P.clear = function () { this.items = []; this.render(); };
  P.render = function () {
    this.count.textContent = 'เลือกแล้ว ' + this.items.length + ' จาก ' + this.max + ' รูป' +
      (this.busy ? ' (กำลังประมวลผล ' + this.busy + ' รูป...)' : '');
    this.grid.innerHTML = this.items.map(function (it, i) {
      return '<div class="tile ' + it.kind + '"><span class="no">' + (i + 1) + '</span>' +
        '<img referrerpolicy="no-referrer" src="' + esc(it.url) + '" data-full="' + esc(it.kind === 'old' ? bigUrl(it.url) : it.url) + '" alt="">' +
        (it.kind === 'new' ? '<span class="tag">ใหม่</span>' : '') +
        '<button type="button" class="rm" data-i="' + i + '" title="ลบรูปนี้"><i class="fas fa-times"></i></button></div>';
    }).join('');
  };

  window.galleryHtml = function (urls) {
    if (!urls || !urls.length) return '<div class="empty"><i class="fas fa-image"></i>ไม่มีรูปภาพ</div>';
    return '<div class="thumb-grid">' + urls.map(function (u, i) {
      return '<div class="tile"><span class="no">' + (i + 1) + '</span><img referrerpolicy="no-referrer" src="' + esc(u) +
        '" data-full="' + esc(bigUrl(u)) + '" alt=""></div>';
    }).join('') + '</div>';
  };
})();
