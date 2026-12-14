const express = require('express');
const app = express();
app.use(express.json());

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'MyBotToken2024';
const PORT = process.env.PORT || 10000;

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

const processedMids = new Set();
const welcomedUsers = new Map();

// 72 ชม. = 72 * 60 * 60 = 259200 วินาที
const MEMORY_SECONDS = 259200;

async function hasWelcomed(senderId) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return welcomedUsers.has(senderId);
  try {
    const res = await fetch(`${UPSTASH_URL}/get/welcomed:${senderId}`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
    });
    const data = await res.json();
    return !!data.result;
  } catch (e) { return welcomedUsers.has(senderId); }
}

async function markWelcomed(senderId) {
  welcomedUsers.set(senderId, Date.now());
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  try {
    await fetch(`${UPSTASH_URL}/set/welcomed:${senderId}/1/EX/${MEMORY_SECONDS}`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
    });
  } catch (e) { console.log("Upstash set error:", e.message); }
}

const MSG1 = `ชุดนอนแขนระบาย ✅
ผ้านิ่มใส่สบาย สีไม่ตก 
▶ มีกระเป๋า 2 ข้างใส่ของได้จริง
▶ อกฟรีไซส์ 34 ยืดได้ถึง 52 นิ้ว
▶ ความยาว 42 นิ้ว 

2 ชุด 69×2=138 +ค่าส่ง 50.-
4 ชุด 69×4=276.- ส่งฟรี💥
10 ชุด 69×10=690.-ส่งฟรี💥💥
ปลายทางไม่บวกเพิ่ม✅

ด่วน❗❗สินค้ามีจำนวนจำกัด`;

const MSG2 = `คละรวมกันได้นะจ้ะ❤❤
▶ ชุดกระโจมอก 60.-
▶ ชุดนอนแขนระบาย 69.-
▶ ชุดเดรสคอกลม 69.-

4 ชุดขึ้นไปส่งฟรี ✅💥`;

const MSG3 = `คุณพี่รับกี่ชุดดีจ้ะ😘`;

const BASE_URL = 'https://raw.githubusercontent.com/TonyEthan/facebook-bot/main/';
// เรียงส่ง a หมดก่อน แล้วค่อย b แล้วค่อย d
const CODES_A = [
  'a03','a17','a19','a21','a29','a38','a49','a54',
  'a79','a83','a85','a87','a90','a93','a99',
  'a105','a111','a113','a117','a119'
];
const CODES_B = [
  'b01','b03','b07','b11','b13','b21','b23'
];
const CODES_D = [
  'd01','d03','d05','d07','d09','d11','d13','d21','d23','d25','d29','d31','d33','d35','d37','d53','d55','d57','d59','d67','d71','d73','d77','d85','d87','d89'
];
const CODES_BATCH4 = [...CODES_A, ...CODES_B, ...CODES_D];
const GROUP_BATCH4 = CODES_BATCH4.map(code => `${BASE_URL}${code}.jpg`);
const CODES_SINGLE = ['dressmix','krajom1','review1','review2','review3','review4'];
const GROUP_SINGLE = CODES_SINGLE.map(code => `${BASE_URL}${code}.jpg`);

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

