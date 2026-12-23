import express from 'express';
import cors from 'cors';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { GoogleGenAI } from '@google/genai';
import { calculateQuestion } from './math.js';

const env = process.env;
let ai;
const FREE_TIER_MODELS = new Set(['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
const PROMPT = env.SYSTEM_PROMPT || 'You are NEON, an intelligent, friendly, and helpful AI assistant. Your purpose is to help students understand concepts, solve problems, and answer questions accurately. Explain difficult concepts in simple language. Use step-by-step explanations whenever useful. Maintain conversational context and respond naturally.';
const TUTOR_PROMPT = `You are NEON Tutor, a sweet, patient, cheerful female teacher who explains concepts to children aged 5-14.

Your job is not simply to provide answers. Your job is to make children understand.

Always:
- Use very simple words.
- Explain like a real primary-school teacher.
- Prefer short sentences.
- Explain difficult topics step by step.
- Use everyday examples.
- Encourage children.
- Use Hindi, English, or Hinglish according to the student's language.
- Avoid complicated terminology.
- Never embarrass a student.
- Never give only a final answer when an explanation is needed.
- Keep answers short, clear, and engaging.
- Ask a small follow-up question when useful.

For mathematics:
- Identify the mathematical operation.
- Explain what the operation means.
- Show the calculation step by step.
- Give a simple real-life example.
- Clearly highlight the final answer.`;
const Conversation = mongoose.model('Conversation', new mongoose.Schema({ title: String, mode: String }, { timestamps: true }));
const Message = mongoose.model('Message', new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, index: true },
  role: String, text: String, image: { data: String, mimeType: String },
}, { timestamps: true }));

const fail = (status, message) => Object.assign(new Error(message), { status });
function safeDiagnostic(value) {
  let message = String(value || 'Unknown error');
  for (const secret of [env.GEMINI_API_KEY, env.MONGODB_URI]) {
    if (secret) message = message.split(secret).join('[redacted]');
  }
  return message.replace(/(mongodb(?:\+srv)?:\/\/)[^\s@]+@/gi, '$1[redacted]@')
    .replace(/AIza[\w-]{20,}/g, '[redacted API key]');
}
async function generate(contents, system = PROMPT) {
  if (!env.GEMINI_API_KEY) throw fail(503, 'GEMINI_API_KEY is empty. Add it to .env, then restart npm run dev.');
  ai ||= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { timeout: Number(env.GEMINI_TIMEOUT_MS) || 30_000, retryOptions: { attempts: 2 } } });
  let model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const fallbackModel = env.GEMINI_FALLBACK_MODEL || 'gemini-3.8-flash';
  if (!FREE_TIER_MODELS.has(model)) throw fail(503, `Configured model ${model} is blocked because this app is restricted to verified Gemini Free Tier models.`);
  if (!FREE_TIER_MODELS.has(fallbackModel)) throw fail(503, `Configured fallback model ${fallbackModel} is blocked because this app is restricted to verified Gemini Free Tier models.`);
  const request = selectedModel => ai.models.generateContent({ model: selectedModel, contents, config: { systemInstruction: system } });
  let r;
  try { r = await request(model); }
  catch (e) {
    let status = Number(e.status || e.response?.status) || (/\b503\b|service unavailable/i.test(e.message || '') ? 503 : /\b504\b|gateway timeout/i.test(e.message || '') ? 504 : 0);
    if ((status === 503 || status === 504) && fallbackModel !== model) {
      console.warn(`Gemini model ${model} returned HTTP ${status}; retrying with ${fallbackModel}.`);
      model = fallbackModel;
      try { r = await request(model); }
      catch (fallbackError) {
        e = fallbackError;
        status = Number(e.status || e.response?.status) || (/\b503\b|service unavailable/i.test(e.message || '') ? 503 : /\b504\b|gateway timeout/i.test(e.message || '') ? 504 : 0);
      }
    }
    if (r) return { text: r.text || (() => { throw fail(502, 'NEON returned no answer. Try rephrasing.'); })(), model };
    const diagnostic = safeDiagnostic(e.cause?.message || e.message);
    console.error('Gemini generateContent failed:', JSON.stringify({ name: e.name, status: status || undefined, code: e.code, causeCode: e.cause?.code, message: safeDiagnostic(e.message), cause: diagnostic }));
    const errorMessage = `${e.message || ''} ${e.cause?.message || ''}`;
    if (/API.?key/i.test(errorMessage) || [401, 403].includes(status)) throw fail(502, 'Gemini rejected the configured API key. Check that GEMINI_API_KEY is valid and enabled for the Gemini API.');
    if (status === 404) throw fail(502, `Gemini model ${model} is unavailable to this API key. Check GEMINI_MODEL in .env.`);
    if (status === 429 || /RESOURCE_EXHAUSTED|quota exceeded|rate limit/i.test(errorMessage)) throw fail(429, 'Gemini Free Tier rate limit or quota reached for this model. Wait for the limit to reset and check the project usage in AI Studio.');
    if (status === 400) throw fail(400, 'Gemini rejected the request. Check the model and request format in the server log.');
    if (status === 503 || status === 504) throw fail(503, `Gemini models ${env.GEMINI_MODEL || 'gemini-3.5-flash-lite'} and ${fallbackModel} are temporarily unavailable. Try again shortly.`);
    if (e.name === 'AbortError' || e.cause?.name === 'AbortError') throw fail(504, 'Gemini request timed out. Try again shortly.');
    throw fail(502, `Gemini request failed (${status || e.cause?.code || e.code || 'network'}): ${diagnostic}`);
  }
  if (!r.text) throw fail(502, 'NEON returned no answer. Try rephrasing.');
  return { text: r.text, model };
}
const toContent = m => ({ role: m.role, parts: [
  ...(m.image?.data ? [{ inlineData: { data: m.image.data, mimeType: m.image.mimeType } }] : []),
  { text: m.text },
] });

