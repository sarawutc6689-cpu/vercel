/* ระบบตรวจถังดับเพลิง — หน้าเว็บ (ไม่ต้อง build) */
(() => {
"use strict";

const C = window.APP_CONFIG;
const $ = (id) => document.getElementById(id);
const TZ = "Asia/Bangkok";
const PAGES = ["form", "history", "dashboard", "report", "settings"];

const configured = !!C.SUPABASE_ANON_KEY && !C.SUPABASE_ANON_KEY.startsWith("PASTE_");
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);

const S = {
  locs: [], units: [], open: [], refs: {},
  emp: null, empManual: false, ref: null,
  photos: { before: null, after: null },
  pin: null, hist: [], rep: [], charts: {}
};

/* ===================== helpers ===================== */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dayStr = (d) => new Date(d).toLocaleDateString("sv-SE", { timeZone: TZ });
const today = () => dayStr(new Date());
const fmtDT = (iso) => new Date(iso).toLocaleString("th-TH", {
  timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const startISO = (d) => new Date(d + "T00:00:00+07:00").toISOString();
const endISO = (d) => new Date(d + "T23:59:59.999+07:00").toISOString();
const addDays = (d, n) => { const x = new Date(d + "T00:00:00+07:00"); x.setUTCDate(x.getUTCDate() + n); return dayStr(x); };
const monthStart = () => today().slice(0, 8) + "01";
const yearStart = () => today().slice(0, 4) + "-01-01";

let toastTimer;
function toast(text, type) {
  const t = $("toast");
  // dialog แบบ modal อยู่ชั้นบนสุด จึงย้ายข้อความแจ้งเตือนเข้าไปใน dialog ที่เปิดอยู่ เพื่อให้มองเห็น
  const openDialog = document.querySelector("dialog[open]");
  (openDialog || document.body).appendChild(t);
  t.textContent = text;
  t.className = type === "err" ? "err" : "";
  t.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = "none"; }, type === "err" ? 6000 : 3000);
}

function formMsg(html, type) {
  const m = $("msg");
  m.innerHTML = html;
  m.className = "msg " + type;
  m.scrollIntoView({ behavior: "smooth", block: "center" });
}

function driveId(url) {
  const m = /drive\.google\.com\/file\/d\/([^/?#]+)/.exec(url || "");
  return m ? m[1] : null;
}
function imgSrc(url, size) {
  const id = driveId(url);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${size || 800}` : url;
}

/* สถานะของงาน: ปกติ / ผิดปกติรอแก้ไข / ผิดปกติแก้ไขแล้ว / ผิดปกติกำลังติดตาม */
function stateOf(r) {
  if (r.status === "normal") {
    return r.ref_job_no ? { key: "normal", label: "ปกติ (ปิดงาน)", cls: "normal" }
                        : { key: "normal", label: "ปกติ", cls: "normal" };
  }
  const f = S.refs[r.job_no];
  if (!f || !f.length) return { key: "open", label: "ผิดปกติ · รอแก้ไข", cls: "open" };
  if (f.some((x) => x.status === "normal")) return { key: "fixed", label: "ผิดปกติ · แก้ไขแล้ว", cls: "fixed" };
  return { key: "follow", label: "ผิดปกติ · ติดตามอยู่", cls: "follow" };
}
const badge = (r) => { const s = stateOf(r); return `<span class="badge ${s.cls}">${s.label}</span>`; };

/* ===================== data loaders ===================== */
async function loadMaster() {
  const [l, u] = await Promise.all([
    sb.from("fireext_locations").select("id,name,active").order("name"),
    sb.from("fireext_units").select("id,code,name,location_id,active").order("code")
  ]);
  if (l.error || u.error) {
    toast("โหลดรายการสถานที่/ถังไม่สำเร็จ: " + (l.error || u.error).message, "err");
    return;
  }
  S.locs = l.data || [];
  S.units = u.data || [];
  fillLocSelects();
}

async function loadOpen() {
  const { data, error } = await sb.from("fireext_open_issues")
        .select("job_no,name_fire_ext,location,remark,inspected_at,image_before_url,image_url,image_after_url")
    .order("inspected_at", { ascending: false });
  if (error) { toast("โหลดงานค้างไม่สำเร็จ: " + error.message, "err"); return; }
  S.open = data || [];
  $("openList").innerHTML = S.open.map((o) =>
    `<option value="${esc(o.job_no)}">${esc(o.name_fire_ext)} · ${esc(o.location)}</option>`).join("");
  renderOpenPanel();
}

/* แผงขวาของหน้าตรวจ: งานผิดปกติที่ยังรอแก้ไข (timestamp / เลขที่งาน / รูปก่อน)
   รายการหายไปเองเมื่อมีงานแก้ไขอ้างอิงถึง (ดู view fireext_open_issues) */
function renderOpenPanel() {
  $("openCount").textContent = S.open.length;
  const box = $("openPanel");
  if (!S.open.length) { box.innerHTML = '<div class="empty">ไม่มีงานค้าง 🎉</div>'; return; }
  box.innerHTML = S.open.map((o) => {
       const url = o.image_before_url || o.image_url || o.image_after_url;
    return `<div class="oi" data-job="${esc(o.job_no)}">
      ${url ? `<img src="${esc(imgSrc(url, 200))}" loading="lazy" referrerpolicy="no-referrer" alt="รูปก่อน">`
            : '<div class="noimg">ไม่มีรูปก่อน</div>'}
      <div><div class="m">🕒 ${fmtDT(o.inspected_at)}</div>
        <div class="jn">${esc(o.job_no)}</div>
        <div class="m">${esc(o.name_fire_ext)}</div></div></div>`;
  }).join("");
  box.querySelectorAll(".oi").forEach((el) => el.addEventListener("click", () => startFollowup(el.dataset.job)));
}

async function loadRefs() {
  const { data, error } = await sb.from("fireext_inspections")
    .select("job_no,ref_job_no,status,inspected_at").not("ref_job_no", "is", null);
  if (error) { toast("โหลดข้อมูลอ้างอิงงานไม่สำเร็จ: " + error.message, "err"); return; }
  S.refs = {};
  (data || []).forEach((r) => { (S.refs[r.ref_job_no] = S.refs[r.ref_job_no] || []).push(r); });
}

const locName = (id) => (S.locs.find((l) => l.id === id) || {}).name || "-";

function fillLocSelects() {
  const act = S.locs.filter((l) => l.active);
  const opts = (list, first) => `<option value="">${first}</option>` +
    list.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("");
  const cur = $("locSel").value;
  $("locSel").innerHTML = opts(act, "-- เลือกสถานที่ --");
  if (cur && act.some((l) => l.id === cur)) $("locSel").value = cur;
  const all = (first) => `<option value="">${first}</option>` +
    S.locs.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("");
  $("hLoc").innerHTML = all("ทุกสถานที่");
  $("rLoc").innerHTML = all("ทุกสถานที่");
  const uf = $("unitFilter").value;
  $("unitFilter").innerHTML = all("ทุกสถานที่");
  $("unitFilter").value = uf;
  fillUnitSelect();
}

function fillUnitSelect() {
  const loc = $("locSel").value;
  const u = $("unitSel");
  if (!loc) { u.disabled = true; u.innerHTML = '<option value="">เลือกสถานที่ก่อน</option>'; return; }
  const list = S.units.filter((x) => x.location_id === loc && x.active);
  const keep = u.value;
  u.disabled = !!S.ref;
  u.innerHTML = '<option value="">-- เลือกถัง --</option>' +
    list.map((x) => `<option value="${x.id}">${esc(x.code)} · ${esc(x.name)}</option>`).join("");
  if (keep && list.some((x) => x.id === keep)) u.value = keep;
  if (!list.length) $("targetNote").textContent = "ยังไม่มีถังในจุดนี้ — เพิ่มได้ที่หน้า ตั้งค่า";
  else if (!S.ref) $("targetNote").textContent = "";
}

/* ===================== router ===================== */
function route() {
  let p = location.hash.slice(1);
  if (!PAGES.includes(p)) p = "form";
  document.querySelectorAll(".page").forEach((el) => el.classList.toggle("active", el.id === "page-" + p));
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.page === p));
  window.scrollTo(0, 0);
  if (!configured) return;
  if (p === "form") { loadOpen(); updateJobPreview(); }
  if (p === "history") loadHistory();
  if (p === "dashboard") loadDash();
  if (p === "settings") enterSettings();
}
const go = (p) => { if (location.hash === "#" + p) route(); else location.hash = "#" + p; };
document.querySelectorAll("#nav button").forEach((b) => b.addEventListener("click", () => go(b.dataset.page)));
window.addEventListener("hashchange", route);

/* ===================== dialog helpers ===================== */
function openDlg(id) { const d = $(id); if (!d.open) d.showModal(); }
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => $(b.dataset.close).close()));
$("dlgX").addEventListener("click", () => $("dlg").close());

/* ===================== ฟอร์มตรวจ ===================== */
function updateJobPreview() {
  $("jobPreview").textContent = `${C.JOB_PREFIX}-${today().replace(/-/g, "")}-#### (สร้างอัตโนมัติเมื่อบันทึก)`;
}

/* --- ค้นหาพนักงานจากรหัส --- */
let empSeq = 0, empTimer;
async function lookupEmp() {
  const code = $("empCode").value.trim();
  S.emp = null; S.empManual = false;
  $("empManual").classList.add("hidden");
  if (!code) { $("empResult").innerHTML = ""; return; }
  const my = ++empSeq;
  $("empResult").innerHTML = '<span class="muted">กำลังค้นหา...</span>';
  const { data, error } = await sb.rpc("fireext_find_employee", { p_code: code });
  if (my !== empSeq) return;
  if (error) {
    S.empManual = true;
    $("empManual").classList.remove("hidden");
    $("empResult").innerHTML = `<span class="bad">ค้นหาพนักงานอัตโนมัติไม่ได้ (${esc(error.message)}) — กรอกชื่อเองด้านล่าง</span>`;
    return;
  }
  if (data && data.found) {
    S.emp = { code, name: data.name, dept: data.department, allowed: data.allowed !== false };
    if (S.emp.allowed) {
      $("empResult").innerHTML = `<span class="ok">✓ ${esc(data.name)}</span>` +
        (data.department ? ` <span class="muted">· ${esc(data.department)}</span>` : "");
    } else {
      $("empResult").innerHTML = `<span class="bad">✗ ${esc(data.name)} — ไม่มีสิทธิ์บันทึกผลการตรวจ ` +
        "(ให้ผู้ดูแลเพิ่มรหัสนี้ในหน้า ตั้งค่า)</span>";
    }
  } else {
    $("empResult").innerHTML = '<span class="bad">ไม่พบรหัสพนักงานนี้</span>';
  }
}
$("empCode").addEventListener("input", () => {
  clearTimeout(empTimer);
  S.emp = null;
  empTimer = setTimeout(lookupEmp, 500);
});
$("empCode").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(empTimer); lookupEmp(); } });
$("empBtn").addEventListener("click", () => { clearTimeout(empTimer); lookupEmp(); });

