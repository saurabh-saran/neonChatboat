import { useEffect, useRef, useState } from 'react';
import { Copy, ImagePlus, Mic, RefreshCw, Send, Square, Trash2, Volume2, X } from 'lucide-react';
import { api, errorText } from './api';
import { listen, speak } from './speech';

export default function Chat() {
  const [list, setList] = useState([]), [id, setId] = useState(localStorage.getItem('chat') || ''), [messages, setMessages] = useState([]);
  const [text, setText] = useState(''), [file, setFile] = useState(null), [preview, setPreview] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [mic, setMic] = useState(false);
  const end = useRef();
  const fetchError = e => setError(errorText(e));
  const loadList = () => api.get('/conversations').then(r => setList(r.data)).catch(fetchError);
  async function open(next) {
    setId(next); localStorage.setItem('chat', next); setError('');
    try { setMessages(next ? (await api.get(`/conversations/${next}`)).data : []); } catch (e) { fetchError(e); }
  }
  useEffect(() => { loadList(); open(id); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);
  useEffect(() => { if (!file) return setPreview(''); const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);

  async function send(regenerate) {
    if (busy || (!regenerate && !text.trim() && !file)) return;
    setBusy(true); setError('');
    try {
      let body = { conversationId: id, text, regenerate };
      if (file && !regenerate) { body = new FormData(); body.append('image', file); body.append('text', text); body.append('conversationId', id); }
      const { data } = await api.post(body instanceof FormData ? '/chat/image' : '/chat/message', body);
      if (!regenerate) { setText(''); setFile(null); }
      await open(data.conversationId); loadList();
    } catch (e) { fetchError(e); }
    setBusy(false);
  }
  const record = () => { setMic(true); listen({ onText: t => { setText(v => `${v} ${t}`.trim()); setMic(false); }, onEnd: () => setMic(false), onError: m => { setError(m); setMic(false); } }); };
  const remove = async () => { try { await api.delete(`/conversations/${id}`); await open(''); loadList(); } catch (e) { fetchError(e); } };

  return <section className="card flex flex-col h-[85dvh] p-4 min-w-0">
    <header className="flex items-center gap-2">
      <h1 className="text-2xl font-bold mr-auto">NEON</h1>
      <select aria-label="Conversation history" className="btn max-w-44" value={id} disabled={busy} onChange={e => open(e.target.value)}>
        <option value="">New chat</option>{list.map(c => <option key={c._id} value={c._id}>{c.title}</option>)}
      </select>
      {id && <button className="btn" aria-label="Delete chat" disabled={busy} onClick={remove}><Trash2 size={16} /></button>}
    </header>
    <div className="flex-1 overflow-y-auto py-4 space-y-3" aria-live="polite">
      {!messages.length && <p className="text-2xl text-center mt-16">Hi! I'm NEON. Ask me anything, and I'll help you.</p>}
      {messages.map((m, i) => <div key={m._id} className={`rounded-3xl p-3 w-fit max-w-[88%] break-words ${m.role === 'user' ? 'ml-auto bg-violet-200/80' : 'bg-white/80'}`}>
        {m.image?.data && <img alt="Uploaded" className="max-h-48 rounded-2xl mb-2" src={`data:${m.image.mimeType};base64,${m.image.data}`} />}
        <p className="whitespace-pre-wrap">{m.text}</p>
        <div className="flex items-center gap-1 text-xs opacity-70 mt-1">
          <time>{new Date(m.createdAt).toLocaleTimeString([], { timeStyle: 'short' })}</time>
          {m.role === 'model' && <>
            <button className="btn" aria-label="Copy" onClick={() => navigator.clipboard.writeText(m.text)}><Copy size={14} /></button>
            <button className="btn" aria-label="Listen" onClick={() => speak(m.text)}><Volume2 size={14} /></button>
            <button className="btn" aria-label="Stop audio" onClick={() => speechSynthesis.cancel()}><Square size={14} /></button>
            {i === messages.length - 1 && <button className="btn" aria-label="Regenerate" disabled={busy} onClick={() => send(true)}><RefreshCw size={14} /></button>}
          </>}
        </div>
      </div>)}
      {busy && <p className="animate-pulse">NEON is typing…</p>}
      <div ref={end} />
    </div>
    {error && <p role="alert" className="text-red-700 text-sm mb-2">{error}</p>}
    {preview && <div className="flex gap-2 mb-2"><img alt="Preview" src={preview} className="h-16 rounded-xl" /><button className="btn self-start" aria-label="Remove image" onClick={() => setFile(null)}><X size={14} /></button></div>}
    <div className="flex items-center gap-1 bg-white/70 rounded-full p-1">
      <label className="btn" aria-label="Add image"><ImagePlus size={20} /><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e => { setFile(e.target.files[0] || null); e.target.value = ''; }} /></label>
      <input className="flex-1 min-w-0 bg-transparent outline-none px-2" aria-label="Message" placeholder="Ask me anything…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && send()} />
      <button className={`btn ${mic ? 'animate-pulse !bg-fuchsia-300' : ''}`} aria-label="Record question" onClick={record}><Mic size={20} /></button>
      <button className="btn !bg-violet-600 text-white" aria-label="Send" disabled={busy} onClick={() => send()}><Send size={20} /></button>
    </div>
  </section>;
}
