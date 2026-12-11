import {appendFileSync} from 'node:fs';
// Only a fixed categorical flag is exported to Actions. No upstream body,
// access token, account identifier, or error message is written here.
export function markAuthRejected(env=process.env){
 if(env.GITHUB_OUTPUT)try{appendFileSync(env.GITHUB_OUTPUT,'auth_rejected=true\n');}catch{/* Diagnostics must not interfere with collection. */}
}
export async function isCredentialRejection(response:Response):Promise<boolean>{
 if(response.status===401||response.status===403)return true;
 if(response.status!==400)return false;
 try{
  const raw=await response.text();if(raw.length>16384)return false;
  const body=JSON.parse(raw);
  return ['invalid_grant','invalid_token','expired_token'].includes(body?.error);
 }catch{return false;}
}