/* --- สถานที่ / ถัง --- */
$("locSel").addEventListener("change", fillUnitSelect);

/* --- อ้างอิงงานเดิม --- */
function setFollowup(on) {
  $("isFollowup").checked = on;
  $("refBox").classList.toggle("hidden", !on);
  $("newNote").classList.toggle("hidden", on);
  if (!on) clearRef();
  updatePhotoRules();
}
function clearRef() {
  S.ref = null;
  $("refJob").value = "";
  $("refInfo").innerHTML = "";
  $("locSel").disabled = false;
  $("targetNote").textContent = "";
  fillUnitSelect();
}
$("isFollowup").addEventListener("change", (e) => setFollowup(e.target.checked));

async function lookupRef() {
  const v = $("refJob").value.trim().toUpperCase();
  S.ref = null;
  $("refInfo").innerHTML = "";
  $("locSel").disabled = false;
  $("targetNote").textContent = "";
  fillUnitSelect();
  if (!v) return false;
  const { data, error } = await sb.from("fireext_inspections").select("*").eq("job_no", v).maybeSingle();
  if (error) { $("refInfo").innerHTML = `<div class="refinfo">ค้นหาไม่สำเร็จ: ${esc(error.message)}</div>`; return false; }
  if (!data) { $("refInfo").innerHTML = '<div class="refinfo">ไม่พบเลขที่งานนี้</div>'; return false; }
  S.ref = data;
  $("refJob").value = data.job_no;
  $("refInfo").innerHTML = `<div class="refinfo"><b>${esc(data.job_no)}</b> · ${esc(data.name_fire_ext)}<br>
    📍 ${esc(data.location)} · ${fmtDT(data.inspected_at)}<br>
    ${data.status === "abnormal" ? "⚠️ ผิดปกติ" : "✅ ปกติ"}${data.remark ? " — " + esc(data.remark) : ""}</div>`;
  // ล็อกจุดตรวจให้ตรงกับงานเดิม
  const unit = S.units.find((u) => u.id === data.unit_id);
  if (unit) {
    $("locSel").value = unit.location_id;
    fillUnitSelect();
    $("unitSel").value = unit.id;
  }
  $("locSel").disabled = true;
  $("unitSel").disabled = true;
  $("targetNote").textContent = "จุดตรวจถูกล็อกให้ตรงกับงานเดิม: " + data.name_fire_ext + " · " + data.location;
  return true;
}
$("refBtn").addEventListener("click", lookupRef);
$("refJob").addEventListener("change", lookupRef);

