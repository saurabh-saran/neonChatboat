const Recognition = typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
export const canTutorListen = !!Recognition;
export const canTutorSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
let recognition, chunks = [], chunkIndex = 0, afterSpeech, onSpeechStart, onWordProgress, onSpeechError, wordTimer;

export function stopTutorListening() {
  if (!recognition) return;
  const active = recognition; recognition = null;
  active.onresult = active.onend = active.onerror = null;
  try { active.abort(); } catch {}
}
function cancelSpeech() {
  if (canTutorSpeak) window.speechSynthesis.cancel();
  clearInterval(wordTimer); clearTimeout(wordTimer); wordTimer = undefined;
  chunks = []; chunkIndex = 0; afterSpeech = undefined; onSpeechStart = undefined; onWordProgress = undefined; onSpeechError = undefined;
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
function wordRanges(text, includeOperators = false) {
  const ranges = [];
  if (typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike || (includeOperators && /^[+×*÷/=−-]$/.test(part.segment))) {
        ranges.push({ start: part.index, end: part.index + part.segment.length, text: part.segment });
      }
    }
    return ranges;
  }
  const matcher = includeOperators ? /[\p{L}\p{M}\p{N}]+|[+×*÷/=−-]/gu : /[\p{L}\p{M}\p{N}]+/gu;
  for (const match of text.matchAll(matcher)) ranges.push({ start: match.index, end: match.index + match[0].length, text: match[0] });
  return ranges;
}
export function getTutorDisplayWordRanges(displayText) {
  return wordRanges(String(displayText ?? ''), true);
}
function normalizedWord(word) { return word.normalize('NFC').toLocaleLowerCase(); }
export function mapTutorSpeechWordRanges(displayText, speechText) {
  const displayWords = getTutorDisplayWordRanges(displayText);
  const spokenWords = wordRanges(speechText);
  const mapped = [];
  let displayCursor = 0;
  const mathWords = new Map([
    ['plus', ['+']], ['times', ['×', '*', 'x']], ['divided', ['÷', '/']], ['जोड़', ['+']], ['गुना', ['×', '*', 'x']], ['भाग', ['÷', '/']], ['equals', ['=']], ['बराबर', ['=']], ['minus', ['−', '-']], ['माइनस', ['−', '-']],
  ]);
  for (let i = 0; i < spokenWords.length; i++) {
    const spoken = spokenWords[i];
    const spokenNorm = normalizedWord(spoken.text);
    let sourceIndex = -1;
    const operators = mathWords.get(spokenNorm);
    if (operators && operators.includes(displayWords[displayCursor]?.text)) {
      sourceIndex = displayCursor;
      mapped.push({ ...spoken, displayIndex: sourceIndex });
      if (spokenNorm === 'divided' && normalizedWord(spokenWords[i + 1]?.text || '') === 'by') mapped.push({ ...spokenWords[++i], displayIndex: sourceIndex });
      displayCursor = sourceIndex + 1;
      continue;
    }
    for (let j = displayCursor; j < displayWords.length; j++) {
      if (normalizedWord(displayWords[j].text) === spokenNorm) { sourceIndex = j; break; }
    }
    if (sourceIndex >= 0) {
      mapped.push({ ...spoken, displayIndex: sourceIndex }); displayCursor = sourceIndex + 1; continue;
    }
    if (!operators) continue;
    sourceIndex = displayWords.findIndex((word, index) => index >= displayCursor && operators.includes(word.text));
    if (sourceIndex < 0) continue;
    mapped.push({ ...spoken, displayIndex: sourceIndex });
    if (spokenNorm === 'divided' && normalizedWord(spokenWords[i + 1]?.text || '') === 'by') {
      mapped.push({ ...spokenWords[++i], displayIndex: sourceIndex });
    }
    displayCursor = sourceIndex + 1;
  }
  return mapped;
}
export function mapTutorWordAtPosition(displayText, speechText, charIndex, charLength = 0) {
  const spoken = wordRanges(speechText);
  const boundaryEnd = charIndex + Math.max(0, charLength);
  const selected = spoken.findIndex(word => charIndex >= word.start && charIndex < word.end || charLength > 0 && word.start < boundaryEnd && word.end > charIndex);
  const position = selected >= 0 ? selected : spoken.findIndex(word => word.start >= charIndex);
  if (position < 0) return null;
  const mapped = mapTutorSpeechWordRanges(displayText, speechText);
  return mapped.find(word => word.start === spoken[position].start)?.displayIndex ?? mapped.find(word => word.start >= charIndex)?.displayIndex ?? null;
}
function splitSpeech(speechText) {
  const sentences = [...speechText.matchAll(/[^.!?।\n]+[.!?।\n]*/g)];
  const result = [];
  for (const match of sentences.length ? sentences : [{ 0: speechText, index: 0 }]) {
    let start = match.index, rest = match[0];
    const leading = rest.length - rest.trimStart().length;
    start += leading; rest = rest.trim();
    while (rest.length > 200) {
      let cut = rest.lastIndexOf(' ', 200); if (cut < 110) cut = 200;
      result.push({ text: rest.slice(0, cut), start }); rest = rest.slice(cut).trim(); start += cut;
      while (speechText[start] === ' ') start++;
    }
    if (rest) result.push({ text: rest, start });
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
  clearInterval(wordTimer); clearTimeout(wordTimer); wordTimer = undefined;
  if (chunkIndex >= chunks.length) { const done = afterSpeech; chunks = []; afterSpeech = undefined; onSpeechStart = undefined; onWordProgress = undefined; onSpeechError = undefined; done?.(); return; }
  const chunk = chunks[chunkIndex++];
  const utterance = new SpeechSynthesisUtterance(chunk.text);
  const hindi = /[\u0900-\u097f]/.test(utterance.text) || /(^|\s)(namaste|kya|hai|hain|kyun|kaise)(\s|$)/i.test(utterance.text);
  utterance.lang = hindi ? 'hi-IN' : 'en-IN'; utterance.voice = chooseVoice(utterance.lang); utterance.rate = .88; utterance.pitch = 1.08;
  utterance.onstart = () => {
    onSpeechStart?.();
    // Browsers that omit word boundary events get an explicitly approximate fallback.
    let last = -1;
    const words = chunk.words;
    wordTimer = setInterval(() => {
      if (window.speechSynthesis.paused) return;
      const elapsed = Math.max(0, Date.now() - chunk.startedAt);
      const estimate = Math.min(words.length - 1, Math.floor(elapsed / Math.max(240, 60000 / (155 * utterance.rate))));
      const word = words[estimate];
      if (word && word.displayIndex !== last) { last = word.displayIndex; onWordProgress?.({ wordIndex: word.displayIndex, exact: false }); }
    }, 120);
    chunk.startedAt = Date.now();
  };
  utterance.onboundary = event => {
    if (event.name && event.name !== 'word') return;
    const index = mapTutorWordAtPosition(chunk.displayText, chunk.speechText, chunk.start + event.charIndex, event.charLength);
    if (index == null || index === chunk.lastDisplayIndex) return;
    chunk.lastDisplayIndex = index;
    clearInterval(wordTimer); wordTimer = undefined;
    onWordProgress?.({ wordIndex: index, exact: true });
  };
  utterance.onend = nextChunk;
  utterance.onerror = event => {
    clearInterval(wordTimer); wordTimer = undefined;
    if (event.error === 'canceled' || event.error === 'interrupted') return;
    const failed = onSpeechError;
    cancelSpeech();
    failed?.(event.error || 'speech-error');
  };
  try { window.speechSynthesis.speak(utterance); }
  catch { const failed = onSpeechError; cancelSpeech(); failed?.('not-allowed'); }
}
export function speakForTutor(displayText, onDone, onStart, onProgress, onError) {
  if (!canTutorSpeak) { onError?.('unsupported'); return; }
  const speechText = cleanTutorSpeechText(displayText);
  stopTutorListening(); cancelSpeech(); chunks = splitSpeech(speechText).map(chunk => ({ ...chunk, displayText: String(displayText ?? ''), speechText, words: mapTutorSpeechWordRanges(displayText, speechText).filter(word => word.start >= chunk.start && word.start < chunk.start + chunk.text.length) })); chunkIndex = 0; afterSpeech = onDone; onSpeechStart = onStart; onWordProgress = onProgress; onSpeechError = onError;
  if (chunks.length) nextChunk(); else { onSpeechStart = undefined; onDone?.(); }
}
export function pauseTutorSpeech() { if (canTutorSpeak) window.speechSynthesis.pause(); }
export function resumeTutorSpeech() { if (canTutorSpeak) window.speechSynthesis.resume(); }
export function stopTutorSpeech() { cancelSpeech(); }
