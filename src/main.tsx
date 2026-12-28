import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { guardAddress } from './shared/url/secrets';
import './app/app.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found.');
}

guardAddress();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