/* --- สถานะ / หมายเหตุ --- */
document.querySelectorAll("input[name=status]").forEach((r) => r.addEventListener("change", () => {
  $("remarkReq").classList.toggle("hidden", r.value !== "abnormal" || !r.checked);
}));

/* --- รูปถ่าย (ก่อน/หลัง) --- */
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const ratio = Math.min(1, C.MAX_IMG_SIDE / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * ratio);
      cv.height = Math.round(img.height * ratio);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cv.toBlob((b) => (b ? resolve(b) : reject(new Error("แปลงรูปไม่สำเร็จ"))), "image/jpeg", 0.8);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("เปิดรูปไม่สำเร็จ")); };
    img.src = url;
  });
}
function bindPhoto(kind) {
  const inp = $("photo-" + kind), pv = $("pv-" + kind), rm = $("rm-" + kind);
  const clear = () => { S.photos[kind] = null; inp.value = ""; pv.style.display = "none"; rm.classList.add("hidden"); };
  inp.addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) { clear(); return; }
    try {
      S.photos[kind] = await resizeImage(f);
      pv.src = URL.createObjectURL(S.photos[kind]);
      pv.style.display = "block";
      rm.classList.remove("hidden");
    } catch (err) { clear(); toast(err.message, "err"); }
  });
  rm.addEventListener("click", clear);
  S.photos["clear_" + kind] = clear;
}
bindPhoto("before");
bindPhoto("after");
function updatePhotoRules() {
  const follow = $("isFollowup").checked;
  if (follow) S.photos.clear_before();
  $("photo-before").closest(".photo-box").classList.toggle("hidden", follow);
  $("req-before").classList.toggle("hidden", follow);
  $("req-after").classList.toggle("hidden", !follow);
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(new Error("อ่านไฟล์รูปไม่สำเร็จ"));
    r.readAsDataURL(blob);
  });
}

async function uploadPhoto(blob, kind, label) {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const rand = Math.random().toString(36).slice(2, 6);
  const safe = String(label).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "unit";

  if (C.APPS_SCRIPT_URL) {
    const res = await fetch(C.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },   // เลี่ยง CORS preflight ของ Apps Script
      body: JSON.stringify({
        token: C.UPLOAD_TOKEN,
        filename: `fireext-${stamp}-${kind}-${safe}-${rand}.jpg`,
        mimeType: "image/jpeg",
        data: await blobToBase64(blob)
      })
    });
    let out;
    try { out = await res.json(); } catch (_) { throw new Error("อัปโหลดรูปไป Google Drive ไม่สำเร็จ (ตอบกลับไม่ถูกต้อง)"); }
    if (!out.ok) throw new Error("อัปโหลดรูปไป Google Drive ไม่สำเร็จ: " + (out.error || "unknown"));
    return out.url;
  }
  const path = `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${stamp}-${kind}-${rand}.jpg`;
  const up = await sb.storage.from(C.BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (up.error) throw new Error("อัปโหลดรูปไม่สำเร็จ: " + up.error.message);
  return sb.storage.from(C.BUCKET).getPublicUrl(path).data.publicUrl;
}

/* --- บันทึก --- */
$("f").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("msg").className = "msg";
  const btn = $("submit");
  btn.disabled = true; btn.textContent = "กำลังบันทึก...";
  try {
    if (!configured) throw new Error("ยังไม่ได้ตั้งค่า SUPABASE_ANON_KEY ใน config.js");

    // ผู้ตรวจ
    const empCode = $("empCode").value.trim();
    if (!empCode) throw new Error("กรุณากรอกรหัสพนักงาน");
    let inspector;
    if (S.emp) {
      if (!S.emp.allowed) throw new Error("รหัสพนักงานนี้ไม่มีสิทธิ์บันทึกผลการตรวจ — กรุณาติดต่อผู้ดูแลระบบ");
      inspector = S.emp.name;
    } else if (S.empManual && $("empName").value.trim()) inspector = $("empName").value.trim();
    else throw new Error("ไม่พบพนักงานตามรหัสที่กรอก — กรุณาตรวจสอบรหัสพนักงาน");

    // งานเดิม
    let refJobNo = null;
    if ($("isFollowup").checked) {
      if (!S.ref) await lookupRef();
      if (!S.ref) throw new Error("กรุณาระบุเลขที่งานเดิมให้ถูกต้อง (กด \"ตรวจสอบ\")");
      refJobNo = S.ref.job_no;
    }

    // จุดตรวจ
    let target;
    if (S.ref) {
      target = { unit_id: S.ref.unit_id, location: S.ref.location, name: S.ref.name_fire_ext };
    } else {
      const unit = S.units.find((u) => u.id === $("unitSel").value);
      if (!unit) throw new Error("กรุณาเลือกสถานที่และถังดับเพลิง");
      target = { unit_id: unit.id, location: locName(unit.location_id), name: `${unit.code} · ${unit.name}` };
    }

    // ผลตรวจ
    const status = document.querySelector("input[name=status]:checked")?.value;
    const remark = $("remark").value.trim();
    if (!status) throw new Error("กรุณาเลือกผลการตรวจ");
    if (status === "abnormal" && !remark) throw new Error("กรุณาระบุหมายเหตุเมื่อผิดปกติ");

        // รูป
    if (!refJobNo && !S.photos.before) throw new Error("กรุณาถ่ายรูปก่อน");
    if (refJobNo && !S.photos.after) throw new Error("กรุณาถ่ายรูปหลังแก้ไข");

    const [before, after] = await Promise.all([
      !refJobNo && S.photos.before ? uploadPhoto(S.photos.before, "before", target.name) : null,
      S.photos.after ? uploadPhoto(S.photos.after, "after", target.name) : null
    ]);

    const { data, error } = await sb.from("fireext_inspections").insert({
      inspector, employee_code: empCode,
      location: target.location, unit_id: target.unit_id, name_fire_ext: target.name,
      status, remark: remark || null,
      image_before_url: before, image_after_url: after,
      ref_job_no: refJobNo
    }).select("job_no").single();
    if (error) throw new Error(error.message);

    formMsg(`✅ บันทึกผลการตรวจเรียบร้อย<span class="job">${esc(data.job_no)}</span>`, "ok");

    // เคลียร์ ยกเว้นข้อมูลผู้ตรวจ
    setFollowup(false);
    $("locSel").value = ""; fillUnitSelect();
    $("remark").value = "";
    document.querySelectorAll("input[name=status]").forEach((r) => { r.checked = false; });
    $("remarkReq").classList.add("hidden");
    S.photos.clear_before(); S.photos.clear_after();
    loadOpen(); loadRefs();
  } catch (err) {
    formMsg(esc(err.message), "err");
  } finally {
    btn.disabled = false; btn.textContent = "บันทึกผลการตรวจ";
  }
});

