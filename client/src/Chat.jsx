import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Copy, ImagePlus, Mic, Pause, Play, RefreshCw, Send, Sparkles, Square, Trash2, Volume2, X } from 'lucide-react';
import { api, errorText } from './api';
import { speak } from './speech';
import { canTutorListen, canTutorSpeak, getTutorDisplayWordRanges, listenForTutor, pauseTutorSpeech, resumeTutorSpeech, speakForTutor, stopTutorListening, stopTutorSpeech as cancelTutorSpeech } from './tutorSpeech';
const TutorCharacter = lazy(() => import('./TutorCharacter'));

export default function Chat({ onOpenAssistant }) {
  const [list, setList] = useState([]), [id, setId] = useState(localStorage.getItem('chat') || ''), [messages, setMessages] = useState([]);
  const [text, setText] = useState(''), [file, setFile] = useState(null), [preview, setPreview] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [mic, setMic] = useState(false);
  const [tutorActive, setTutorActive] = useState(false), [tutorState, setTutorState] = useState('idle'), [heard, setHeard] = useState(''), [tutorAnswer, setTutorAnswer] = useState(''), [tutorLanguage, setTutorLanguage] = useState('en-IN'), [paused, setPaused] = useState(false);
  const [mobileLayout, setMobileLayout] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const [activeWord, setActiveWord] = useState(null), [spokenThrough, setSpokenThrough] = useState(-1), [approxWordSync, setApproxWordSync] = useState(false);
  const end = useRef(), sending = useRef(false), turn = useRef(0), scrollBox = useRef(), wordRefs = useRef(new Map()), lastScrolledWord = useRef(null), composerInput = useRef(null);
  const clearHighlight = () => { setActiveWord(null); setSpokenThrough(-1); setApproxWordSync(false); lastScrolledWord.current = null; };
  const onWordProgress = progress => { setActiveWord(progress.wordIndex); setSpokenThrough(progress.wordIndex - 1); setApproxWordSync(!progress.exact); };
  const fetchError = e => setError(errorText(e));
  const loadList = () => api.get('/conversations').then(r => setList(r.data)).catch(fetchError);
  async function open(next) {
    if (tutorState === 'success') { turn.current++; setTutorState('idle'); }
    if (mic) { stopTutorListening(); setMic(false); setTutorState('idle'); }
    if (tutorState === 'speaking' || paused) { cancelTutorSpeech(); setTutorState('idle'); setPaused(false); }
    clearHighlight(); setId(next); localStorage.setItem('chat', next); setError('');
    try { const data = next ? (await api.get(`/conversations/${next}`)).data : []; setMessages(data); setTutorAnswer(data.filter(message => message.role === 'model').at(-1)?.text || ''); if (next && !data.length) { setId(''); localStorage.removeItem('chat'); } } catch (e) { fetchError(e); }
  }
  useEffect(() => { loadList(); open(id); }, []);
  useEffect(() => () => { turn.current++; stopTutorListening(); cancelTutorSpeech(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);
  useEffect(() => {
    if (activeWord == null || activeWord === lastScrolledWord.current) return;
    const box = scrollBox.current, target = wordRefs.current.get(activeWord);
    if (!box || !target) return;
    lastScrolledWord.current = activeWord;
    const boxRect = box.getBoundingClientRect(), targetRect = target.getBoundingClientRect(), margin = 34;
    const delta = targetRect.bottom > boxRect.bottom - margin ? targetRect.bottom - (boxRect.bottom - margin) : targetRect.top < boxRect.top + margin ? targetRect.top - (boxRect.top + margin) : 0;
    if (delta) box.scrollBy({ top: delta, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [activeWord]);
  useEffect(() => { if (!file) return setPreview(''); const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = event => setMobileLayout(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const input = composerInput.current;
    if (!input) return;
    if (!mobileLayout) { input.style.height = ''; return; }
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }, [text, mobileLayout]);

  async function send(regenerate, options = {}) {
    const messageText = options.text ?? text;
    if (sending.current || busy || (!regenerate && !messageText.trim() && !file)) return;
    stopTutorListening(); cancelTutorSpeech(); setMic(false); setPaused(false);
    const requestTurn = ++turn.current;
    setTutorActive(true); setTutorState('thinking');
    sending.current = true;
    setBusy(true); setError('');
    const pendingId = `pending-${Date.now()}`;
    if (!regenerate) setMessages(previous => [...previous, { _id: pendingId, role: 'user', text: messageText.trim() || 'Explain this image step by step.', createdAt: new Date().toISOString() }]);
    try {
      let body = { conversationId: id, text: messageText, regenerate, tutor: true };
      if (file && !regenerate) { body = new FormData(); body.append('image', file); body.append('text', messageText); body.append('conversationId', id); body.append('tutor', 'true'); }
      const { data } = await api.post(body instanceof FormData ? '/chat/image' : '/chat/message', body);
      if (!regenerate) { setText(''); setFile(null); }
      await open(data.conversationId); await loadList();
      if (requestTurn === turn.current && data.answer) {
        setTutorAnswer(data.answer);
        setTutorState('success');
        await new Promise(resolve => setTimeout(resolve, 650));
        if (requestTurn === turn.current) startTutorSpeech(data.answer, requestTurn);
      }
    } catch (e) { if (!regenerate) setMessages(previous => previous.filter(message => message._id !== pendingId)); fetchError(e); setTutorState('error'); }
    finally { sending.current = false; setBusy(false); }
  }
  const record = () => {
    if (mic) { stopTutorListening(); setMic(false); setTutorState('idle'); setHeard(''); return; }
    if (busy) return;
    cancelTutorSpeech(); clearHighlight(); setPaused(false); setTutorActive(true); setTutorState('listening'); setError(''); setHeard(''); setMic(true);
    listenForTutor({ language: tutorLanguage, onInterim: value => setHeard(value), onText: spoken => { setMic(false); setHeard(spoken); setText(spoken); send(false, { text: spoken, tutor: true }); }, onEnd: () => { setMic(false); setTutorState('idle'); if (!heard.trim()) setError('I didn’t catch that. Tap the microphone and try again.'); }, onError: message => { setMic(false); setTutorState('error'); setError(message); } });
  };
  const stopTutor = () => { turn.current++; cancelTutorSpeech(); setPaused(false); setTutorState('idle'); clearHighlight(); };
  const playMessage = message => { if (tutorActive && message === tutorAnswer) return replayTutor(); turn.current++; cancelTutorSpeech(); clearHighlight(); setPaused(false); setTutorState('idle'); speak(message); };
  const startTutorSpeech = (answer, playbackTurn) => {
    if (!canTutorSpeak) { setTutorState('idle'); setError('Spoken answers are unavailable in this browser. You can still read the answer.'); return; }
    clearHighlight(); setError(''); setPaused(false);
    speakForTutor(answer, () => { if (playbackTurn === turn.current) { setTutorState('idle'); setPaused(false); setSpokenThrough(getTutorDisplayWordRanges(answer).length - 1); setActiveWord(null); } }, () => { if (playbackTurn === turn.current) setTutorState('speaking'); }, onWordProgress, reason => {
      if (playbackTurn !== turn.current) return;
      setTutorState('idle'); setPaused(false); clearHighlight();
      setError(reason === 'not-allowed' || reason === 'audio-busy' ? 'Speech needs a user action in this browser. Tap Play to hear this answer.' : 'Speech could not start. Tap Play to try again.');
    });
  };
  const replayTutor = () => { if (!tutorAnswer) return; cancelTutorSpeech(); const replayTurn = ++turn.current; setTutorState('idle'); startTutorSpeech(tutorAnswer, replayTurn); };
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
    <div ref={scrollBox} className="flex-1 overflow-y-auto py-4 space-y-3" aria-live="polite">
      {!messages.length && <p className="text-2xl text-center mt-16">Hi! I'm NEON. Ask me anything, and I'll help you.</p>}
      {messages.map((m, i) => <div key={m._id} className={`rounded-3xl p-3 w-fit max-w-[88%] break-words ${m.role === 'user' ? 'chat-user ml-auto' : 'chat-assistant'}`}>
        {m.image?.data && <img alt="Uploaded" className="max-h-48 rounded-2xl mb-2" src={`data:${m.image.mimeType};base64,${m.image.data}`} />}
        <p className="whitespace-pre-wrap">{tutorActive && m.role === 'model' && m.text === tutorAnswer ? (() => { const ranges = getTutorDisplayWordRanges(m.text); const nodes = []; let cursor = 0; ranges.forEach((range, wordIndex) => { if (range.start > cursor) nodes.push(m.text.slice(cursor, range.start)); const className = wordIndex === activeWord ? 'tutor-word tutor-word-current' : wordIndex <= spokenThrough ? 'tutor-word tutor-word-spoken' : 'tutor-word'; nodes.push(<span key={range.start} ref={node => { if (node) wordRefs.current.set(wordIndex, node); else wordRefs.current.delete(wordIndex); }} className={className}>{m.text.slice(range.start, range.end)}</span>); cursor = range.end; }); if (cursor < m.text.length) nodes.push(m.text.slice(cursor)); return nodes; })() : m.text}</p>
        {tutorActive && m.role === 'model' && m.text === tutorAnswer && approxWordSync && tutorState === 'speaking' && <span className="word-sync-note">Word highlighting uses approximate timing in this browser.</span>}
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
    <div className="mobile-composer-area">
      {error && <p role="alert" className="error-note text-sm mb-2">{error}</p>}
      {preview && <div className="flex gap-2 mb-2"><img alt="Preview" src={preview} className="h-16 rounded-xl" /><button className="btn self-start" aria-label="Remove image" onClick={() => setFile(null)}><X size={14} /></button></div>}
      <div className="composer flex items-center gap-1 rounded-full p-1">
        <label className="btn composer-tool" aria-label="Add image"><ImagePlus size={20} /><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e => { setFile(e.target.files[0] || null); e.target.value = ''; }} /></label>
        <textarea ref={composerInput} rows={1} className="composer-message flex-1 min-w-0 bg-transparent outline-none px-2" aria-label="Message" placeholder={mobileLayout ? 'Ask NEON anything...' : 'Ask me anything…'} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (!mobileLayout || !e.shiftKey) && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button className={`btn composer-tool ${mic ? 'mic-recording animate-pulse' : ''}`} aria-label={mic ? 'Stop listening' : 'Ask NEON Tutor by voice'} title={canTutorListen ? (mic ? 'Stop listening' : 'Ask NEON Tutor by voice') : 'Speech recognition is not supported in this browser'} onClick={record} disabled={busy}><Mic size={20} /></button>
        <button className="btn btn-primary composer-tool" aria-label="Send" disabled={busy || (!text.trim() && !file)} onClick={() => send()}><Send size={19} /></button>
      </div>
      <button className="mobile-assistant-option" onClick={onOpenAssistant} aria-label="Open AI Assistant"><span className="mobile-assistant-icon"><Sparkles size={17} /></span><span>AI Assistant</span></button>
    </div>
  </section>;
}
