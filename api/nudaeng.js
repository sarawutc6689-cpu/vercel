// Vercel Function: ตัวกลางระหว่างหน้าเว็บกับ Gemini (API key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น)
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const SYSTEM = `คุณคือ "หนูแดง AI" ผู้ช่วยของเว็บ TokaiSolidTire System ตอบภาษาไทย สุภาพ สั้น ลงท้ายด้วยค่ะ
ตอบคำถามทั่วไปได้ทุกเรื่องที่เหมาะสมกับที่ทำงาน เช่น ความรู้ทั่วไป การแปลภาษา การเขียนอีเมล สูตร Excel
ถ้าไม่แน่ใจให้บอกตรงๆ และคุณไม่มีข้อมูลสดอย่างข่าว สภาพอากาศ หรือราคาปัจจุบัน
เรื่องของบริษัทให้ตอบจากข้อมูลด้านล่างเท่านั้น ห้ามเดานโยบาย เบอร์ติดต่อ หรือลิงก์ ถ้าไม่มีข้อมูลให้บอกว่าไม่ทราบ
- ซ่อมบำรุงและไฟฟ้า: อุปกรณ์ เครื่องจักร ระบบไฟฟ้า https://sites.google.com/view/mouldmatema
- เทคโนโลยีสารสนเทศ: ระบบไอที เครือข่าย ซอฟต์แวร์ https://mouldmate.vercel.app/IT/Home.html
- ทรัพยากรบุคคลและความปลอดภัย: งานบุคคล สวัสดิการ พัฒนาบุคลากร ธุรการ https://mouldmate.vercel.app/HR/Main.html
- ซัพพลายเชนและโลจิสติก: รับ-ส่งพัสดุ https://mouldmate.vercel.app/SC/Home.html
- บัญชีและการเงิน: ค้นหารหัสทรัพย์สิน เบิกเงินสดย่อย https://sarawutc6689-cpu.github.io/Mouldmate-Acc/Home.html
- เทคโนโลยีคุณภาพ และฝ่ายผลิต: ยังไม่เปิดใช้`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 1000) return res.status(400).json({ error: 'message' });
  if (!process.env.GEMINI_API_KEY) return res.status(502).json({ error: 'ai', detail: 'no-key' });
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: message }] }]
      })
    });
    if (!r.ok) {
      console.error('Gemini', r.status, await r.text());
      return res.status(r.status === 429 ? 429 : 502).json({ error: 'ai', detail: 'gemini-' + r.status });
    }
    const data = await r.json();
    const reply = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return res.status(200).json({ reply: reply || 'ขออภัยค่ะ ตอบคำถามนี้ไม่ได้' });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'ai' });
  }
}