/* ===================== รายละเอียดงาน (dialog) ===================== */
async function openJob(jobNo) {
  const { data, error } = await sb.from("fireext_inspections").select("*").eq("job_no", jobNo).maybeSingle();
  if (error || !data) { toast("ไม่พบงาน " + jobNo, "err"); return; }
  showDetail(data);
}

function showDetail(r) {
  const follow = S.refs[r.job_no] || [];
  $("dlgTitle").textContent = r.job_no;
  const img = (url, cap) => url
    ? `<figure><figcaption>${cap}</figcaption><a href="${esc(url)}" target="_blank" rel="noopener">
         <img src="${esc(imgSrc(url, 900))}" loading="lazy" referrerpolicy="no-referrer" alt="${cap}"></a></figure>` : "";
  const before = r.image_before_url || r.image_url;
  $("dlgBody").innerHTML = `
    <div style="margin-bottom:10px">${badge(r)}</div>
    <dl class="dl">
      <dt>ถังดับเพลิง</dt><dd>${esc(r.name_fire_ext)}</dd>
      <dt>สถานที่</dt><dd>${esc(r.location)}</dd>
      <dt>ผู้ตรวจ</dt><dd>${esc(r.inspector)}${r.employee_code ? " (" + esc(r.employee_code) + ")" : ""}</dd>
      <dt>วันที่-เวลา</dt><dd>${fmtDT(r.inspected_at)}</dd>
      <dt>หมายเหตุ</dt><dd>${esc(r.remark || "-")}</dd>
      ${r.ref_job_no ? `<dt>อ้างอิงงานเดิม</dt><dd><a class="job" data-job="${esc(r.ref_job_no)}">${esc(r.ref_job_no)}</a></dd>` : ""}
      ${follow.length ? `<dt>งานติดตาม</dt><dd>${follow.map((f) =>
        `<a class="job" data-job="${esc(f.job_no)}">${esc(f.job_no)}</a> (${f.status === "normal" ? "ปกติ" : "ผิดปกติ"})`).join("<br>")}</dd>` : ""}
    </dl>
    <div class="imgs">${img(before, "รูปก่อน")}${img(r.image_after_url, "รูปหลัง")}</div>
    ${!before && !r.image_after_url ? '<p class="muted">ไม่มีรูปถ่าย</p>' : ""}`;
  $("dlgBody").querySelectorAll("a.job").forEach((a) =>
    a.addEventListener("click", () => openJob(a.dataset.job)));

  $("dlgFoot").innerHTML = "";
  if (r.status === "abnormal") {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn"; b.textContent = "🛠️ บันทึกการแก้ไข / ติดตามงานนี้";
    b.addEventListener("click", () => { $("dlg").close(); startFollowup(r.job_no); });
    $("dlgFoot").appendChild(b);
  }
  const c = document.createElement("button");
  c.type = "button"; c.className = "btn gray"; c.textContent = "ปิด";
  c.addEventListener("click", () => $("dlg").close());
  $("dlgFoot").appendChild(c);
  openDlg("dlg");
}

async function startFollowup(jobNo) {
  go("form");
  setFollowup(true);
  $("refJob").value = jobNo;
  await lookupRef();
  $("remark").focus();
}

/* ===================== ประวัติ ===================== */
function initHistoryDefaults() {
  if (!$("hFrom").value) $("hFrom").value = addDays(today(), -30);
  if (!$("hTo").value) $("hTo").value = today();
}

async function loadHistory() {
  initHistoryDefaults();
  $("hList").innerHTML = '<div class="empty wide">กำลังโหลด...</div>';
  await loadRefs();
  let q = sb.from("fireext_inspections").select("*")
    .gte("inspected_at", startISO($("hFrom").value)).lte("inspected_at", endISO($("hTo").value))
    .order("inspected_at", { ascending: false }).limit(1000);
  const loc = $("hLoc").value;
  if (loc) q = q.eq("location", locName(loc));
  const { data, error } = await q;
  if (error) { $("hList").innerHTML = `<div class="empty">โหลดไม่สำเร็จ: ${esc(error.message)}</div>`; return; }
  S.hist = data || [];
  renderHistory();
}

