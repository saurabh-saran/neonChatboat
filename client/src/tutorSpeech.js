const Recognition = typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
export const canTutorListen = !!Recognition;
export const canTutorSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let recognition, chunks = [], chunkIndex = 0, afterSpeech, onSpeechStart;

export function stopTutorListening() {
  if (!recognition) return;
  const active = recognition; recognition = null;
  active.onresult = active.onend = active.onerror = null;
  try { active.abort(); } catch {}
}
function cancelSpeech() {
  if (canTutorSpeak) window.speechSynthesis.cancel();
  chunks = []; chunkIndex = 0; afterSpeech = undefined; onSpeechStart = undefined;
}
export function listenForTutor({ language = 'en-IN', onText, onInterim, onEnd, onError }) {
  if (!Recognition) return onError('Speech recognition is not supported here. Try Chrome or Edge, or type your question.');
  stopTutorListening(); cancelSpeech();
  const active = recognition = new Recognition();
  active.lang = language; active.continuous = false; active.interimResults = true; active.maxAlternatives = 1;
  let finalText = '';
  active.onresult = event => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const phrase = event.results[i][0].transcript.trim();
      if (event.results[i].isFinal) finalText = `${finalText} ${phrase}`.trim(); else interim = `${interim} ${phrase}`.trim();
    }
    onInterim?.(`${finalText} ${interim}`.trim());
  };
  active.onerror = event => {
    const messages = { 'not-allowed': 'Microphone permission is blocked. Allow microphone access in your browser settings.', 'service-not-allowed': 'The browser speech service is unavailable. Check your connection or type your question.', 'audio-capture': 'No microphone was found. Connect a microphone or type your question.' };
    active._message = messages[event.error] || (event.error === 'no-speech' ? '' : `Microphone error: ${event.error}`);
  };
  active.onend = () => {
    if (recognition !== active) return;
    recognition = null;
    if (active._message) onError(active._message); else if (finalText) onText(finalText); else onEnd?.();
  };
  try { active.start(); } catch { recognition = null; onError('Could not start the microphone. Please try again.'); }
}
export function cleanTutorSpeechText(displayText) {
  const usesHindiScript = /[\u0900-\u097f]/.test(displayText);
  let speechText = String(displayText ?? '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0E\uFE0F\u200D\u20E3]/gu, ' ')
    .replace(/[•●▪◆◇■□★☆♥♡©®™]+/gu, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, ' ');
  const words = usesHindiScript
    ? { plus: 'जोड़', times: 'गुना', divide: 'भाग', equals: 'बराबर', minus: 'माइनस' }
    : { plus: 'plus', times: 'times', divide: 'divided by', equals: 'equals', minus: 'minus' };
  speechText = speechText
    .replace(/(\d)\s*\+\s*(?=\d)/g, `$1 ${words.plus} `)
    .replace(/(\d)\s*×\s*(?=\d)/g, `$1 ${words.times} `)
    .replace(/(\d)\s*\*\s*(?=\d)/g, `$1 ${words.times} `)
    .replace(/(\d)\s+[xX]\s+(?=\d)/g, `$1 ${words.times} `)
    .replace(/(\d)\s*÷\s*(?=\d)/g, `$1 ${words.divide} `)
    .replace(/(\d)\s*=\s*(?=\d)/g, `$1 ${words.equals} `)
    .replace(/(\d)\s*−\s*(?=\d)/g, `$1 ${words.minus} `)
    .replace(/(\d)\s+-\s+(?=\d)/g, `$1 ${words.minus} `)
    .replace(/[*#`_]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  return speechText;
}
function splitSpeech(speechText) {
  const sentences = speechText.match(/[^.!?।\n]+[.!?।\n]*/g) || [speechText];
  const result = [];
  for (const sentence of sentences) {
    let rest = sentence.trim();
    while (rest.length > 200) {
      let cut = rest.lastIndexOf(' ', 200); if (cut < 110) cut = 200;
      result.push(rest.slice(0, cut)); rest = rest.slice(cut).trim();
    }
    if (rest) result.push(rest);
  }
  return result;
}
function chooseVoice(language) {
  const voices = window.speechSynthesis.getVoices();
  const prefix = language.toLowerCase().startsWith('hi') ? 'hi' : 'en';
  const suitable = voices.filter(voice => voice.lang.toLowerCase().startsWith(prefix));
  return suitable.find(voice => /female|woman|zira|samantha|karen|veena|heera|google.*(hindi|english)/i.test(voice.name)) || suitable[0] || voices[0];
}
function nextChunk() {
  if (chunkIndex >= chunks.length) { const done = afterSpeech; chunks = []; afterSpeech = undefined; onSpeechStart = undefined; done?.(); return; }
  const utterance = new SpeechSynthesisUtterance(chunks[chunkIndex++]);
  const hindi = /[\u0900-\u097f]/.test(utterance.text) || /(^|\s)(namaste|kya|hai|hain|kyun|kaise)(\s|$)/i.test(utterance.text);
  utterance.lang = hindi ? 'hi-IN' : 'en-IN'; utterance.voice = chooseVoice(utterance.lang); utterance.rate = .88; utterance.pitch = 1.08;
  utterance.onstart = () => onSpeechStart?.();
  utterance.onend = nextChunk;
  utterance.onerror = event => { if (event.error !== 'canceled' && event.error !== 'interrupted') nextChunk(); };
  window.speechSynthesis.speak(utterance);
}
export function speakForTutor(displayText, onDone, onStart) {
  if (!canTutorSpeak) return onDone?.();
  const speechText = cleanTutorSpeechText(displayText);
  stopTutorListening(); cancelSpeech(); chunks = splitSpeech(speechText); chunkIndex = 0; afterSpeech = onDone; onSpeechStart = onStart;
  if (chunks.length) nextChunk(); else { onSpeechStart = undefined; onDone?.(); }
}
export function pauseTutorSpeech() { if (canTutorSpeak) window.speechSynthesis.pause(); }
export function resumeTutorSpeech() { if (canTutorSpeak) window.speechSynthesis.resume(); }
export function stopTutorSpeech() { cancelSpeech(); }
