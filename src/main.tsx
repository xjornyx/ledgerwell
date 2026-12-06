import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';

// Offline support. When a new version is published, it is downloaded in the background and the
// page reloads onto it, so nobody is left running an old copy. Also checks hourly while open.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
  },
});

// Ask the browser to keep this app's data even when the device is low on space
// (Safari otherwise may clear site data from a home-screen app that isn't opened for weeks).
void navigator.storage?.persist?.().catch(() => undefined);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
