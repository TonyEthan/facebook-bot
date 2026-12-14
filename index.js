const express = require('express');
const app = express();
app.use(express.json());

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

const BASE = 'https://raw.githubusercontent.com/TonyEthan/facebook-bot/main';

// ===== รายชื่อรูป 57 รูป - ลบ a99, d59 แล้ว =====
const A = ['a03','a17','a19','a21','a29','a38','a49','a54','a79','a83','a85','a87','a90','a93','a105','a111','a113','a117','a119'];
const B = ['b01','b03','b07','b11','b13','b21','b23'];
const D = ['d01','d03','d05','d07','d09','d11','d13','d21','d23','d25','d29','d31','d33','d35','d37','d53','d55','d57','d67','d71','d73','d77','d85','d87','d89'];
const SINGLES = ['dressmix','krajom1','review1','review2','review3','review4'];

// ===== ข้อความ 3 ก้อน เหมือนเดิมเป๊ะๆ =====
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

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ===== กันส่งซ้ำ 72 ชม. จากข้อความล่าสุด =====
const sending = new Set();
const memoryFallback = new Map();

console.log('Memory configured:', !!(UPSTASH_URL && UPSTASH_TOKEN));

async function tryClaim(senderId) {
  if (sending.has(senderId)) {
    console.log('Skip - already sending to:', senderId);
    return false;
  }
  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      const res = await fetch(`${UPSTASH_URL}/set/sent:${senderId}/1/EX/259200/NX`, {
        headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
      });
      const data = await res.json();
      console.log(`Redis claim for ${senderId}:`, JSON.stringify(data));
      if (data.result === 'OK') {
        sending.add(senderId);
        return true;
      }
      if (data.error) {
        console.log('Redis SET error, checking with GET:', JSON.stringify(data));
        const getRes = await fetch(`${UPSTASH_URL}/get/sent:${senderId}`, {
          headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
        });
        const getData = await getRes.json();
        console.log(`Redis get for ${senderId}:`, JSON.stringify(getData));
        if (getData.result === null || getData.result === undefined) {
          await fetch(`${UPSTASH_URL}/set/sent:${senderId}/1/EX/259200`, {
            headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
          });
          sending.add(senderId);
          return true;
        }
        console.log('Skip - already sent in 72h, extend timer:', senderId);
        await fetch(`${UPSTASH_URL}/expire/sent:${senderId}/259200`, {
          headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
        });
        return false;
      }
      console.log('Skip - already sent in 72h, extend timer:', senderId);
      await fetch(`${UPSTASH_URL}/expire/sent:${senderId}/259200`, {
        headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
      });
      return false;
    } catch (e) {
      console.log('Redis claim error:', e.message);
    }
  }
  const last = memoryFallback.get(senderId);
  if (last && Date.now() - last < 259200000) {
    console.log('Skip - already sent in 72h (memory):', senderId);
    memoryFallback.set(senderId, Date.now());
    return false;
  }
  memoryFallback.set(senderId, Date.now());
  sending.add(senderId);
  return true;
}

// ===== ส่งข้อความ =====
async function sendText(senderId, text) {
  const res = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { id: senderId }, message: { text } })
  });
  const data = await res.json();
  console.log('SendText result:', JSON.stringify(data));
  return data;
}

// ===== วิธีที่ 1: ส่งแบบลิงก์ =====
async function sendImageByUrl(senderId, url) {
  const res = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { id: senderId },
      message: { attachment: { type: 'image', payload: { url, is_reusable: true } } }
    })
  });
  const data = await res.json();
  if (data.error) throw new Error(JSON.stringify(data.error));
  console.log('SendImage URL OK:', url);
  return data;
}

// ===== วิธีที่ 2: โหลดรูปแล้วอัพโหลดตรง =====
async function sendImageByUpload(senderId, url) {
  console.log('Trying upload method for:', url);
  const imgRes = await fetch(url);
  if (!imgRes.ok) throw new Error(`Download failed: ${imgRes.status} ${url}`);
  const imgData = await imgRes.arrayBuffer();
  console.log(`Downloaded ${url} size: ${imgData.byteLength} bytes`);
  const form = new FormData();
  form.append('recipient', JSON.stringify({ id: senderId }));
  form.append('message', JSON.stringify({ attachment: { type: 'image', payload: { is_reusable: true } } }));
  form.append('filedata', new Blob([imgData], { type: 'image/jpeg' }), 'image.jpg');
  const fbRes = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    body: form
  });
  const data = await fbRes.json();
  if (data.error) throw new Error(JSON.stringify(data.error));
  console.log('SendImage Upload OK:', url);
  return data;
}

// ===== ส่งรูป 1 รูป =====
async function sendImage(senderId, code) {
  const url = `${BASE}/${code}.jpg`;
  try {
    await sendImageByUrl(senderId, url);
    return;
  } catch (e) {
    console.log(`SendImage URL failed for ${url}:`, e.message);
  }
  await sleep(1000);
  for (let attempt = 2; attempt <= 3; attempt++) {
    try {
      await sendImageByUpload(senderId, url);
      return;
    } catch (e) {
      console.log(`SendImage Upload failed attempt ${attempt} for ${url}:`, e.message);
      await sleep(1500);
    }
  }
  console.log(`SendImage GIVE UP for ${url}`);
}

// ===== ส่งทั้งหมด =====
async function sendAll(senderId) {
  const all = [...A, ...B, ...D, ...SINGLES];
  for (const code of all) {
    await sendImage(senderId, code);
    await sleep(1200);
  }
  await sleep(800);
  await sendText(senderId, MSG1);
  await sleep(800);
  await sendText(senderId, MSG2);
  await sleep(800);
  await sendText(senderId, MSG3);
}

// ===== หน้าเช็คความจำ =====
app.get('/', (req, res) => res.send('Bot ทำงานอยู่ครับ'));

app.get('/upstash-test', async (req, res) => {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return res.json({ ok: false, error: 'No Upstash env in Render' });
  try {
    const setRes = await fetch(`${UPSTASH_URL}/set/test-bot/1/EX/60`, { headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` } });
    const setData = await setRes.json();
    const getRes = await fetch(`${UPSTASH_URL}/get/test-bot`, { headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` } });
    const getData = await getRes.json();
    res.json({ ok: getData.result === '1', set: setData, get: getData, upstash_url_set: !!UPSTASH_URL });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) return res.status(200).send(challenge);
  return res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  res.status(200).send('EVENT_RECEIVED');
  try {
    const body = req.body;
    if (body.object !== 'page') return;
    for (const entry of body.entry || []) {
      for (const event of entry.messaging || []) {
        const senderId = event.sender?.id;
        if (!senderId) continue;
        if (event.message || event.postback) {
          const claimed = await tryClaim(senderId);
          if (!claimed) continue;
          sendAll(senderId)
            .catch(e => console.log('sendAll error', e.message))
            .finally(() => sending.delete(senderId));
        }
      }
    }
  } catch (e) {
    console.log('Webhook error', e.message);
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log(`Bot running on port ${PORT}`));
