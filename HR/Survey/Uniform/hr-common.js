// ===== ใส่ค่าจาก Supabase > Project Settings > API (ค่าเดียวกับ index.html) =====
const SUPABASE_URL = "https://ppzdyvomrfiitahxwrwz.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBwemR5dm9tcmZpaXRhaHh3cnd6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkwMjQ0MjIsImV4cCI6MjEwNDYwMDQyMn0.iArUz6swMfwhFT_1qEvCwK1B3aiCxdWt46_FBjT6_Y0";
// ==============================================================================

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const HR = {
  sb,

  esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  },

  // ดึงข้อมูลทีละ 1,000 แถวจนครบ (PostgREST จำกัดต่อครั้ง)
  async fetchAll(fn) {
    const rows = [], size = 1000;
    for (let from = 0; ; from += size) {
      const { data, error } = await sb.rpc(fn).range(from, from + size - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) break;
    }
    return rows;
  },

  // active = 'dashboard' | 'report', onReady = ฟังก์ชันที่รันเมื่อผ่านการตรวจสิทธิ์แล้ว
  mount(active, onReady) {
    const hdr = document.getElementById("hdr");
    const gate = document.getElementById("gate");
    const main = document.getElementById("main");

    hdr.innerHTML = `
      <header class="top">
        <div class="brand">👥 ฝ่ายบุคคล · ชุดพนักงาน</div>
        <nav>
          <a href="hr-dashboard.html" class="${active === "dashboard" ? "on" : ""}">Dashboard</a>
          <a href="hr-report.html" class="${active === "report" ? "on" : ""}">Report</a>
        </nav>
        <div class="who"><span id="who"></span><button id="logout" class="ghost" hidden>ออกจากระบบ</button></div>
      </header>`;
    const who = document.getElementById("who");
    const logout = document.getElementById("logout");

    const showLogin = (note) => {
      main.hidden = true; logout.hidden = true; who.textContent = "";
      gate.hidden = false;
      gate.innerHTML = `
        <div class="card">
          <h2>เข้าสู่ระบบฝ่ายบุคคล</h2>
          <form id="lf">
            <label for="em">อีเมล</label>
            <input id="em" type="email" required autocomplete="username">
            <label for="pw">รหัสผ่าน</label>
            <input id="pw" type="password" required autocomplete="current-password">
            <button type="submit">เข้าสู่ระบบ</button>
            <div id="lmsg" class="msg" ${note ? "" : "hidden"}>${HR.esc(note || "")}</div>
          </form>
        </div>`;
      document.getElementById("lf").addEventListener("submit", async e => {
        e.preventDefault();
        const btn = e.target.querySelector("button");
        btn.disabled = true;
        const { error } = await sb.auth.signInWithPassword({
          email: document.getElementById("em").value.trim(),
          password: document.getElementById("pw").value
        });
        btn.disabled = false;
        if (error) return showLogin("เข้าสู่ระบบไม่สำเร็จ: อีเมลหรือรหัสผ่านไม่ถูกต้อง");
        check();
      });
    };

    const showDenied = (email) => {
      main.hidden = true;
      who.textContent = email; logout.hidden = false;
      gate.hidden = false;
      gate.innerHTML = `<div class="card"><h2>ไม่มีสิทธิ์เข้าใช้งาน</h2>
        <p>บัญชี <b>${HR.esc(email)}</b> ไม่อยู่ในรายชื่อผู้ดูแลฝ่ายบุคคล (hr_admins)</p>
        <p class="sub">กรุณาติดต่อผู้ดูแลระบบ หรือออกจากระบบแล้วใช้บัญชีอื่น</p></div>`;
    };

    let started = false;
    const check = async () => {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return showLogin();
      const { data, error } = await sb.rpc("hr_check_admin");
      if (error || data !== true) return showDenied(session.user.email);
      gate.hidden = true; main.hidden = false;
      who.textContent = session.user.email; logout.hidden = false;
      if (!started) { started = true; await onReady(); }
    };

    logout.addEventListener("click", async () => {
      await sb.auth.signOut();
      location.reload();
    });

    check();
  },

  // ---------- CSV (UTF-8 BOM เพื่อให้ Excel อ่านภาษาไทยได้) ----------
  downloadCSV(filename, headers, rows) {
    const q = v => {
      let s = String(v ?? "");
      if (/^[=+\-@]/.test(s)) s = "'" + s; // กัน CSV injection
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const csv = "\uFEFF" + [headers, ...rows].map(r => r.map(q).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  },

  fmtDate(s) {
    return s ? new Date(s).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bangkok" }) : "";
  }
};
