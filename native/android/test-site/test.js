const status=document.getElementById('status');
window.addEventListener('colispret-native-ready',()=>status.textContent='Pont natif prêt.');
window.addEventListener('colispret-native-result',e=>status.textContent=e.detail.action+' : '+e.detail.status);
document.getElementById('print').onclick=()=>window.ColisPretNative?.print('Étiquette TEST-0001');
document.getElementById('save').onclick=()=>window.ColisPretNative?.save('colispret-test.json','application/json',btoa('{"test":true}'));
document.getElementById('file').onchange=e=>status.textContent=e.target.files.length+' fichier sélectionné';
document.getElementById('db').onclick=()=>{const r=indexedDB.open('colispret-native-test',1);r.onupgradeneeded=()=>r.result.createObjectStore('tests');r.onsuccess=()=>{const db=r.result,tx=db.transaction('tests','readwrite'),s=tx.objectStore('tests'),get=s.get('visits');get.onsuccess=()=>{const count=(get.result||0)+1;s.put(count,'visits');status.textContent='Persistance : '+count+' clic(s), conservés après fermeture.'};tx.oncomplete=()=>db.close()}};
