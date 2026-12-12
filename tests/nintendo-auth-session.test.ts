import {readAppCss} from './read-app-css.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readNintendoAuthSession,writeNintendoAuthSession,NINTENDO_AUTH_SESSION_KEY,deriveNintendoOwnerProof,nintendoOwnerProofDigest} from '../src/nintendo-auth-session.ts';
function fakeStorage(){const entries=new Map<string,string>();return {entries,getItem:(key:string)=>entries.get(key)??null,setItem:(key:string,value:string)=>{entries.set(key,value);},removeItem:(key:string)=>{entries.delete(key);}};}
test('Nintendo login survives a new page session and expires without saving a callback',()=>{
 const local=fakeStorage(),initial=fakeStorage(),afterReload=fakeStorage();
 const session={sessionId:'fixture',authorizationUrl:'https://accounts.nintendo.com/connect/1.0.0/authorize?state=fixture',expiresAt:15000};
 writeNintendoAuthSession(session,[local,initial]);
 assert.deepEqual(readNintendoAuthSession([local,afterReload],10000),session);
 assert.equal(readNintendoAuthSession([local,afterReload],15000),null);
 assert.equal(local.getItem(NINTENDO_AUTH_SESSION_KEY),null);
});
test('Nintendo owner verification is deterministic and distinct from the proof',async()=>{
 const proof=await deriveNintendoOwnerProof('fixture-password'),digest=await nintendoOwnerProofDigest(proof);
 assert.match(proof,/^[0-9a-f]{64}$/);assert.match(digest,/^[0-9a-f]{64}$/);assert.notEqual(proof,digest);
 assert.equal(await deriveNintendoOwnerProof('fixture-password'),proof);
});
test('Nintendo mobile manual paste masks its link and keeps the iOS-safe font size',()=>{
 const source=readFileSync('src/components/nintendo-manage.tsx','utf8'),css=readAppCss();
 assert.doesNotMatch(source,/已复制授权链接？继续授权/);
 assert.doesNotMatch(source,/recovering/);
 assert.doesNotMatch(source,/打开 Nintendo 官方登录页面|从剪贴板粘贴并完成授权|无法读取剪贴板|iPhone 建议使用 Edge|pasteAndComplete|clipboard\.readText/);
 assert.match(source,/复制链接，在 Edge 打开/);
 assert.match(source,/手动粘贴/);
 assert.match(source,/aria-expanded=\{manualPaste\}/);
 assert.match(source,/aria-label="取消授权"/);
 assert.match(source,/AbortController/);
 assert.match(source,/设备授权校验超时/);
 assert.match(source,/text\/plain;charset=UTF-8/);
 assert.match(source,/ownerProof:proof/);
 assert.doesNotMatch(source,/headers\.set\('Authorization'/);
 const vault=readFileSync('src/vault.ts','utf8');assert.match(vault,/prepareNintendoOwnerProof/);assert.match(vault,/nintendoOwnerProofPromise=null/);
 assert.match(source,/<input type="password" aria-label="Nintendo 授权链接"/);
 assert.match(css,/\.nintendo-auth-manual input\{[^}]*font-size:16px/);
 assert.doesNotMatch(source,/playlog-nintendo-auth-session'\)/);
 assert.match(readFileSync('src/pull-to-refresh.tsx','utf8'),/hasPendingNintendoAuthorization\(\)/);
});
