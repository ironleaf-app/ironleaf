import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './desk/css/index.css';
import { catchSecretLinks } from './components/SecretLink';
import { UpdateBanner } from './components/UpdateBanner';
import { Desk } from './desk/Desk';
import { Guard } from './desk/Guard';
import { enterOnce } from './lib/enterKey';
import { giveRoomToFreePictures } from './lib/freePictures';
import { POPOUT } from './lib/popout';

enterOnce();
// A locked link to a secret in a note opens its card, wherever it is clicked.
catchSecretLinks();
giveRoomToFreePictures(document);

// Even the window itself failing shows plain words, never a blank.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard kind="app" name="window">
      <Desk />
      {!POPOUT && <Guard kind="over" name="update"><UpdateBanner /></Guard>}
    </Guard>
  </StrictMode>,
);
