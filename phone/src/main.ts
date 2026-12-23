// SPDX-License-Identifier: AGPL-3.0-or-later
import './styles.css';
import { Controller } from './controller';
import { PhoneApp } from './app';
import { initNativeBridge, isNativeApp } from './native-bridge';

if (!isNativeApp() && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}

const root = document.getElementById('app');
if (root) {
  const controller = new Controller(document, location);
  const app = new PhoneApp(root, controller);
  initNativeBridge({ controller });
  void app.mount();
}
