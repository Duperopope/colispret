// Use only the document stylesheet, not app/preview/pinch zoom. No customer
// data enters the URL/storage. The printable DOM already uses text nodes.
import paperCSS from './print.css?inline';
import receiptCSS from './receipt.css?inline';

export function openParcelPrintWindow(root,{title,thermal=false,printLabel,closeLabel}){
 const target=window.open('','_blank');
 if(!target||target.closed)return false;
 try{
  target.opener=null;
  const doc=target.document;
  doc.documentElement.lang='fr';
  doc.title=title;
  const append=(parent,tag,text)=>{
   const node=doc.createElement(tag);if(text!=null)node.textContent=text;parent.append(node);return node;
  };
  append(doc.head,'meta').setAttribute('charset','utf-8');
  const viewport=append(doc.head,'meta');
  viewport.name='viewport';viewport.content='width=device-width, initial-scale=1';
  append(doc.head,'style',paperCSS+'\n'+receiptCSS+`
   html,body{margin:0;background:#e8e5e0}
   @page{size:${thermal?'100mm 150mm':'210mm 297mm'};margin:0}
   @media screen{.cp-print-tools{display:flex;gap:.6rem;padding:.75rem;justify-content:center;background:#fff}.cp-print-tools button{font:600 1rem system-ui;min-height:44px;padding:.6rem;cursor:pointer}.cp-print-root{overflow-x:auto}}
   @media print{html,body{margin:0!important;padding:0!important} .cp-print-tools{display:none!important}}
  `);
  const toolbar=append(doc.body,'div');toolbar.className='cp-print-tools';
  const button=append(toolbar,'button',printLabel);
  const close=append(toolbar,'button',closeLabel);
  button.type=close.type='button';button.disabled=true;
  const copy=doc.importNode(root,true);
  copy.classList.remove('cp-preview-pages');
  copy.classList.add('cp-print-isolated');
  copy.style.removeProperty('--cp-preview-zoom');
  // The preview has already decoded these same-origin logos. Inline only
  // public logo pixels and the already-local QR images in the new tab.
  const originals=[...root.querySelectorAll('img')];
  let logo;
  for(const [index,img] of [...copy.querySelectorAll('img')].entries()){
   const original=originals[index];
   if(original.classList.contains('cp-logo')){
    if(!logo){
     const canvas=document.createElement('canvas');
     canvas.width=original.naturalWidth;canvas.height=original.naturalHeight;
     canvas.getContext('2d').drawImage(original,0,0);
     logo=canvas.toDataURL('image/png');
    }
    img.src=logo;
   }else if(!original.src.startsWith('data:image/'))throw Error('Image de document inattendue.');
   else img.src=original.src;
  }
  doc.body.append(copy);
  close.addEventListener('click',()=>target.close());
  function print(){
   if(target.closed)return;
   target.focus();target.print();
  }
  button.addEventListener('click',print);
  Promise.all([...copy.querySelectorAll('img')].map(img=>img.decode()))
   .then(()=>doc.fonts?.ready)
   .then(()=>{if(!target.closed){button.disabled=false;print();}})
   // Do not open the driver with an incomplete label. Keep the close button.
   .catch(()=>{if(!target.closed){button.disabled=true;button.setAttribute('aria-disabled','true');}});
  return true;
 }catch(error){target.close();throw error;}
}
