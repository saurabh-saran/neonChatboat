const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!SR;
let current;
export function stopListening() { if (current) { current.onresult = current.onend = current.onerror = null; current.abort(); current = null; } }
// one recognition session at a time
export function listen({ onText, onEnd, onError }) {
  if (!SR) return onError('Speech recognition is not supported here. Use Chrome or Edge.');
  stopListening();
  const r = current = new SR();
  r.lang = navigator.language;
  let heard = '', error = '';
  r.onresult = e => { heard = e.results[0][0].transcript; };
  r.onerror = e => { if (e.error !== 'no-speech') error = e.error; };
  r.onend = () => { current = null; if (error) onError(`Microphone error: ${error}`); else if (heard) onText(heard); else onEnd?.(); };
  r.start();
}
export function speak(text, onDone) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, ''));
  u.onend = u.onerror = () => onDone?.();
  speechSynthesis.speak(u);
}
