import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig } from 'motion/react';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* reducedMotion="user": quem desativa animações no sistema não vê movimento */}
    <MotionConfig reducedMotion="user">
      <LazyMotion features={() => import('./motionFeatures').then((f) => f.default)} strict>
        <App />
      </LazyMotion>
    </MotionConfig>
  </StrictMode>,
);