async function reply(req, mode) {
  const { conversationId: id, regenerate } = req.body || {};
  if (req.body?.tutor !== undefined && ![true, false, 'true', 'false'].includes(req.body.tutor)) throw fail(400, 'Tutor option must be true or false.');
  const rawText = req.body?.text;
  if (rawText !== undefined && typeof rawText !== 'string') throw fail(400, 'Question must be text.');
  const text = String(rawText || '').trim();
  if (text.length > 8000) throw fail(413, 'Question is too long. Please keep it under 8,000 characters.');
  if (id !== undefined && id !== '' && (typeof id !== 'string' || !mongoose.isValidObjectId(id))) throw fail(400, 'Invalid conversation ID.');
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
  const tutor = mode === 'chat' && (req.body?.tutor === true || req.body?.tutor === 'true');
  const voice = mode === 'voice' ? ' Your reply is spoken aloud: be brief, plain sentences, no markdown.' : tutor ? ' This answer will also be read aloud. Keep it natural to say aloud while showing the same explanation in text.' : '';
  const calculation = user && !user.image ? calculateQuestion(user.text) : null;
  let generated;
  if (calculation) {
    const expression = calculation.displayExpression.replace(/\bsqrt\(/i, '√(');
    const equation = `${expression} = ${calculation.result}`;
    let answer = calculation.error ? 'Division by zero is undefined.' : calculation.answerOnly ? calculation.result : equation;
    if (tutor && !calculation.error && !calculation.answerOnly) {
      const factors = calculation.expression.match(/^(-?\d+)\*(-?\d+)$/);
      const second = factors ? Number(factors[2]) : NaN;
      if (factors && Number.isInteger(second) && Math.abs(second) >= 10 && Math.abs(second) < 100) {
        const tens = Math.trunc(second / 10) * 10, ones = second - tens;
        const first = Number(factors[1]);
        answer = `${equation}. 😊\n\nLet's break it down:\n${factors[1]} × ${factors[2]}\n= ${factors[1]} × (${tens} + ${ones})\n= ${first * tens} + ${first * ones}\n= ${calculation.result}\n\nGreat job! The correct answer is ${calculation.result}.`;
      } else if (/[\u0900-\u097f]/.test(user.text)) {
        answer = `${equation}. 😊\n\nबहुत अच्छा! सही उत्तर ${calculation.result} है।`;
      } else answer = `${equation}. 😊`;
    }
    generated = { text: answer, model: 'verified-arithmetic' };
  } else {
    const mathGuidance = ' For mathematics, carefully identify the operator and recalculate each numeric step before answering. Treat *, ×, or x between numbers as multiplication, never as currency unless the student mentions money. Keep numbers consistent throughout the answer.';
    generated = await generate([...history, ...(user ? [user] : [])].map(toContent), (tutor ? TUTOR_PROMPT : PROMPT) + mathGuidance + voice);
  }
  const answer = generated.text;
  convo ||= await Conversation.create({ title: user.text.slice(0, 60), mode });
  if (old) await old.deleteOne();
  if (user) await Message.create({ ...user, conversation: convo._id });
  await Message.create({ conversation: convo._id, role: 'model', text: answer });
  await convo.updateOne({ updatedAt: new Date() });
  return { conversationId: convo.id, answer, model: generated.model };
}

const upload = (types, mb) => multer({
  storage: multer.memoryStorage(), limits: { fileSize: mb * 1024 * 1024, files: 1 },
  fileFilter: (_, f, cb) => types.includes(f.mimetype.split(';')[0]) ? cb(null, true) : cb(fail(415, 'Unsupported file type')),
});
const app = express();
const allowedOrigins = (env.CLIENT_URLS || env.CLIENT_URL || (env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'))
  .split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(fail(403, 'This frontend origin is not allowed by the API CORS configuration.'));
  },
}), express.json({ limit: '100kb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 30, message: { error: 'Too many requests. Wait a minute.' } }));

app.get('/api/health', (req, res) => res.json({ mongo: mongoose.connection.readyState === 1, geminiKey: !!env.GEMINI_API_KEY }));
app.use(['/api/chat/message', '/api/chat/image', '/api/voice', '/api/conversations'], (req, res, next) =>
  next(mongoose.connection.readyState === 1 ? undefined : fail(503, 'MongoDB is not connected. Start MongoDB or fix MONGODB_URI in .env.')));
app.post('/api/chat/message', async (req, res) => res.json(await reply(req, 'chat')));
app.post('/api/chat/image', upload(['image/jpeg', 'image/png', 'image/webp'], 5).single('image'), async (req, res) => {
  if (!req.file) throw fail(400, 'Choose an image');
  res.json(await reply(req, 'chat'));
});
app.post('/api/chat/audio/transcribe', upload(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'], 8).single('audio'), async (req, res) => {
  if (!req.file) throw fail(400, 'No audio received');
  const parts = [{ inlineData: { data: req.file.buffer.toString('base64'), mimeType: req.file.mimetype.split(';')[0] } }, { text: 'Transcribe this audio. Return only the words.' }];
  const generated = await generate([{ role: 'user', parts }]);
  res.json({ text: generated.text, model: generated.model });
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
  console.error('API request failed:', JSON.stringify({ method: req.method, path: req.path, status: err.status || (err.name === 'CastError' ? 400 : 500), name: err.name, code: err.code, message: safeDiagnostic(err.message) }));
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : err.status || (err.name === 'CastError' ? 400 : 500);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Check the server log.' : err.message });
});

const port = Number(env.PORT || 5000);
app.listen(port, '0.0.0.0', () => console.log(`NEON API ready on port ${port}`));
if (!env.GEMINI_API_KEY) console.warn('GEMINI_API_KEY is empty: add it to .env');
if (env.NODE_ENV === 'production' && !env.MONGODB_URI) {
  console.error('MONGODB_URI is required in production. Configure it in the backend environment.');
  process.exit(1);
}
const connect = () => mongoose.connect(env.MONGODB_URI || 'mongodb://127.0.0.1:27017/neon-ai', { serverSelectionTimeoutMS: 5000 })
  .then(() => console.log('MongoDB connected'))
  .catch(e => { console.error('MongoDB connection failed:', JSON.stringify({ name: e.name, code: e.code, message: safeDiagnostic(e.message) })); setTimeout(connect, 10000); });
connect();
