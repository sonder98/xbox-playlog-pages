import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {spawnSync} from 'node:child_process';
import {createLoginRequest,parseCallback,exchangeSessionToken,readNintendoHistory} from './nintendo-sync-api.mjs';
const repo='sonder98/xbox-playlog-pages';
async function main(){
  const auth=spawnSync('gh',['auth','status'],{stdio:'ignore'});
  if(auth.status!==0)throw Error('请先在自己的终端登录 GitHub CLI（gh auth login）。');
  const login=createLoginRequest();
  console.log('Nintendo 授权：打开以下官方登录链接，登录后复制 Select this person 按钮的链接地址。');
  console.log(login.url);
  console.log('将回调链接粘贴到下面的终端输入中（输入不会显示），然后回车。');
  const muted=new Writable({write(_chunk,_encoding,cb){cb();}});
  const rl=createInterface({input:process.stdin,output:muted,terminal:!!process.stdin.isTTY});
  let callback;
  try{callback=await rl.question('');}finally{rl.close();}
  const code=parseCallback(callback,login.state);
  callback='';
  const sessionToken=await exchangeSessionToken(code,login.verifier);
  // Verify independently twice before saving. Long-term renewal still needs
  // subsequent scheduled runs using the saved session token.
  await readNintendoHistory(sessionToken);
  const second=await readNintendoHistory(sessionToken);
  if(!second.history.playHistories.length)throw Error('Nintendo inventory empty; authorization not saved.');
  const saved=spawnSync('gh',['secret','set','NINTENDO_SESSION_TOKEN','--repo',repo],{input:sessionToken,encoding:'utf8',stdio:['pipe','pipe','pipe']});
  if(saved.status!==0)throw Error('GitHub Secrets 写入失败。请确认当前 GitHub CLI 账号有仓库 Secrets 写权限，再重新授权。');
  console.log('Nintendo 授权已写入 GitHub Actions Secret，两次读取成功。');
  const dispatched=spawnSync('gh',['workflow','run','nintendo-sync.yml','--repo',repo,'--ref','main'],{stdio:'ignore'});
  console.log(dispatched.status===0?'首次同步已触发。':'请在 GitHub Actions 的 Sync Nintendo records 中点击 Run workflow。');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Nintendo authorization failed.');process.exitCode=1;});
