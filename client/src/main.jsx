import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { useEffect, useState } from 'react';
import Chat from './Chat';
import Voice from './Voice';
import './index.css';

function App() {
  const [assistantOpen, setAssistantOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateHeight = () => document.documentElement.style.setProperty('--mobile-viewport-height', `${viewport.height}px`);
    updateHeight(); viewport.addEventListener('resize', updateHeight);
    return () => { viewport.removeEventListener('resize', updateHeight); document.documentElement.style.removeProperty('--mobile-viewport-height'); };
  }, []);
  useEffect(() => {
    if (!assistantOpen) return;
    const closeOnEscape = event => { if (event.key === 'Escape') setAssistantOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [assistantOpen]);
  return <MotionConfig reducedMotion="user">
    <main className={`app-layout grid gap-5 p-4 md:p-6 max-w-[1500px] mx-auto md:grid-cols-[11fr_9fr]${assistantOpen ? ' assistant-overlay-open' : ''}`}>
      <Chat onOpenAssistant={() => setAssistantOpen(true)} />
      <div className={`assistant-panel${assistantOpen ? ' assistant-mobile-overlay' : ''}`}>
        <header className="assistant-mobile-header">
          <span className="assistant-mobile-identity"><span className="assistant-mobile-avatar">N</span> AI Assistant</span>
          <button className="btn" onClick={() => setAssistantOpen(false)} aria-label="Back to NEON chat">Back</button>
        </header>
        <Voice />
      </div>
    </main>
  </MotionConfig>;
}

createRoot(document.getElementById('root')).render(<App />);
