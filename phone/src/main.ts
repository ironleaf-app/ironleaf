// SPDX-License-Identifier: AGPL-3.0-or-later
import './styles.css';
import { Controller } from './controller';
import { PhoneApp } from './app';

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}

const root = document.getElementById('app');
if (root) {
  const controller = new Controller(document, location);
  const app = new PhoneApp(root, controller);
  void app.mount();
}
