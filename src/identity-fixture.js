// Fixed synthetic content only: no caller-provided identity, file, camera, or touch trace.
export const demoShipmentId='DEMO-CARTE-FICTIVE'
export function fictionalProofMedia(makeCanvas=()=>document.createElement('canvas')){
 const card=makeCanvas()
 card.width=760;card.height=460
 const c=card.getContext('2d')
 c.fillStyle='#eef4f3';c.fillRect(0,0,760,460)
 c.fillStyle='#193c42';c.fillRect(0,0,760,96)
 c.fillStyle='#fff';c.font='bold 34px sans-serif';c.fillText('CARTE FICTIVE',40,62)
 c.fillStyle='#193c42';c.font='28px sans-serif';c.fillText('Personnage : Démo Exemple',205,155)
 c.fillText('Référence : TEST-0000',205,209)
 c.fillStyle='#487178';c.fillRect(45,133,126,150)
 c.fillStyle='#eef4f3';c.beginPath();c.arc(108,186,25,0,2*Math.PI);c.fill()
 c.fillRect(75,220,66,34)
 c.fillStyle='#193c42';c.fillRect(0,349,760,111)
 c.fillStyle='#fff';c.font='bold 30px sans-serif';c.fillText('SPÉCIMEN · SANS VALEUR',40,414)
 const mark=makeCanvas()
 mark.width=720;mark.height=220
 const s=mark.getContext('2d')
 s.fillStyle='#fff';s.fillRect(0,0,720,220)
 s.fillStyle='#193c42';s.font='italic 52px cursive';s.fillText('Tracé de démonstration',32,117)
 s.beginPath();s.moveTo(38,147);s.quadraticCurveTo(194,126,417,140);s.strokeStyle='#487178';s.lineWidth=3;s.stroke()
 return {photo:card.toDataURL('image/jpeg',.92),signature:mark.toDataURL('image/png')}
}
