const SR = typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!SR;
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let current, holder;
// only one side (chat or voice) may use the mic or speaker at a time
function claim(owner, onStop) {
  const prev = holder;
  holder = { owner, onStop };
  if (prev && prev.owner !== owner) { stopListening(); speechSynthesis.cancel(); prev.onStop?.(); }
}
export function stopListening() { if (current) { current.onresult = current.onend = current.onerror = null; current.abort(); current = null; } }
export function listen({ owner, onStop, onText, onEnd, onError }) {
  if (!SR) return onError('Speech recognition is not supported here. Use Chrome or Edge.');
  if (!canSpeak) return onError('Voice features are not supported by this browser. Try Chrome or Edge.');
  claim(owner, onStop);
  stopListening();
  speechSynthesis.cancel();
  const r = current = new SR();
  r.lang = navigator.language;
  let heard = '', error = '';
  r.onresult = e => { heard = e.results[0][0].transcript.trim(); };
  r.onerror = e => { if (e.error !== 'no-speech') error = e.error; };
  r.onend = () => { current = null; if (error) onError(error === 'not-allowed' ? 'Microphone blocked. Allow it in the address bar.' : `Microphone error: ${error}`); else if (heard) onText(heard); else onEnd?.(); };
  r.start();
}
export function speak(text, onDone, { owner, onStop } = {}) {
  if (!canSpeak) return onDone?.();
  claim(owner, onStop);
  stopListening();
  speechSynthesis.cancel();
  // Chrome can cut off long utterances, so speak sentence by sentence
  const parts = text.replace(/[*#`_]/g, '').match(/[^.!?\n]{1,200}[.!?\n]*/g) || [];
  const queue = parts.map(p => new SpeechSynthesisUtterance(p));
  if (!queue.length) return onDone?.();
  let finished = false;
  const finish = () => { if (finished) return; finished = true; onDone?.(); };
  queue.at(-1).onend = finish;
  queue.at(-1).onerror = finish;
  queue.forEach(u => speechSynthesis.speak(u));
}