async function sendMessage(senderId, text) {
  try {
    const res = await fetch(`https://graph.facebook.com/v18.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: senderId }, message: { text: text } })
    });
    const data = await res.json(); console.log("SendMessage result:", JSON.stringify(data)); return data;
  } catch (e) { console.log("SendMessage error:", e.message); }
}

async function sendImage(senderId, imageUrl, attempt = 1) {
  try {
    const res = await fetch(`https://graph.facebook.com/v18.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: senderId }, message: { attachment: { type: 'image', payload: { url: imageUrl, is_reusable: true } } } })
    });
    const data = await res.json();
    if (data.error) {
      console.log(`SendImage failed attempt ${attempt} for ${imageUrl}:`, JSON.stringify(data));
      if (attempt < 5) {
        // รอนานขึ้นเรื่อยๆ ให้ Facebook หายติดลิมิตก่อน: 5วิ / 15วิ / 30วิ / 30วิ
        const wait = attempt === 1 ? 5000 : attempt === 2 ? 15000 : 30000;
        console.log(`Retry ${imageUrl} in ${wait/1000}s...`);
        await delay(wait);
        return sendImage(senderId, imageUrl, attempt + 1);
      }
    } else {
      console.log("SendImage result:", JSON.stringify(data));
    }
    return data;
  } catch (e) {
    console.log("SendImage error:", e.message);
    if (attempt < 5) {
      const wait = attempt === 1 ? 5000 : attempt === 2 ? 15000 : 30000;
      await delay(wait);
      return sendImage(senderId, imageUrl, attempt + 1);
    }
    return null;
  }
}

async function sendImagesBatch4(senderId, images) {
  // ส่งทีละรูป ช้าลง + พักทุก 15 รูป ให้ Facebook หายใจทัน
  for (let i = 0; i < images.length; i++) {
    await sendImage(senderId, images[i]);
    await delay(1500);
    if ((i + 1) % 15 === 0) {
      console.log(`Sent ${i + 1} images, rest 10s...`);
      await delay(10000);
    }
  }
}
async function sendImagesSingle(senderId, images) {
  for (const url of images) { await sendImage(senderId, url); await delay(1500); }
}
async function sendAllImages(senderId) {
  await sendImagesBatch4(senderId, GROUP_BATCH4);
  await sendImagesSingle(senderId, GROUP_SINGLE);
}

app.get('/', (req, res) => res.send('Bot ทำงานอยู่ครับ'));
app.get('/privacy', (req, res) => {
  res.send(`<h1>Privacy Policy - เพจอารมณ์ดี Shop</h1><p>เราเก็บข้อมูลแชทเพื่อตอบคำถามและจัดส่งสินค้าเท่านั้น ไม่ขายข้อมูลให้ใคร หากต้องการลบข้อมูล กรุณาทักแชทเพจ อารมณ์ดี Shop</p>`);
});
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode']; const token = req.query['hub.verify_token']; const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) return res.status(200).send(challenge);
  return res.sendStatus(403);
});
app.post('/webhook', (req, res) => {
  res.sendStatus(200);
  const body = req.body;
  if (body.object !== 'page') return;
  body.entry?.forEach(entry => {
    entry.messaging?.forEach(event => { handleEvent(event).catch(e => console.log("handleEvent error:", e.message)); });
  });
});
async function handleEvent(event) {
  const senderId = event.sender?.id;
  if (!senderId) return;
  if (event.message?.is_echo) return;
  const msg = event.message?.text?.trim() || '';
  const attachments = event.message?.attachments || [];
  const imageUrls = attachments.filter(a => a.type === 'image').map(a => a.payload?.url).filter(Boolean);
  const hasAttachment = attachments.length > 0;
  const mid = event.message?.mid;
  if (mid) { if (processedMids.has(mid)) return; processedMids.add(mid); if (processedMids.size > 500) processedMids.clear(); }
  if (!msg && !hasAttachment) return;
  console.log("Received:", msg || "[ส่งรูปมา]", imageUrls.length ? `images:${imageUrls.length}` : "");
  try {
    const already = await hasWelcomed(senderId);
    if (already) {
      await markWelcomed(senderId);
      console.log("Already welcomed within 72h, skip sending images");
      return;
    }
    await markWelcomed(senderId);
    await sendAllImages(senderId);
    await sendMessage(senderId, MSG1);
    await sendMessage(senderId, MSG2);
    await sendMessage(senderId, MSG3);
    console.log("Welcome images sent, 72h memory");
  } catch (e) { console.log("handleEvent error:", e.message); }
}
app.listen(PORT, () => console.log(`Bot running on port ${PORT}`));
