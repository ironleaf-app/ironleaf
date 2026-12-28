// Quick capture's page (src/main/capture.ts): the slip, or with #snip the picture of part of the screen.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../desk/css/tokens.css';
import '../desk/css/letters.css';
import '../desk/css/base.css';
import '../desk/css/kit.css';
import '../desk/css/slips.css';
import { enterOnce } from '../lib/enterKey';
import { CaptureBox } from './CaptureBox';
import { Snip } from './Snip';

document.documentElement.dataset.window = 'capture';
enterOnce();
createRoot(document.getElementById('root')!).render(<StrictMode>{location.hash === '#snip' ? <Snip /> : <CaptureBox />}</StrictMode>);