function renderHistory() {
  const st = $("hStatus").value;
  const kw = $("hSearch").value.trim().toLowerCase();
  const rows = S.hist.filter((r) => {
    const s = stateOf(r);
    if (st === "normal" && r.status !== "normal") return false;
    if (st === "abnormal" && r.status !== "abnormal") return false;
    if (st === "open" && s.key !== "open") return false;
    if (st === "fixed" && s.key !== "fixed") return false;
    if (kw && ![r.job_no, r.name_fire_ext, r.inspector, r.employee_code, r.remark, r.location, r.ref_job_no]
      .some((v) => String(v || "").toLowerCase().includes(kw))) return false;
    return true;
  });
  $("hCount").textContent = `${rows.length} รายการ`;
  if (!rows.length) { $("hList").innerHTML = '<div class="empty wide">ไม่พบข้อมูล</div>'; return; }
  $("hList").innerHTML = rows.map((r, i) => `
    <article class="rec ${r.status === "abnormal" ? "abn" : ""}" data-i="${i}">
      <div class="top2"><span class="jn">${esc(r.job_no)}</span>${badge(r)}</div>
      <div class="t">${esc(r.name_fire_ext)}</div>
      <div class="m">📍 ${esc(r.location)}</div>
      <div class="m">👤 ${esc(r.inspector)} · 🕒 ${fmtDT(r.inspected_at)}</div>
      ${r.ref_job_no ? `<div class="m">↩︎ อ้างอิง ${esc(r.ref_job_no)}</div>` : ""}
      ${r.remark ? `<div class="r">${esc(r.remark)}</div>` : ""}
      <div class="m" style="margin-top:6px">${(r.image_before_url || r.image_url) ? "📷 ก่อน " : ""}${r.image_after_url ? "📷 หลัง" : ""}</div>
    </article>`).join("");
  $("hList").querySelectorAll(".rec").forEach((el) =>
    el.addEventListener("click", () => showDetail(rows[Number(el.dataset.i)])));
}
$("hGo").addEventListener("click", loadHistory);
$("hStatus").addEventListener("change", renderHistory);
$("hSearch").addEventListener("input", renderHistory);

/* ===================== Dashboard ===================== */
function dashRange() {
  const p = $("dPeriod").value, t = today();
  if (p === "today") return [t, t];
  if (p === "7") return [addDays(t, -6), t];
  if (p === "30") return [addDays(t, -29), t];
  if (p === "year") return [yearStart(), t];
  return [monthStart(), t];
}

function drawChart(key, canvasId, cfg) {
  if (typeof Chart === "undefined") return;
  if (S.charts[key]) S.charts[key].destroy();
  S.charts[key] = new Chart($(canvasId), cfg);
}

async function loadDash() {
  const [from, to] = dashRange();
  $("dRange").textContent = `${from} ถึง ${to}`;
  $("dKpis").innerHTML = '<div class="muted">กำลังโหลด...</div>';
  await Promise.all([loadMaster(), loadOpen(), loadRefs()]);
  const { data, error } = await sb.from("fireext_inspections")
    .select("job_no,inspected_at,status,location,unit_id")
    .gte("inspected_at", startISO(from)).lte("inspected_at", endISO(to)).limit(10000);
  if (error) { $("dKpis").innerHTML = `<div class="empty">โหลดไม่สำเร็จ: ${esc(error.message)}</div>`; return; }
  const rows = data || [];
  const normal = rows.filter((r) => r.status === "normal").length;
  const abn = rows.length - normal;
  const activeUnits = S.units.filter((u) => u.active);
  const seen = new Set(rows.map((r) => r.unit_id).filter(Boolean));
  const covered = activeUnits.filter((u) => seen.has(u.id)).length;
  const pct = activeUnits.length ? Math.round((covered / activeUnits.length) * 100) : 0;

  $("dKpis").innerHTML = `
    <div class="kpi"><div class="n">${rows.length}</div><div class="l">การตรวจทั้งหมด</div></div>
    <div class="kpi g"><div class="n">${normal}</div><div class="l">ปกติ</div></div>
    <div class="kpi r"><div class="n">${abn}</div><div class="l">ผิดปกติ</div></div>
    <div class="kpi a"><div class="n">${S.open.length}</div><div class="l">งานค้างรอแก้ไข (ทั้งหมด)</div></div>
    <div class="kpi"><div class="n">${pct}%</div><div class="l">ตรวจครบ ${covered}/${activeUnits.length} ถัง</div></div>`;

  // กราฟตามช่วงเวลา (เกิน 62 วันรวมเป็นรายเดือน)
  const monthly = (new Date(to) - new Date(from)) / 864e5 > 62;
  const keyOf = (r) => { const d = dayStr(r.inspected_at); return monthly ? d.slice(0, 7) : d; };
  const buckets = {};
  if (!monthly) { for (let d = from; d <= to; d = addDays(d, 1)) buckets[d] = [0, 0]; }
  rows.forEach((r) => {
    const k = keyOf(r);
    (buckets[k] = buckets[k] || [0, 0])[r.status === "normal" ? 0 : 1]++;
  });
  const labels = Object.keys(buckets).sort();
  drawChart("daily", "chDaily", {
    type: "bar",
    data: { labels, datasets: [
      { label: "ปกติ", data: labels.map((k) => buckets[k][0]), backgroundColor: "#2e7d32", stack: "s" },
      { label: "ผิดปกติ", data: labels.map((k) => buckets[k][1]), backgroundColor: "#c62828", stack: "s" }
    ] },
    options: { responsive: true, maintainAspectRatio: false,
      scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } }
  });
  drawChart("pie", "chPie", {
    type: "doughnut",
    data: { labels: ["ปกติ", "ผิดปกติ"], datasets: [{ data: [normal, abn], backgroundColor: ["#2e7d32", "#c62828"] }] },
    options: { responsive: true, maintainAspectRatio: false }
  });
  const byLoc = {};
  rows.forEach((r) => { (byLoc[r.location] = byLoc[r.location] || [0, 0])[r.status === "normal" ? 0 : 1]++; });
  const locs = Object.keys(byLoc).sort();
  drawChart("loc", "chLoc", {
    type: "bar",
    data: { labels: locs, datasets: [
      { label: "ปกติ", data: locs.map((k) => byLoc[k][0]), backgroundColor: "#2e7d32", stack: "s" },
      { label: "ผิดปกติ", data: locs.map((k) => byLoc[k][1]), backgroundColor: "#c62828", stack: "s" }
    ] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false,
      scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }, y: { stacked: true } } }
  });

  // งานค้าง
  $("dOpen").innerHTML = S.open.length ? S.open.map((o) => `
    <div class="it" data-job="${esc(o.job_no)}">
      <div><b>${esc(o.job_no)}</b><br><span class="muted">${esc(o.name_fire_ext)} · ${esc(o.location)}</span><br>${esc(o.remark || "")}</div>
      <span class="muted" style="white-space:nowrap">${fmtDT(o.inspected_at)}</span></div>`).join("")
    : '<div class="empty">ไม่มีงานค้าง 🎉</div>';
  $("dOpen").querySelectorAll(".it").forEach((el) => el.addEventListener("click", () => openJob(el.dataset.job)));

  // ถังที่ยังไม่ได้ตรวจ
  const missing = activeUnits.filter((u) => !seen.has(u.id));
  $("dMissing").innerHTML = missing.length ? missing.map((u) => `
    <div class="it nc"><div><b>${esc(u.code)}</b> · ${esc(u.name)}<br><span class="muted">${esc(locName(u.location_id))}</span></div></div>`).join("")
    : '<div class="empty">ตรวจครบทุกถังแล้ว ✅</div>';
}
$("dPeriod").addEventListener("change", loadDash);

