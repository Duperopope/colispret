(() => {
  'use strict';
  if (window !== window.top || location.origin !== 'https://appassets.androidplatform.net') return;
  function ready(event) {
    if (event.data !== 'colispret-native-v1' || !event.ports || event.ports.length !== 1) return;
    // The port is delivered by Android postWebMessage to this main frame only.
    const port = event.ports[0];
    window.removeEventListener('message', ready);
    const send = payload => {
      if (!navigator.userActivation || !navigator.userActivation.isActive) throw new Error('Une action utilisateur est requise.');
      port.postMessage(JSON.stringify(payload));
    };
    Object.defineProperty(window, 'ColisPretNative', {configurable: true, value: Object.freeze({
      version: '1', maxSaveBytes: 10485760,
      print: title => send({action:'print',title:String(title || 'ColisPrêt')}),
      save: (filename,mime,base64) => {
        if (typeof base64 !== 'string' || base64.length > 13981016) throw new Error('Export limité à 10 Mio.');
        send({action:'save',filename:String(filename),mime:String(mime),base64});
      }
    })});
    window.dispatchEvent(new Event('colispret-native-ready'));
  }
  window.addEventListener('message', ready);
})();
