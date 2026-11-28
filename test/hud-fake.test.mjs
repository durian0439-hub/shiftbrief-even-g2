// End-to-end fake-Notion failure test. Requires 4274, 5273 and 9899 to be free.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const page='11111111-1111-4111-8111-111111111111';
const source={records:[{id:'order-0800',version:'v1',time:'08:00',kind:'rerun',active:false},{id:'update-0900',version:'v2',time:'09:00',kind:'hold',missing:2,replaces:'order-0800',active:true}]};
let writes=0;
const fake=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.method==='GET')return res.end(JSON.stringify({results:[{type:'paragraph',paragraph:{rich_text:[{plain_text:'SHIFTBRIEF_SOURCE_V1 '+JSON.stringify(source)}]}}],has_more:false}));writes++;res.writeHead(403);res.end('{}')});
await new Promise(r=>fake.listen(0,'127.0.0.1',r));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftbrief-hud-'));
const env={SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'test',SHIFTBRIEF_MODE:'notion',SHIFTBRIEF_NOTION_TOKEN:'fake',SHIFTBRIEF_NOTION_TEST_PAGE:page,SHIFTBRIEF_ENABLE_WRITES:'1',SHIFTBRIEF_TEST_API_BASE:`http://127.0.0.1:${fake.address().port}/v1`};
let log='',children=[];
function run(file,args,cwd,envs){const p=spawn(file,args,{cwd,env:envs,windowsHide:true});children.push(p);p.stdout?.on('data',b=>log+=b);p.stderr?.on('data',b=>log+=b);return p}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(url,match,timeout=25000){const end=Date.now()+timeout;while(Date.now()<end){try{const r=await fetch(url);const t=await r.text();if(r.ok&&(!match||t.includes(match)))return}catch{}await sleep(250)}throw Error('Timed out waiting for '+url)}
try{
 run(process.execPath,[path.join(root,'server.mjs')],tmp,env);await ready('http://127.0.0.1:4274/api/mode');
 run(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5273','--strictPort'],root,env);await ready('http://127.0.0.1:5273/');
 run(path.join(root,'node_modules/@evenrealities/sim-win32-x64/bin/evenhub-simulator.exe'),['http://127.0.0.1:5273/?even=1','--automation-port','9899'],root,env);
 await ready('http://127.0.0.1:9899/api/console','[ShiftBrief] ready');
 const click=()=>fetch('http://127.0.0.1:9899/api/input',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'click'})});
 await click();await ready('http://127.0.0.1:9899/api/console','[ShiftBrief] pending verification');assert.equal(writes,1);
 const screenshot=await fetch('http://127.0.0.1:9899/api/screenshot/glasses');assert.equal(screenshot.status,200);fs.writeFileSync(path.join(root,'evidence/hud-fake-write-failure.png'),Buffer.from(await screenshot.arrayBuffer()));
 await click();await sleep(800);assert.equal(writes,1);
 console.log('PASS: official simulator tap -> fake Notion 403 -> WRITE NOT CONFIRMED / Pending verification; retry reads without another PATCH');
}finally{
 for(const p of children.reverse())if(p.exitCode===null)p.kill();
 fake.close();await sleep(300);fs.rmSync(tmp,{recursive:true,force:true});
}
