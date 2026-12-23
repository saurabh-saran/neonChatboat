import express from 'express';
import cors from 'cors';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { GoogleGenAI } from '@google/genai';

const env = process.env;
for (const k of ['MONGODB_URI', 'GEMINI_API_KEY']) if (!env[k]) throw new Error(`Set ${k} in .env`);
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
const PROMPT = env.SYSTEM_PROMPT || 'You are NEON, an intelligent, friendly, and helpful AI assistant. Your purpose is to help students understand concepts, solve problems, and answer questions accurately. Explain difficult concepts in simple language. Use step-by-step explanations whenever useful. Maintain conversational context and respond naturally.';

const Conversation = mongoose.model('Conversation', new mongoose.Schema({ title: String, mode: String }, { timestamps: true }));
const Message = mongoose.model('Message', new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, index: true },
  role: String, text: String, image: { data: String, mimeType: String },
}, { timestamps: true }));

const fail = (status, message) => Object.assign(new Error(message), { status });
async function generate(contents, system = PROMPT) {
  const r = await ai.models.generateContent({ model: env.GEMINI_MODEL || 'gemini-3.8-flash', contents, config: { systemInstruction: system } });
  if (!r.text) throw fail(502, 'NEON returned no answer. Try rephrasing.');
  return r.text;
}
const toContent = m => ({ role: m.role, parts: [
  ...(m.image?.data ? [{ inlineData: { data: m.image.data, mimeType: m.image.mimeType } }] : []),
  { text: m.text },
] });

async function reply(req, mode) {
  const { conversationId: id, regenerate } = req.body || {};
  const text = String(req.body?.text || '').trim().slice(0, 8000);
  let convo = null;
  if (id) {
    convo = mongoose.isValidObjectId(id) && await Conversation.findOne({ _id: id, mode });
    if (!convo) throw fail(404, 'Conversation not found');
  }
  const history = convo ? await Message.find({ conversation: convo._id }).sort({ _id: -1 }).limit(20) : [];
  history.reverse();
  let old, user;
  if (regenerate === true) {
    if (history.at(-1)?.role !== 'model') throw fail(400, 'Nothing to regenerate');
    old = history.pop();
  } else {
    if (!text && !req.file) throw fail(400, 'Type a question first');
    user = { role: 'user', text: text || 'Explain this image step by step.' };
    if (req.file) user.image = { data: req.file.buffer.toString('base64'), mimeType: req.file.mimetype };
  }
  const voice = mode === 'voice' ? ' Your reply is spoken aloud: be brief, plain sentences, no markdown.' : '';
  const answer = await generate([...history, ...(user ? [user] : [])].map(toContent), PROMPT + voice);
  convo ||= await Conversation.create({ title: user.text.slice(0, 60), mode });
  if (old) await old.deleteOne();
  if (user) await Message.create({ ...user, conversation: convo._id });
  await Message.create({ conversation: convo._id, role: 'model', text: answer });
  await convo.updateOne({ updatedAt: new Date() });
  return { conversationId: convo.id, answer };
}

const upload = (types, mb) => multer({
  storage: multer.memoryStorage(), limits: { fileSize: mb * 1024 * 1024, files: 1 },
  fileFilter: (_, f, cb) => types.includes(f.mimetype.split(';')[0]) ? cb(null, true) : cb(fail(415, 'Unsupported file type')),
});
const app = express();
app.use(cors({ origin: env.CLIENT_URL || 'http://localhost:5173' }), express.json({ limit: '100kb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 30, message: { error: 'Too many requests. Wait a minute.' } }));

app.post('/api/chat/message', async (req, res) => res.json(await reply(req, 'chat')));
app.post('/api/chat/image', upload(['image/jpeg', 'image/png', 'image/webp'], 5).single('image'), async (req, res) => {
  if (!req.file) throw fail(400, 'Choose an image');
  res.json(await reply(req, 'chat'));
});
app.post('/api/chat/audio/transcribe', upload(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'], 8).single('audio'), async (req, res) => {
  if (!req.file) throw fail(400, 'No audio received');
  const parts = [{ inlineData: { data: req.file.buffer.toString('base64'), mimeType: req.file.mimetype.split(';')[0] } }, { text: 'Transcribe this audio. Return only the words.' }];
  res.json({ text: await generate([{ role: 'user', parts }]) });
});
app.post('/api/voice/message', async (req, res) => res.json(await reply(req, 'voice')));
app.get('/api/conversations', async (req, res) => res.json(await Conversation.find({ mode: req.query.mode === 'voice' ? 'voice' : 'chat' }).sort({ updatedAt: -1 }).limit(50)));
app.get('/api/conversations/:id', async (req, res) => res.json(await Message.find({ conversation: req.params.id }).sort({ _id: 1 })));
app.delete('/api/conversations/:id', async (req, res) => {
  await Message.deleteMany({ conversation: req.params.id });
  await Conversation.findByIdAndDelete(req.params.id);
  res.sendStatus(204);
});
app.use((err, req, res, next) => {
  console.error(err.message);
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : err.status || 500;
  res.status(status).json({ error: status === 429 ? 'Gemini free-tier limit reached. Try again shortly.' : status === 500 ? 'Something went wrong. Check the server log.' : err.message });
});

await mongoose.connect(env.MONGODB_URI);
app.listen(env.PORT || 5000, '127.0.0.1', () => console.log('NEON API ready'));
