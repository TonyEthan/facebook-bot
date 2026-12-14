const express = require('express');
const app = express();
app.use(express.json());

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

const BASE = 'https://raw.githubusercontent.com/TonyEthan/facebook-bot/main';

// ===== รายชื่อรูป 59 รูป =====
const A = ['a03','a17','a19','a21','a29','a38','a49','a54','a79','a83','a85','a87','a90','a93','a99','a105','a111','a113','a117','a119'];
const B = ['b01','b03','b07','b11','b13','b21','b23'];
const D = ['d01','d03','d05','d07','d09','d11','d13','d21','d23','d25','d29','d31','d33','d35','d37','d53','d55','d57','d59','d67','d71','d73','d77','d85','d87','d89'];
const SINGLES = ['dressmix','krajom1','review1','review2','review3','review4'];

// ===== ข้อความ 3 ชุด =====
// ถ้า MSG เก่าของพี่ต่างจากนี้ ให้ก๊อป MSG เก่ามาใส่ทับ 3 บรรทัดนี้ได้เลยครับ ส่วนอื่นไม่ต้องแก้ครับ
const MSG1 = `สวัสดีจ้าคุณพี่ 😘 ร้านอารมณ์ดี Shop ยินดีต้อนรับจ้า\nส่งรูปให้คุณพี่ดูครบแล้วนะจ๊ะ เลื่อนดูได้เลยจ้า`;
const MSG2 = `💰 ราคาจ้าคุณพี่\nกระโจมอก 60.-\nชุดนอนแขนระบาย 69.-\nชุดเดรสคอกลม 69.-\n\n4 ชุดขึ้นไปส่งฟรีจ้า 🎉`;
const MSG3 = `คุณพี่ชอบชุดไหน แคปหน้าจอส่งมาได้เลยนะจ๊ะ\nแล้วส่งชื่อ ที่อยู่ เบอร์โทรมาได้เลยจ้า เดี๋ยวรีบเช็คให้จ้า 😘`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ===== จำลูกค้า 72 ชม. =====
async function alreadySent(senderId) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return false;
  try {
    const res = await fetch(`${UPSTASH_URL}/get/sent:${senderId}`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
    });
    const data = await res.json();
    return data.result !== null;
  } catch (e) {
    console.log('Redis get error', e.message);
    return false;
  }
}

async function markSent(senderId) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  try {
    await fetch(`${UPSTASH_URL}/set/sent:${senderId}/1?EX=259200`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
    });
  } catch (e) {
    console.log('Redis set error', e.message);
  }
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

// ===== วิธีที่ 1: ส่งแบบลิงก์ (แบบเดิม) =====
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

// ===== วิธีที่ 2: โหลดรูปแล้วอัพโหลดตรงให้ Facebook (แก้ 2018007) =====
async function sendImageByUpload(senderId, url) {
  console.log('Trying upload method for:', url);
  const imgRes = await fetch(url);
  if (!imgRes.ok) throw new Error(`Download from GitHub failed: ${imgRes.status} ${url}`);
  const buf = Buffer.from(await imgRes.arrayBuffer());
  console.log(`Downloaded ${url} size: ${buf.length} bytes`);

  const form = new FormData();
  form.append('recipient', JSON.stringify({ id: senderId }));
  form.append('message', JSON.stringify({ attachment: { type: 'image', payload: { is_reusable: true } } }));
  form.append('filedata', new Blob([buf], { type: 'image/jpeg' }), 'image.jpg');

  const fbRes = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    body: form
  });
  const data = await fbRes.json();
  if (data.error) throw new Error(JSON.stringify(data.error));
  console.log('SendImage Upload OK:', url);
  return data;
}

// ===== ส่งรูป 1 รูป: ลองลิงก์ก่อน พังแล้วสลับเป็นอัพโหลด =====
async function sendImage(senderId, code) {
  const url = `${BASE}/${code}.jpg`;
  // รอบ 1: ลองแบบลิงก์
  try {
    await sendImageByUrl(senderId, url);
    return;
  } catch (e) {
    console.log(`SendImage URL failed for ${url}:`, e.message);
  }
  await sleep(1000);
  // รอบ 2-3: ลองแบบอัพโหลดตรง
  for (let attempt = 2; attempt <= 3; attempt++) {
    try {
      await sendImageByUpload(senderId, url);
      return;
    } catch (e) {
      console.log(`SendImage Upload failed attempt ${attempt} for ${url}:`, e.message);
      await sleep(1500);
    }
  }
  console.log(`SendImage GIVE UP for ${url} - check file in GitHub`);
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

// ===== Webhook =====
app.get('/', (req, res) => res.send('Bot ทำงานอยู่ครับ'));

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
          if (await alreadySent(senderId)) {
            console.log('Skip - already sent in 72h:', senderId);
            continue;
          }
          await markSent(senderId);
          console.log('Start sending to:', senderId);
          sendAll(senderId).catch(e => console.log('sendAll error', e.message));
        }
      }
    }
  } catch (e) {
    console.log('Webhook error', e.message);
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log(`Bot running on port ${PORT}`));
