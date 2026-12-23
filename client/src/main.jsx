import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import Chat from './Chat';
import Voice from './Voice';
import './index.css';
createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <main className="grid gap-5 p-4 md:p-6 max-w-[1500px] mx-auto md:grid-cols-[11fr_9fr]"><Chat /><Voice /></main>
  </MotionConfig>
);
