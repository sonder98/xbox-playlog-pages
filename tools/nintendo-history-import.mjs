import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {createHash,generateKeyPairSync,privateDecrypt,createDecipheriv,constants} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {encryptVault,decryptVault} from '../src/crypto.ts';
import {importNintendoHistory} from './nintendo-history-import-model.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const exists=async p=>{try{return await readFile(p,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}};
async function atomic(file,value){await writeFile(file+'.tmp',JSON.stringify(value),{mode:0o600});await rename(file+'.tmp',file);}
async function main(){
 const [mode,root,payloadPath]=process.argv.slice(2),password=process.env.APP_PASSWORD||'',nextPassword=process.env.NEW_APP_PASSWORD||password;
 if(!root||password.length<8||nextPassword.length<8)throw Error('Historical import configuration missing.');
 const vaultPath=path.join(root,'nintendo-vault.json'),keyPath=path.join(root,'nintendo-import-key.json');
 const decrypt=async envelope=>{try{return await decryptVault(envelope,password);}catch{if(password===nextPassword)throw Error('Historical checkpoint password invalid.');return decryptVault(envelope,nextPassword);}};
 const previous=await decrypt(JSON.parse(await readFile(vaultPath,'utf8')));
 if(mode==='prepare'){
  if(await exists(keyPath)){console.log('Existing encrypted import key retained.');return;}
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  const keyId=hash(publicKey);
  const encryptedPrivateKey=await encryptVault({privateKey},nextPassword,2);
  await atomic(keyPath,{schemaVersion:1,keyId,publicKey,encryptedPrivateKey});
  console.log('Encrypted import key prepared: '+keyId);
  return;
 }
 if(mode!=='import'||!payloadPath)throw Error('Historical import mode invalid.');
 const raw=await readFile(payloadPath);
 if(raw.length>2_000_000)throw Error('Historical import packet too large.');
 const batchId=hash(raw);
 if(previous.historyImports?.includes(batchId)){console.log('Historical import already recorded.');return;}
 const packet=JSON.parse(raw.toString('utf8')),key=JSON.parse(await readFile(keyPath,'utf8'));
 if(packet.schemaVersion!==1||packet.keyId!==key.keyId||hash(key.publicKey)!==key.keyId)throw Error('Historical import key mismatch.');
 const {privateKey}=await decrypt(key.encryptedPrivateKey);
 const secret=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(packet.wrappedKey,'base64'));
 const iv=Buffer.from(packet.iv,'base64'),encrypted=Buffer.from(packet.ciphertext,'base64');
 if(secret.length!==32||iv.length!==12||encrypted.length<17)throw Error('Historical import cipher invalid.');
 const decipher=createDecipheriv('aes-256-gcm',secret,iv);
 decipher.setAAD(Buffer.from(key.keyId,'utf8'));decipher.setAuthTag(encrypted.subarray(-16));
 const compressed=Buffer.concat([decipher.update(encrypted.subarray(0,-16)),decipher.final()]);
 const input=JSON.parse(gunzipSync(compressed,{maxOutputLength:2_000_000}).toString('utf8'));
 const result=importNintendoHistory(previous,input,{batchId});
 const encryptedVault=await encryptVault(result.state,nextPassword,2);
 const check=await decryptVault(encryptedVault,nextPassword);
 if(!check.historyImports?.includes(batchId)||check.dailyLedger.length!==result.state.dailyLedger.length)throw Error('Historical import encryption check failed.');
 await atomic(vaultPath,encryptedVault);
 await unlink(keyPath);
 console.log('Nintendo historical import successful: '+JSON.stringify({days:result.days,added:result.added,skipped:result.skipped,approximate:result.approximate,sourceMinutes:result.sourceMinutes,ledgerEntries:result.state.dailyLedger.length,coveredDates:result.state.dailyCoverageDates.length}));
}
main().catch(()=>{console.error('Nintendo historical import failed. Encrypted checkpoint not published.');process.exitCode=1;});
