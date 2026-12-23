import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const messages = {
  idle: 'Hi! I’m here when you’re ready.',
  listening: 'I’m listening!',
  thinking: 'Let me think!',
  speaking: 'Here’s your answer!',
  error: 'Oops! Let’s try that again.',
  success: 'You did it! Great question!',
};

const poses = {
  idle: { y: [0, -4, 0], rotate: [0, 1, 0] },
  listening: { y: -2, rotate: -3, scale: 1.025 },
  thinking: { y: [0, -2, 0], rotate: 5 },
  speaking: { y: [0, -2, 0], rotate: [0, -1, 0] },
  error: { rotate: [0, -3, 0], y: [0, 1, 0] },
  success: { y: [0, -10, 0], rotate: [0, 6, -5, 0], scale: [1, 1.06, 1] },
};

export default function TutorCharacter({ state, heard, mic, language, onLanguage, onClose, canListen, canSpeak }) {
  const reduceMotion = useReducedMotion();
  const pose = poses[state] || poses.idle;
  const repeated = !reduceMotion && ['idle', 'speaking', 'thinking'].includes(state);
  const transition = repeated
    ? { duration: state === 'speaking' ? 1.35 : state === 'idle' ? 3.8 : 2.2, repeat: Infinity, ease: 'easeInOut' }
    : { type: 'spring', stiffness: 250, damping: 22 };

  return <aside className={`tutor-stage tutor-stage-${state}`} aria-live="polite">
    <div className="tutor-visual" aria-label={`NEON Tutor is ${state}`}>
      <motion.div className="tutor-halo" animate={state === 'listening' || state === 'speaking' ? { scale: [1, 1.12, 1], opacity: [.3, .62, .3] } : { scale: 1, opacity: .28 }} transition={state === 'listening' || state === 'speaking' ? { duration: 1.8, repeat: reduceMotion ? 0 : Infinity } : { duration: .35}} />
      <AnimatePresence>
        {(state === 'listening' || state === 'speaking') && <motion.div className="tutor-wave tutor-wave-left" initial={{ opacity: 0, x: 5 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          {[0, 1, 2].map(index => <motion.i key={index} animate={reduceMotion ? { scaleY: .65 } : { scaleY: [.45, 1, .45] }} transition={{ duration: .65, delay: index * .13, repeat: reduceMotion ? 0 : Infinity }} />)}
        </motion.div>}
        {(state === 'listening' || state === 'speaking') && <motion.div className="tutor-wave tutor-wave-right" initial={{ opacity: 0, x: -5 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          {[0, 1, 2].map(index => <motion.i key={index} animate={reduceMotion ? { scaleY: .65 } : { scaleY: [.45, 1, .45] }} transition={{ duration: .65, delay: index * .13, repeat: reduceMotion ? 0 : Infinity }} />)}
        </motion.div>}
      </AnimatePresence>

      <motion.div className="tutor-character" animate={pose} transition={transition}>
        <motion.div className="tutor-back-hair" animate={state === 'listening' ? { rotate: -2 } : { rotate: 0 }} />
        <motion.div className="tutor-body" animate={state === 'speaking' && !reduceMotion ? { y: [0, -1, 0] } : { y: 0 }} transition={{ duration: .6, repeat: state === 'speaking' && !reduceMotion ? Infinity : 0 }}>
          <div className="tutor-blouse" />
          <div className="tutor-collar tutor-collar-left" /><div className="tutor-collar tutor-collar-right" />
          <div className="tutor-badge">✦</div>
        </motion.div>
        <motion.div className="tutor-arm tutor-arm-left" animate={state === 'speaking' && !reduceMotion ? { rotate: [0, -12, 3, 0] } : state === 'thinking' ? { rotate: -22, y: -5 } : { rotate: 0, y: 0 }} transition={state === 'speaking' ? { duration: 1.1, repeat: Infinity } : { type: 'spring', stiffness: 180}} />
        <motion.div className="tutor-arm tutor-arm-right" animate={state === 'speaking' && !reduceMotion ? { rotate: [0, 12, -3, 0] } : { rotate: 0 }} transition={state === 'speaking' ? { duration: 1.25, repeat: Infinity, delay: .15 } : { type: 'spring', stiffness: 180}} />
        <motion.div className="tutor-face">
          <div className="tutor-fringe" />
          <motion.i className="tutor-brow tutor-brow-left" animate={state === 'thinking' ? { y: -3, rotate: -12 } : state === 'error' ? { y: 2, rotate: 14 } : { y: 0, rotate: 0 }} />
          <motion.i className="tutor-brow tutor-brow-right" animate={state === 'thinking' ? { y: 2, rotate: 7 } : state === 'error' ? { y: 2, rotate: -14 } : { y: 0, rotate: 0 }} />
          <motion.i className="tutor-eye tutor-eye-left" animate={state === 'listening' ? { scaleY: 1.08 } : { scaleY: [1, .08, 1, 1, 1] }} transition={state === 'listening' ? { duration: .2 } : { duration: 5.4, repeat: reduceMotion ? 0 : Infinity, times: [0, .08, .13, .3, 1] }} />
          <motion.i className="tutor-eye tutor-eye-right" animate={state === 'listening' ? { scaleY: 1.08 } : { scaleY: [1, .08, 1, 1, 1] }} transition={state === 'listening' ? { duration: .2 } : { duration: 5.4, delay: .04, repeat: reduceMotion ? 0 : Infinity, times: [0, .08, .13, .3, 1] }} />
          <div className="tutor-cheek tutor-cheek-left" /><div className="tutor-cheek tutor-cheek-right" />
          <motion.div className="tutor-mouth" animate={state === 'speaking' && !reduceMotion ? { scaleY: [.4, 1, .25, .8, .4], scaleX: [1, .8, 1.1, .85, 1] } : state === 'error' ? { scaleY: .45, rotate: 180 } : state === 'thinking' ? { scaleY: .7, scaleX: .7 } : { scaleY: .65, scaleX: 1 }} transition={state === 'speaking' ? { duration: .72, repeat: Infinity, ease: 'easeInOut' } : { type: 'spring', stiffness: 210}} />
        </motion.div>
        <AnimatePresence>
          {state === 'thinking' && <motion.span className="tutor-thought" initial={{ opacity: 0, y: 6, scale: .6 }} animate={{ opacity: 1, y: -4, scale: 1 }} exit={{ opacity: 0, y: -12, scale: .7 }} transition={{ duration: reduceMotion ? 0 : .65 }}>?</motion.span>}
          {state === 'success' && !reduceMotion && [0, 1, 2, 3, 4].map((spark, index) => <motion.span key={spark} className={`tutor-confetti tutor-confetti-${spark}`} initial={{ opacity: 0, y: 10, scale: .3 }} animate={{ opacity: [0, 1, 0], y: -35 - (index % 2) * 12, x: (index - 2) * 17, scale: [0, 1, .5], rotate: 90 }} exit={{ opacity: 0 }} transition={{ duration: .75, delay: index * .06 }}>{index % 2 ? '✦' : '•'}</motion.span>)}
        </AnimatePresence>
      </motion.div>
    </div>
    <div className="tutor-stage-copy">
      <motion.div className="tutor-speech-bubble" key={state} initial={reduceMotion ? false : { opacity: 0, y: 5, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .2 }}>{messages[state] || messages.idle}</motion.div>
      {mic && <p className="tutor-live-text">{heard || 'Listening for your question…'}</p>}
      <div className="tutor-tools">
        <label className="tutor-language-label">Speech language
          <select className="btn tutor-language" aria-label="Speech language" value={language} onChange={event => onLanguage(event.target.value)} disabled={mic}><option value="en-IN">English / Hinglish</option><option value="hi-IN">Hindi</option><option value="en-US">English (US)</option></select>
        </label>
        <span className="tutor-device-note">{canSpeak ? 'Device voice' : 'Spoken answers unavailable'}</span>
        {!canListen && <span className="tutor-device-note">Microphone speech recognition unavailable</span>}
        <button className="btn tutor-close" aria-label="Close voice tutor" title="Close voice tutor" onClick={onClose}>Close</button>
      </div>
    </div>
  </aside>;
}
