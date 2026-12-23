import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Mic, MicOff, RotateCcw, Square, X } from 'lucide-react';
import { api, errorText } from './api';
import { canListen, canSpeak, listen, speak, stopListening } from './speech';

const label = { idle: 'Tap to talk to NEON', listening: 'NEON is listening...', processing: 'NEON is thinking...', speaking: 'NEON is speaking...', error: 'Something went wrong. Try again.' };
const motions = { idle: [[1, 1.02, 1], 4], listening: [[1, 1.12, 1], 1.2], processing: [[1, .92, 1], .8], speaking: [[1, 1.1, .97, 1.07, 1], .9], error: [[1, 1], 1] };

export default function Voice() {
  const [state, setState] = useState('idle'), [answer, setAnswer] = useState(''), [muted, setMuted] = useState(false), [error, setError] = useState('');
  const s = useRef({ live: false, muted: false, turn: 0, id: '' }).current;

  const drop = () => { s.live = false; s.turn++; setState('idle'); };

  function hear() {
    const turn = ++s.turn;
    if (s.muted) return setState('idle');
    setState('listening'); setError('');
    listen({
      owner: 'voice', onStop: drop,
      onText: t => ask(t, turn),
      onEnd: () => { if (turn === s.turn) s.live ? setTimeout(() => turn === s.turn && hear(), 300) : setState('idle'); },
      onError: m => { s.live = false; setError(m); setState('error'); },
    });
  }
  async function ask(text, turn) {
    setState('processing');
    try {
      const { data } = await api.post('/voice/message', { text, conversationId: s.id });
      if (turn !== s.turn) return;
      s.id = data.conversationId; setAnswer(data.answer); say(data.answer);
    } catch (e) { if (turn === s.turn) { s.live = false; setError(errorText(e)); setState('error'); } }
  }
  // mic stays closed while speaking, so NEON never hears itself
  function say(text) {
    stopListening();
    const turn = ++s.turn;
    setState('speaking');
    speak(text, () => { if (turn === s.turn) s.live ? hear() : setState('idle'); }, { owner: 'voice', onStop: drop });
  }
  function halt() { s.turn++; stopListening(); speechSynthesis.cancel(); setState('idle'); }
  const end = () => { s.live = false; s.id = ''; setAnswer(''); halt(); };
  const interrupt = () => { s.live = false; halt(); };
  const toggleMute = () => { s.muted = !s.muted; setMuted(s.muted); if (s.muted && state === 'listening') halt(); else if (!s.muted && s.live && state === 'idle') hear(); };
  const tap = () => { if (state === 'speaking') { halt(); if (s.live) hear(); } else if (state !== 'processing') hear(); };
  useEffect(() => () => { s.live = false; halt(); }, []);
  const [scale, duration] = motions[state];

  return <section className="card flex flex-col items-center text-center gap-4 p-6 min-h-[85dvh] justify-center min-w-0">
    <div className="relative grid place-items-center h-64 w-64">
      {[0, 1].map(i => <motion.span key={i} className="voice-ripple absolute h-52 w-52 rounded-full border pointer-events-none" animate={state === 'idle' ? { scale: 1, opacity: .3 } : { scale: [1, 1.35], opacity: [.7, 0] }} transition={{ repeat: state === 'idle' ? 0 : Infinity, duration: duration * 1.6, delay: i * duration * .8 }} />)}
      <motion.button className="orb" aria-label={label[state]} onClick={tap} animate={{ scale, y: [0, -8, 0] }} transition={{ scale: { repeat: Infinity, duration }, y: { repeat: Infinity, duration: 5 } }} />
    </div>
    <h2 className="brand-highlight text-4xl font-medium">Hello! I'm NEON</h2>
    <p className="text-xl">Talk to me naturally. I'm listening.</p>
    {(!canListen || !canSpeak) && <p className="status-note text-sm">Voice input and playback need a supported browser such as Chrome or Edge.</p>}
    <p role="status" className="status-note font-bold">{label[state]}</p>
    {error && <p className="error-note text-sm">{error}</p>}
    {answer && <p className="max-h-32 overflow-y-auto max-w-md">{answer}</p>}
    <div className="flex flex-wrap justify-center gap-2">
      <button className="btn btn-primary !px-5" onClick={() => { s.live = true; hear(); }} disabled={!canListen || state === 'processing'}>Start conversation</button>
      <button className="btn" aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>{muted ? <MicOff /> : <Mic />}</button>
      <button className="btn" aria-label="Stop or interrupt" disabled={state === 'idle' || state === 'error'} onClick={interrupt}><Square /></button>
      <button className="btn" aria-label="Replay response" disabled={!answer || state === 'processing'} onClick={() => say(answer)}><RotateCcw /></button>
      <button className="btn" aria-label="End conversation" onClick={end}><X /></button>
    </div>
  </section>;
}
