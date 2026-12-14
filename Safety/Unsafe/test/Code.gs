/**
 * Google Apps Script — รับรูปจากหน้าเว็บแล้วบันทึกลงโฟลเดอร์ Google Drive
 * วิธี deploy: script.google.com > New project > วางโค้ดนี้ > Deploy > New deployment
 *   Type: Web app | Execute as: Me | Who has access: Anyone
 * แล้วนำ URL (ลงท้าย /exec) ไปใส่ใน config.js (APPS_SCRIPT_URL)
 */
const FOLDER_ID = '1EOShLB1lwlyBiebw1PaTAltjVCG4b_lr';
const SECRET = 'เปลี่ยนเป็นรหัสลับของคุณ';   // ต้องตรงกับ UPLOAD_TOKEN ใน config.js

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== SECRET) return out({ ok: false, error: 'unauthorized' });
    if (!/^SF-(UC|UA)-\d{8}-\d{4}$/.test(d.reportNo)) return out({ ok: false, error: 'bad reportNo' });
    if (!/^image\/(jpeg|png|webp)$/.test(d.mime)) return out({ ok: false, error: 'bad mime' });

    const root = DriveApp.getFolderById(FOLDER_ID);
    // แยกโฟลเดอร์ย่อยตามเลขที่งาน
    const it = root.getFoldersByName(d.reportNo);
    const folder = it.hasNext() ? it.next() : root.createFolder(d.reportNo);

    const blob = Utilities.newBlob(Utilities.base64Decode(d.data), d.mime, String(d.fileName).replace(/[^\w.\-]/g, '_'));
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return out({
      ok: true,
      fileId: file.getId(),
      url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600'
    });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