/* ===================== รายงาน ===================== */
function initReportDefaults() {
  if (!$("rFrom").value) $("rFrom").value = monthStart();
  if (!$("rTo").value) $("rTo").value = today();
}

async function buildReport() {
  initReportDefaults();
  if (!configured) { toast("ยังไม่ได้ตั้งค่า SUPABASE_ANON_KEY", "err"); return; }
  const from = $("rFrom").value, to = $("rTo").value;
  if (!from || !to || from > to) { toast("ช่วงวันที่ไม่ถูกต้อง", "err"); return; }
  $("rOut").innerHTML = '<div class="empty">กำลังสร้างรายงาน...</div>';
  await Promise.all([loadMaster(), loadRefs()]);
  let q = sb.from("fireext_inspections").select("*")
    .gte("inspected_at", startISO(from)).lte("inspected_at", endISO(to))
    .order("inspected_at", { ascending: true }).limit(10000);
  const loc = $("rLoc").value, st = $("rStatus").value;
  if (loc) q = q.eq("location", locName(loc));
  if (st !== "all") q = q.eq("status", st);
  const { data, error } = await q;
  if (error) { $("rOut").innerHTML = `<div class="empty">โหลดไม่สำเร็จ: ${esc(error.message)}</div>`; return; }
  S.rep = data || [];
  const normal = S.rep.filter((r) => r.status === "normal").length;
  const abn = S.rep.length - normal;

  const seen = new Set(S.rep.map((r) => r.unit_id).filter(Boolean));
  const scope = S.units.filter((u) => u.active && (!loc || u.location_id === loc));
  const missing = scope.filter((u) => !seen.has(u.id));

  const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : "-";
  $("rOut").innerHTML = `
    <div class="rep-title"><h2 style="margin:0">รายงานการตรวจถังดับเพลิง</h2></div>
    <p style="margin:0 0 10px"><b>ช่วงวันที่:</b> ${from} ถึง ${to}
      ${loc ? " · <b>สถานที่:</b> " + esc(locName(loc)) : ""}
      ${st !== "all" ? " · <b>ผลตรวจ:</b> " + (st === "normal" ? "ปกติ" : "ผิดปกติ") : ""}<br>
      <b>รวม</b> ${S.rep.length} รายการ · ปกติ ${normal} · ผิดปกติ ${abn} · ตรวจแล้ว ${scope.length - missing.length}/${scope.length} ถัง</p>
    <div class="tbl-wrap"><table>
      <thead><tr><th>เลขที่งาน</th><th>วันที่-เวลา</th><th>ผู้ตรวจ</th><th>สถานที่</th><th>ถังดับเพลิง</th>
        <th class="c">ปกติ</th><th class="c">ผิดปกติ</th><th>หมายเหตุ</th><th>อ้างอิงงานเดิม</th><th>รูปก่อน</th><th>รูปหลัง</th></tr></thead>
      <tbody>${S.rep.map((r) => `<tr>
        <td>${esc(r.job_no)}</td><td>${fmtDT(r.inspected_at)}</td>
        <td>${esc(r.inspector)}${r.employee_code ? "<br><span class='muted'>" + esc(r.employee_code) + "</span>" : ""}</td>
        <td>${esc(r.location)}</td><td>${esc(r.name_fire_ext)}</td>
        <td class="c">${r.status === "normal" ? "✓" : ""}</td><td class="c">${r.status === "abnormal" ? "✓" : ""}</td>
        <td>${esc(r.remark || "")}</td><td>${esc(r.ref_job_no || "")}</td>
        <td>${link(r.image_before_url || r.image_url, "ดูรูป")}</td><td>${link(r.image_after_url, "ดูรูป")}</td></tr>`).join("") ||
        '<tr><td colspan="11" class="c muted">ไม่มีข้อมูลในช่วงที่เลือก</td></tr>'}</tbody>
    </table></div>
    ${missing.length ? `<h3 style="margin:16px 0 6px">ถังที่ยังไม่ได้ตรวจในช่วงนี้ (${missing.length})</h3>
      <div class="tbl-wrap"><table><thead><tr><th>รหัสถัง</th><th>ชื่อ</th><th>สถานที่</th></tr></thead><tbody>
      ${missing.map((u) => `<tr><td>${esc(u.code)}</td><td>${esc(u.name)}</td><td>${esc(locName(u.location_id))}</td></tr>`).join("")}
      </tbody></table></div>` : ""}
    <p class="muted" style="margin-top:12px;font-size:12px">พิมพ์เมื่อ ${fmtDT(new Date().toISOString())}</p>`;
  $("rCsv").disabled = !S.rep.length;
  $("rPrint").disabled = false;
}

