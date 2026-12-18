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
