/* กติการูปถ่าย: งานใหม่ = บังคับรูปก่อน (ซ่อนรูปหลัง) · งานแก้ไข/ติดตาม = บังคับรูปหลัง (ซ่อนรูปก่อน) */
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const isFollow = () => $("isFollowup").checked;
// app.js แสดงภาพตัวอย่างเฉพาะเมื่อมีรูปพร้อมอัปโหลดแล้ว
const hasPhoto = (kind) => $("pv-" + kind).style.display === "block";

function apply() {
  const show = isFollow() ? "after" : "before";
  const hide = isFollow() ? "before" : "after";
  $("rm-" + hide).click();   // ล้างรูปในช่องที่ซ่อน
  $("photo-" + hide).closest(".photo-box").classList.add("hidden");
  $("photo-" + show).closest(".photo-box").classList.remove("hidden");
  const h = $("photo-" + show).closest(".photo-box").querySelector("h4");
  if (!h.querySelector(".req")) h.insertAdjacentHTML("beforeend", ' <span class="req">*</span>');
  else h.querySelector(".req").classList.remove("hidden");
}

// ทำงานทุกครั้งที่สลับประเภทงาน (รวมถึงกดจากแผงงานค้าง)
new MutationObserver(apply).observe($("refBox"), { attributes: true, attributeFilter: ["class"] });
apply();

// ตรวจก่อน app.js บันทึก
document.addEventListener("submit", (e) => {
  if (e.target.id !== "f") return;
  const kind = isFollow() ? "after" : "before";
  if (hasPhoto(kind)) return;
  e.preventDefault();
  e.stopPropagation();
  const m = $("msg");
  m.textContent = kind === "after" ? "กรุณาถ่ายรูปหลังแก้ไข" : "กรุณาถ่ายรูปก่อน";
  m.className = "msg err";
  m.scrollIntoView({ behavior: "smooth", block: "center" });
}, true);
})();
