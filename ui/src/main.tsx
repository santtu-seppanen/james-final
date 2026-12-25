import {render} from 'preact';
import './index.css';
import App from './App.tsx';
import {Stage} from './Stage.tsx';

render(
  <Stage>
    <App />
  </Stage>,
  document.getElementById('root')!,
);
