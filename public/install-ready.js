/* Capture the one-use browser install invitation before the application bundle. */
(() => {
 let pending = null;
 const changed = () => window.dispatchEvent(new Event('colispret-install-ready'));
 window.colispretInstallPrompt = {
  current: () => pending,
  clear: value => {
   if (pending === value) { pending = null; changed(); }
  },
 };
 window.addEventListener('beforeinstallprompt', event => {
  if (typeof event.prompt !== 'function') return;
  event.preventDefault();
  pending = event;
  changed();
 });
 window.addEventListener('appinstalled', () => {
  if (pending) { pending = null; changed(); }
 });
})();