function exportCsv() {
  const head = ["เลขที่งาน", "timestamp", "user", "รหัสพนักงาน", "location", "nameFireExt", "normal", "abnormal",
    "remark", "อ้างอิงงานเดิม", "imageURL (ก่อน)", "imageURL (หลัง)"];
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [head].concat(S.rep.map((r) => [
    r.job_no, new Date(r.inspected_at).toLocaleString("sv-SE", { timeZone: TZ }), r.inspector, r.employee_code,
    r.location, r.name_fire_ext, r.status === "normal" ? "✓" : "", r.status === "abnormal" ? "✓" : "",
    r.remark, r.ref_job_no, r.image_before_url || r.image_url, r.image_after_url
  ]));
  const csv = "﻿" + lines.map((l) => l.map(q).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `fireext-report-${$("rFrom").value}_${$("rTo").value}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("rGo").addEventListener("click", buildReport);
$("rCsv").addEventListener("click", exportCsv);
$("rPrint").addEventListener("click", () => window.print());

/* ===================== ตั้งค่า (ผู้ดูแล) ===================== */
async function adminLogin(pin) {
  const { data, error } = await sb.rpc("fireext_admin_login", { p_pin: pin });
  return !error && data === true;
}

async function enterSettings() {
  if (!S.pin) {
    let saved = null;
    try { saved = sessionStorage.getItem("fireext_pin"); } catch (_) { /* ignore */ }
    if (saved && (await adminLogin(saved))) S.pin = saved;
  }
  await loadMaster();
  showSettings();
}

function showSettings() {
  const on = !!S.pin;
  $("setGate").classList.toggle("hidden", on);
  $("setPanel").classList.toggle("hidden", !on);
  $("lockBtn").classList.toggle("hidden", !on);
  if (on) { renderLocTable(); renderUnitTable(); refreshInspectors(); }
}

$("pinBtn").addEventListener("click", async () => {
  const pin = $("pinIn").value;
  if (!pin) return;
  if (await adminLogin(pin)) {
    S.pin = pin;
    try { sessionStorage.setItem("fireext_pin", pin); } catch (_) { /* ignore */ }
    $("pinIn").value = "";
    showSettings();
  } else toast("PIN ไม่ถูกต้อง", "err");
});
$("pinIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("pinBtn").click(); } });
$("lockBtn").addEventListener("click", () => {
  S.pin = null;
  try { sessionStorage.removeItem("fireext_pin"); } catch (_) { /* ignore */ }
  showSettings();
});

async function admin(fn, args) {
  const { data, error } = await sb.rpc(fn, { p_pin: S.pin, ...args });
  if (error) {
    let msg = error.message;
    if (/invalid_pin/.test(msg)) msg = "PIN ไม่ถูกต้องหรือหมดอายุ — เข้าสู่ระบบใหม่";
    else if (error.code === "PGRST202" || /schema cache|Could not find the function/i.test(msg)) {
      msg = "ฐานข้อมูลยังไม่ได้อัปเดต — ให้รัน schema.sql เวอร์ชันล่าสุดใน Supabase SQL Editor ก่อน";
    }
    if (/invalid_pin/.test(error.message)) { S.pin = null; showSettings(); }
    throw new Error(msg);
  }
  return data;
}

/* --- สถานที่ --- */
function renderLocTable() {
  const cnt = (id) => S.units.filter((u) => u.location_id === id).length;
  $("locTbl").innerHTML = `<thead><tr><th>ชื่อสถานที่</th><th class="c">ถัง</th><th class="c">ใช้งาน</th><th></th></tr></thead><tbody>` +
    (S.locs.map((l) => `<tr><td>${esc(l.name)}</td><td class="c">${cnt(l.id)}</td><td class="c">${l.active ? "✓" : "—"}</td>
      <td><div class="actions"><button class="btn sec sm" data-act="edit" data-id="${l.id}">แก้ไข</button>
      <button class="btn danger sm" data-act="del" data-id="${l.id}">ลบ</button></div></td></tr>`).join("") ||
      '<tr><td colspan="4" class="c muted">ยังไม่มีสถานที่</td></tr>') + "</tbody>";
  $("locTbl").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const l = S.locs.find((x) => x.id === b.dataset.id);
    if (b.dataset.act === "edit") editLoc(l); else delLoc(l);
  }));
}
function editLoc(l) {
  $("locTitle").textContent = l ? "แก้ไขสถานที่" : "เพิ่มสถานที่";
  $("locId").value = l ? l.id : "";
  $("locName").value = l ? l.name : "";
  $("locActive").checked = l ? l.active : true;
  openDlg("dlgLoc");
  $("locName").focus();
}
async function delLoc(l) {
  const n = S.units.filter((u) => u.location_id === l.id).length;
  if (!confirm(`ลบสถานที่ "${l.name}"?\n` + (n ? `ถังในจุดนี้ ${n} ถังจะถูกลบด้วย\n` : "") + "(ประวัติการตรวจเดิมยังอยู่)")) return;
  try { await admin("fireext_admin_delete_location", { p_id: l.id }); toast("ลบแล้ว"); await loadMaster(); showSettings(); }
  catch (e) { toast(e.message, "err"); }
}
$("locAdd").addEventListener("click", () => editLoc(null));
$("locSave").addEventListener("click", async () => {
  try {
    await admin("fireext_admin_save_location", {
      p_id: $("locId").value || null, p_name: $("locName").value, p_active: $("locActive").checked });
    $("dlgLoc").close(); toast("บันทึกแล้ว"); await loadMaster(); showSettings();
  } catch (e) { toast(/duplicate|unique/i.test(e.message) ? "มีชื่อสถานที่นี้อยู่แล้ว" : e.message, "err"); }
});

/* --- ถังดับเพลิง --- */
function renderUnitTable() {
  const f = $("unitFilter").value;
  const list = S.units.filter((u) => !f || u.location_id === f);
  $("unitTbl").innerHTML = `<thead><tr><th>รหัส</th><th>ชื่อ / ชนิด</th><th>สถานที่</th><th class="c">ใช้งาน</th><th></th></tr></thead><tbody>` +
    (list.map((u) => `<tr><td>${esc(u.code)}</td><td>${esc(u.name)}</td><td>${esc(locName(u.location_id))}</td>
      <td class="c">${u.active ? "✓" : "—"}</td>
      <td><div class="actions"><button class="btn sec sm" data-act="edit" data-id="${u.id}">แก้ไข</button>
      <button class="btn danger sm" data-act="del" data-id="${u.id}">ลบ</button></div></td></tr>`).join("") ||
      '<tr><td colspan="5" class="c muted">ไม่มีถัง</td></tr>') + "</tbody>";
  $("unitTbl").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const u = S.units.find((x) => x.id === b.dataset.id);
    if (b.dataset.act === "edit") editUnit(u); else delUnit(u);
  }));
}
$("unitFilter").addEventListener("change", renderUnitTable);

function editUnit(u) {
  if (!S.locs.length) { toast("เพิ่มสถานที่ก่อน", "err"); return; }
  $("unitTitle").textContent = u ? "แก้ไขถังดับเพลิง" : "เพิ่มถังดับเพลิง";
  $("unitLoc").innerHTML = S.locs.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("");
  $("unitId").value = u ? u.id : "";
  $("unitCode").value = u ? u.code : "";
  $("unitName").value = u ? u.name : "";
  $("unitLoc").value = u ? u.location_id : ($("unitFilter").value || S.locs[0].id);
  $("unitActive").checked = u ? u.active : true;
  openDlg("dlgUnit");
  $("unitCode").focus();
}
async function delUnit(u) {
  if (!confirm(`ลบถัง "${u.code} · ${u.name}"?\n(ประวัติการตรวจเดิมยังอยู่)`)) return;
  try { await admin("fireext_admin_delete_unit", { p_id: u.id }); toast("ลบแล้ว"); await loadMaster(); showSettings(); }
  catch (e) { toast(e.message, "err"); }
}
$("unitAdd").addEventListener("click", () => editUnit(null));
$("unitSave").addEventListener("click", async () => {
  try {
    await admin("fireext_admin_save_unit", {
      p_id: $("unitId").value || null, p_code: $("unitCode").value, p_name: $("unitName").value,
      p_location_id: $("unitLoc").value || null, p_active: $("unitActive").checked });
    $("dlgUnit").close(); toast("บันทึกแล้ว"); await loadMaster(); showSettings();
  } catch (e) { toast(/duplicate|unique/i.test(e.message) ? "มีรหัสถังนี้อยู่แล้ว" : e.message, "err"); }
});

/* --- ผู้มีสิทธิ์บันทึกผล (จำกัดด้วยรหัสพนักงาน) --- */
async function refreshInspectors() {
  try {
    S.insp = (await admin("fireext_admin_list_inspectors", {})) || [];
    renderInspTable();
  } catch (e) { toast("โหลดรายชื่อผู้มีสิทธิ์ไม่สำเร็จ: " + e.message, "err"); }
}

function renderInspTable() {
  const list = S.insp || [];
  $("inspNote").textContent = list.length
    ? `จำกัดสิทธิ์: เฉพาะ ${list.length} รหัสด้านล่างเท่านั้นที่บันทึกผลตรวจได้`
    : "ยังไม่มีรายชื่อ = ไม่จำกัดสิทธิ์ (ทุกคนที่มีรหัสพนักงานบันทึกได้) · เพิ่มรหัสเพื่อเริ่มจำกัดสิทธิ์";
  $("inspTbl").innerHTML = `<thead><tr><th>รหัสพนักงาน</th><th>ชื่อ</th><th></th></tr></thead><tbody>` +
    (list.map((i) => `<tr><td>${esc(i.employee_code)}</td><td>${esc(i.name || "")}</td>
      <td><button class="btn danger sm" data-code="${esc(i.employee_code)}">ลบ</button></td></tr>`).join("") ||
      '<tr><td colspan="3" class="c muted">ไม่มีรายชื่อ</td></tr>') + "</tbody>";
  $("inspTbl").querySelectorAll("button").forEach((b) => b.addEventListener("click", async () => {
    const msg = list.length === 1
      ? `ลบรหัส ${b.dataset.code}?\nนี่คือรายชื่อสุดท้าย — หากลบแล้วจะไม่จำกัดสิทธิ์ (ทุกคนบันทึกได้)`
      : `ลบรหัส ${b.dataset.code} ออกจากผู้มีสิทธิ์บันทึก?`;
    if (!confirm(msg)) return;
    try { await admin("fireext_admin_delete_inspector", { p_code: b.dataset.code }); toast("ลบแล้ว"); refreshInspectors(); }
    catch (e) { toast(e.message, "err"); }
  }));
}

let inspTimer, inspSeq = 0, inspAuto = "";
$("inspAdd").addEventListener("click", () => {
  $("inspCode").value = ""; $("inspName").value = ""; $("inspHint").innerHTML = ""; inspAuto = "";
  openDlg("dlgInsp");
  $("inspCode").focus();
});
$("inspCode").addEventListener("input", () => {
  clearTimeout(inspTimer);
  inspTimer = setTimeout(async () => {
    const code = $("inspCode").value.trim();
    if (!code) { $("inspHint").innerHTML = ""; return; }
    const my = ++inspSeq;
    const { data, error } = await sb.rpc("fireext_find_employee", { p_code: code });
    if (my !== inspSeq) return;
    if (error) { $("inspHint").innerHTML = `<span class="bad">ค้นหาพนักงานไม่ได้: ${esc(error.message)}</span>`; return; }
    if (data && data.found) {
      $("inspHint").innerHTML = `<span class="ok">✓ ${esc(data.name)}</span>` +
        (data.department ? ` <span class="muted">· ${esc(data.department)}</span>` : "");
      if (!$("inspName").value || $("inspName").value === inspAuto) { $("inspName").value = data.name; inspAuto = data.name; }
    } else {
      $("inspHint").innerHTML = '<span class="bad">ไม่พบรหัสนี้ในตาราง employees</span>';
    }
  }, 500);
});
$("inspSave").addEventListener("click", async () => {
  try {
    await admin("fireext_admin_save_inspector", { p_code: $("inspCode").value, p_name: $("inspName").value });
    $("dlgInsp").close(); toast("บันทึกแล้ว"); refreshInspectors();
  } catch (e) { toast(e.message, "err"); }
});

/* --- เปลี่ยน PIN --- */
$("pinChange").addEventListener("click", async () => {
  const a = $("newPin").value, b = $("newPin2").value;
  if (a.length < 4) { toast("PIN ต้องมีอย่างน้อย 4 ตัวอักษร", "err"); return; }
  if (a !== b) { toast("PIN ใหม่ไม่ตรงกัน", "err"); return; }
  try {
    await admin("fireext_admin_change_pin", { p_new: a });
    S.pin = a;
    try { sessionStorage.setItem("fireext_pin", a); } catch (_) { /* ignore */ }
    $("newPin").value = ""; $("newPin2").value = "";
    toast("เปลี่ยน PIN แล้ว");
  } catch (e) { toast(e.message, "err"); }
});

/* ===================== init ===================== */
document.querySelectorAll(".page").forEach((el) => el.classList.remove("active"));
if (!configured) $("setup").classList.remove("hidden");
updateJobPreview();
if (configured) { loadMaster().then(() => { loadOpen(); }); }
else { $("locSel").innerHTML = '<option value="">-- ยังไม่ได้ตั้งค่า --</option>'; $("submit").disabled = true; }
initHistoryDefaults();
initReportDefaults();
route();
})();
