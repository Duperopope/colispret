import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validProof,sealProof,readProof} from '../src/proof.js'

const password='mot-de-passe-de-test'
const media={photo:'data:image/jpeg;base64,/9j/2Q==',signature:'data:image/png;base64,iVBORw0KGgoAAA=='}
const payload={shipmentId:'parcel-demo',identityChecked:true,...media}

test('remise : aucune image dans la fiche, lecture locale liée au colis et au mot de passe',async()=>{
 const {proof,archive}=await sealProof(payload,password)
 assert.ok(validProof(proof,payload.shipmentId))
 assert.equal(validProof(proof,'autre'),false)
 assert.equal(validProof({...proof,identityChecked:false},payload.shipmentId),false)
 assert.equal(validProof({...proof,photo:payload.photo},payload.shipmentId),false)
 assert.equal(validProof({...proof,photoSha256:'invalide'},payload.shipmentId),false)
 for(const value of [...Object.values(media),password])assert.ok(!(JSON.stringify(proof)+archive).includes(value))
 assert.deepEqual(await readProof(archive,password,proof),media)
 await assert.rejects(readProof(archive,password+'!',proof),/incorrect/)
 await assert.rejects(readProof(archive+' ',password,proof),/correspond/)
 await assert.rejects(readProof(archive,password,{...proof,shipmentId:'autre'}),/invalide/)
})
test('remise : pas de preuve incomplète ou de mot de passe court',async()=>{
 for(const patch of [{identityChecked:false},{shipmentId:''},{photo:''},{signature:''},{photo:'data:image/svg+xml,test'}])
  await assert.rejects(sealProof({...payload,...patch},password),/Vérifiez/)
 await assert.rejects(sealProof(payload,'court'),/mot de passe/)
})
