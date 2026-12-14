import './style.css';
import { App } from './app';

const start = (): void => {
  const app = new App();
  (window as unknown as { littleRage?: App }).littleRage = app;
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
