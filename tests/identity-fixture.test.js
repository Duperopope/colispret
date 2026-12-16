import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoShipmentId,fictionalProofMedia} from '../src/identity-fixture.js'
import {readProof,sealProof,validProof} from '../src/proof.js'

test('la carte et la signature utilisent uniquement des valeurs fictives',async()=>{
 const labels=[]
 function canvas(){
  const blank=()=>{}
  return {getContext:()=>({fillText:(text)=>labels.push(text),fillRect:blank,beginPath:blank,arc:blank,fill:blank,moveTo:blank,quadraticCurveTo:blank,stroke:blank}),
   toDataURL:mime=>mime==='image/jpeg'?'data:image/jpeg;base64,/9j/2Q==':'data:image/png;base64,iVBORw0KGgoAAA=='}
 }
 const media=fictionalProofMedia(canvas)
 for(const label of ['CARTE FICTIVE','Personnage : Démo Exemple','Référence : TEST-0000','SPÉCIMEN · SANS VALEUR','Tracé de démonstration'])
  assert.ok(labels.includes(label))
 const password='test-fictif-2026'
 const {archive,proof}=await sealProof({shipmentId:demoShipmentId,identityChecked:true,...media},password)
 assert.equal(validProof(proof,'f37aa769-a2ec-4d90-a42f-47770fdf8bc7'),false)
 assert.ok(!archive.includes(media.photo)&&!archive.includes(media.signature))
 assert.deepEqual(await readProof(archive,password,proof),media)
})
