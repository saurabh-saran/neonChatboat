import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Copy, ImagePlus, Mic, Pause, Play, RefreshCw, Send, Square, Trash2, Volume2, X } from 'lucide-react';
import { api, errorText } from './api';
import { speak } from './speech';
import { canTutorListen, canTutorSpeak, listenForTutor, pauseTutorSpeech, resumeTutorSpeech, speakForTutor, stopTutorListening, stopTutorSpeech as cancelTutorSpeech } from './tutorSpeech';
const TutorCharacter = lazy(() => import('./TutorCharacter'));

export default function Chat() {
  const [list, setList] = useState([]), [id, setId] = useState(localStorage.getItem('chat') || ''), [messages, setMessages] = useState([]);
  const [text, setText] = useState(''), [file, setFile] = useState(null), [preview, setPreview] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [mic, setMic] = useState(false);
  const [tutorActive, setTutorActive] = useState(false), [tutorState, setTutorState] = useState('idle'), [heard, setHeard] = useState(''), [tutorAnswer, setTutorAnswer] = useState(''), [tutorLanguage, setTutorLanguage] = useState('en-IN'), [paused, setPaused] = useState(false);
  const end = useRef(), sending = useRef(false), turn = useRef(0);
  const fetchError = e => setError(errorText(e));
  const loadList = () => api.get('/conversations').then(r => setList(r.data)).catch(fetchError);
  async function open(next) {
    if (tutorState === 'success') { turn.current++; setTutorState('idle'); }
    if (mic) { stopTutorListening(); setMic(false); setTutorState('idle'); }
    if (tutorState === 'speaking') { cancelTutorSpeech(); setTutorState('idle'); setPaused(false); }
    setId(next); localStorage.setItem('chat', next); setError('');
    try { const data = next ? (await api.get(`/conversations/${next}`)).data : []; setMessages(data); setTutorAnswer(data.filter(message => message.role === 'model').at(-1)?.text || ''); if (next && !data.length) { setId(''); localStorage.removeItem('chat'); } } catch (e) { fetchError(e); }
  }
  useEffect(() => { loadList(); open(id); }, []);
  useEffect(() => () => { turn.current++; stopTutorListening(); cancelTutorSpeech(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);
  useEffect(() => { if (!file) return setPreview(''); const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);

  async function send(regenerate, options = {}) {
    const messageText = options.text ?? text;
    if (sending.current || busy || (!regenerate && !messageText.trim() && !file)) return;
    stopTutorListening(); cancelTutorSpeech(); setMic(false); setPaused(false);
    const requestTurn = ++turn.current;
    if (!regenerate && tutorActive) setTutorState(options.tutor ? 'thinking' : 'idle');
    sending.current = true;
    setBusy(true); setError('');
    const pendingId = `pending-${Date.now()}`;
    if (!regenerate) setMessages(previous => [...previous, { _id: pendingId, role: 'user', text: messageText.trim() || 'Explain this image step by step.', createdAt: new Date().toISOString() }]);
    try {
      let body = { conversationId: id, text: messageText, regenerate, ...(options.tutor ? { tutor: true } : {}) };
      if (file && !regenerate && !options.tutor) { body = new FormData(); body.append('image', file); body.append('text', messageText); body.append('conversationId', id); }
      const { data } = await api.post(body instanceof FormData ? '/chat/image' : '/chat/message', body);
      if (!regenerate) { setText(''); setFile(null); }
      if (options.tutor && requestTurn === turn.current) setTutorAnswer(data.answer);
      await open(data.conversationId); await loadList();
      if (options.tutor && requestTurn === turn.current && data.answer) {
        setTutorState('success');
        await new Promise(resolve => setTimeout(resolve, 650));
        if (requestTurn === turn.current) speakForTutor(data.answer, () => { if (requestTurn === turn.current) { setTutorState('idle'); setPaused(false); } }, () => { if (requestTurn === turn.current) setTutorState('speaking'); });
      }
    } catch (e) { if (!regenerate) setMessages(previous => previous.filter(message => message._id !== pendingId)); fetchError(e); if (options.tutor) setTutorState('error'); }
    finally { sending.current = false; setBusy(false); }
  }
  const record = () => {
    if (mic) { stopTutorListening(); setMic(false); setTutorState('idle'); setHeard(''); return; }
    if (busy) return;
    cancelTutorSpeech(); setPaused(false); setTutorActive(true); setTutorState('listening'); setError(''); setHeard(''); setMic(true);
    listenForTutor({ language: tutorLanguage, onInterim: value => setHeard(value), onText: spoken => { setMic(false); setHeard(spoken); setText(spoken); send(false, { text: spoken, tutor: true }); }, onEnd: () => { setMic(false); setTutorState('idle'); if (!heard.trim()) setError('I didn’t catch that. Tap the microphone and try again.'); }, onError: message => { setMic(false); setTutorState('error'); setError(message); } });
  };
  const stopTutor = () => { turn.current++; cancelTutorSpeech(); setPaused(false); setTutorState('idle'); };
  const playMessage = message => { turn.current++; cancelTutorSpeech(); setPaused(false); setTutorState('idle'); speak(message); };
  const replayTutor = () => { if (!tutorAnswer) return; cancelTutorSpeech(); const replayTurn = ++turn.current; setPaused(false); setTutorState('idle'); speakForTutor(tutorAnswer, () => { if (replayTurn === turn.current) { setTutorState('idle'); setPaused(false); } }, () => { if (replayTurn === turn.current) setTutorState('speaking'); }); };
  const pauseTutor = () => { pauseTutorSpeech(); setPaused(true); setTutorState('idle'); };
  const resumeTutor = () => { resumeTutorSpeech(); setPaused(false); setTutorState('speaking'); };
  const remove = async () => { try { await api.delete(`/conversations/${id}`); await open(''); loadList(); } catch (e) { fetchError(e); } };

  return <section className="card flex flex-col h-[85dvh] p-4 min-w-0">
    <header className="flex items-center gap-2">
      <h1 className="brand-title text-2xl font-bold mr-auto">NEON</h1>
      <select aria-label="Conversation history" className="btn max-w-44" value={id} disabled={busy} onChange={e => open(e.target.value)}>
        <option value="">New chat</option>{list.map(c => <option key={c._id} value={c._id}>{c.title}</option>)}
      </select>
      {id && <button className="btn" aria-label="Delete chat" disabled={busy} onClick={remove}><Trash2 size={16} /></button>}
    </header>
    {tutorActive && <Suspense fallback={<div className="tutor-stage tutor-loading"><div className="tutor-speech-bubble">Getting your tutor ready…</div></div>}><TutorCharacter state={tutorState} heard={heard} mic={mic} language={tutorLanguage} onLanguage={setTutorLanguage} canListen={canTutorListen} canSpeak={canTutorSpeak} onClose={() => { turn.current++; stopTutorListening(); cancelTutorSpeech(); setMic(false); setTutorActive(false); setTutorState('idle'); setHeard(''); setPaused(false); }} /></Suspense>}
    <div className="flex-1 overflow-y-auto py-4 space-y-3" aria-live="polite">
      {!messages.length && <p className="text-2xl text-center mt-16">Hi! I'm NEON. Ask me anything, and I'll help you.</p>}
      {messages.map((m, i) => <div key={m._id} className={`rounded-3xl p-3 w-fit max-w-[88%] break-words ${m.role === 'user' ? 'chat-user ml-auto' : 'chat-assistant'}`}>
        {m.image?.data && <img alt="Uploaded" className="max-h-48 rounded-2xl mb-2" src={`data:${m.image.mimeType};base64,${m.image.data}`} />}
        <p className="whitespace-pre-wrap">{m.text}</p>
        <div className="flex flex-wrap items-center gap-1 text-xs opacity-70 mt-1">
          <time>{new Date(m.createdAt).toLocaleTimeString([], { timeStyle: 'short' })}</time>
          {m.role === 'model' && <>
            <button className="btn" aria-label="Copy" onClick={() => navigator.clipboard.writeText(m.text)}><Copy size={14} /></button>
            <button className="btn" aria-label="Listen" onClick={() => playMessage(m.text)}><Volume2 size={14} /></button>
            <button className="btn" aria-label="Stop audio" onClick={stopTutor}><Square size={14} /></button>
            {tutorActive && m.text === tutorAnswer && canTutorSpeak && <>
              <button className="btn" aria-label={paused ? 'Resume tutor answer' : tutorState === 'speaking' ? 'Pause tutor answer' : 'Play tutor answer'} onClick={paused ? resumeTutor : tutorState === 'speaking' ? pauseTutor : replayTutor}>{tutorState === 'speaking' && !paused ? <Pause size={14}/> : <Play size={14}/>}</button>
              <button className="btn" aria-label="Replay tutor answer" onClick={replayTutor}><RefreshCw size={14}/></button>
              <button className="btn" aria-label="Stop tutor answer" onClick={stopTutor}><Square size={14}/></button>
            </>}
            {i === messages.length - 1 && <button className="btn" aria-label="Regenerate" disabled={busy} onClick={() => send(true)}><RefreshCw size={14} /></button>}
          </>}
        </div>
      </div>)}
      {busy && tutorState !== 'success' && <p className="animate-pulse">NEON is typing…</p>}
      <div ref={end} />
    </div>
    {error && <p role="alert" className="error-note text-sm mb-2">{error}</p>}
    {preview && <div className="flex gap-2 mb-2"><img alt="Preview" src={preview} className="h-16 rounded-xl" /><button className="btn self-start" aria-label="Remove image" onClick={() => setFile(null)}><X size={14} /></button></div>}
    <div className="composer flex items-center gap-1 rounded-full p-1">
      <label className="btn" aria-label="Add image"><ImagePlus size={20} /><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e => { setFile(e.target.files[0] || null); e.target.value = ''; }} /></label>
      <input className="flex-1 min-w-0 bg-transparent outline-none px-2" aria-label="Message" placeholder="Ask me anything…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && send()} />
      <button className={`btn ${mic ? 'mic-recording animate-pulse' : ''}`} aria-label={mic ? 'Stop listening' : 'Ask NEON Tutor by voice'} title={canTutorListen ? (mic ? 'Stop listening' : 'Ask NEON Tutor by voice') : 'Speech recognition is not supported in this browser'} onClick={record} disabled={busy}><Mic size={20} /></button>
      <button className="btn btn-primary" aria-label="Send" disabled={busy || (!text.trim() && !file)} onClick={() => send()}><Send size={20} /></button>
    </div>
  </section>;
}
