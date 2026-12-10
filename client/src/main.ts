import './style.css';
import { app } from './app';

app.start();

if (import.meta.env.DEV) {
  (window as unknown as { __app: typeof app }).__app = app;
}
