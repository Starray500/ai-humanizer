import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/global.css';

const root = document.getElementById('root');
if (!root) throw new Error('The #root element is missing from index.html.');

// StrictMode runs extra checks in development (for example, it runs every
// effect twice to find effects that forget to clean up). It does nothing in
// the production build.
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
