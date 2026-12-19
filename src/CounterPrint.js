import {preparePrint} from './printing.js';

/** One A4 print job, with normal-size labels and full, separate deposit pages.
 *  The print job never creates, updates or marks any shipment as printed/paid.
 *  Thermal stock deliberately cannot be mixed into this A4 job. */
export async function prepareCounterPrint(options){
 const [deposit,labels]=await Promise.all([
  preparePrint({...options,format:'receipt',offset:0}),
  preparePrint({...options,format:'a4',offset:0})
 ]);
 deposit.append(...labels.children);
 return deposit;
}

/** A parcel or an entire grouped deposit in a single A4 print job.
 * Thermal paper is deliberately excluded. All pages are detached until they
 * are ready, so failures cannot yield partly assembled paperwork. */
export async function prepareParcelDocuments(options){
 const [pack,slips,manifest]=await Promise.all([
  prepareCounterPrint(options),
  preparePrint({...options,format:'slip',offset:0}),
  options.depositReceipt?preparePrint({...options,format:'manifest',offset:0}):null
 ]);
 for(const paper of pack.querySelectorAll('.cp-a4')){
  paper.classList.add('cp-a4-dossier');
  paper.dataset.stickers=String(paper.childElementCount);
 }
 pack.append(...slips.children,...(manifest?manifest.children:[]));
 pack.dataset.format='dossier';
 return pack;
}
