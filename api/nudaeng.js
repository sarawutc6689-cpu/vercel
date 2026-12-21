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

const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

async function post(name, url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!r.ok) {
    console.error(name, r.status, await r.text());
    throw Object.assign(new Error(name), { status: r.status });
  }
  return r.json();
}

async function askGemini(message) {
  const data = await post('gemini', `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    { 'x-goog-api-key': process.env.GEMINI_API_KEY },
    { system_instruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: message }] }] });
  return (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}

async function askGroq(message) {
  const data = await post('groq', 'https://api.groq.com/openai/v1/chat/completions',
    { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    { model: GROQ_MODEL, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: message }] });
  return data.choices?.[0]?.message?.content || '';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 1000) return res.status(400).json({ error: 'message' });

  // ใช้ Gemini ก่อน (ถ้ามี key) ถ้าไม่สำเร็จจึงใช้ Groq
  const providers = [];
  if (process.env.GEMINI_API_KEY) providers.push(askGemini);
  if (process.env.GROQ_API_KEY) providers.push(askGroq);
  if (!providers.length) return res.status(502).json({ error: 'ai', detail: 'no-key' });

  let last;
  for (const ask of providers) {
    try {
      const reply = await ask(message);
      if (reply) return res.status(200).json({ reply });
      last = new Error('empty');
    } catch (e) {
      console.error(e);
      last = e;
    }
  }
  return res.status(last.status === 429 ? 429 : 502).json({ error: 'ai', detail: `${last.message}-${last.status || ''}` });
}
