import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const project=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const page='11111111-1111-4111-8111-111111111111',token='synthetic-test-token';
const source={records:[{id:'order-0800',version:'v1',time:'08:00',kind:'rerun',active:false},{id:'update-0900',version:'v2',time:'09:00',kind:'hold',missing:2,replaces:'order-0800',active:true}]};
const block=text=>({type:'paragraph',paragraph:{rich_text:[{plain_text:text}]}});
let blocks,behavior,patches,gets;
function resetFake(){blocks=[block('SHIFTBRIEF_SOURCE_V1 '+JSON.stringify(source)),block('unrelated safe text')];behavior='success';patches=0;gets=0}
resetFake();
const fake=http.createServer(async(req,res)=>{
 assert.equal(req.headers.authorization,'Bearer '+token);assert.equal(req.headers['notion-version'],'2026-03-11');assert.ok(req.url.startsWith('/v1/blocks/'+page+'/children'));
 if(req.method==='GET'){
  gets++;const u=new URL(req.url,'http://localhost'),cursor=u.searchParams.get('start_cursor'),i=cursor?Number(cursor):0;
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({results:blocks.slice(i,i+1),has_more:i+1<blocks.length,next_cursor:i+1<blocks.length?String(i+1):null}));
 }
 assert.equal(req.method,'PATCH');patches++;
 let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw);assert.equal(b.children.length,1);
 const content=b.children[0].paragraph.rich_text[0].text.content;assert.ok(content.startsWith('SHIFTBRIEF_ACK_V1 '));
 if(behavior==='reject'){res.writeHead(403,{'Content-Type':'application/json'});return res.end('{}')}
 if(behavior==='lost-no-commit')return res.destroy();
 blocks.push(block(content));
 if(behavior==='lost-after-commit')return res.destroy();
 res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(behavior==='malformed'?{}:{results:[blocks.at(-1)]}));
});
await new Promise(r=>fake.listen(0,'127.0.0.1',r));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftbrief-fake-'));
let proc;
async function start(writes=true){
 const env={SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:'test',SHIFTBRIEF_MODE:'notion',SHIFTBRIEF_NOTION_TOKEN:token,SHIFTBRIEF_NOTION_TEST_PAGE:page,SHIFTBRIEF_ENABLE_WRITES:writes?'1':'0',SHIFTBRIEF_TEST_API_BASE:`http://127.0.0.1:${fake.address().port}/v1`};
 proc=spawn(process.execPath,[path.join(project,'server.mjs')],{cwd:tmp,env,stdio:'ignore',windowsHide:true});
 for(let i=0;i<100;i++){try{const r=await fetch('http://127.0.0.1:4274/api/mode');if(r.ok)return}catch{}await new Promise(r=>setTimeout(r,50))}
 throw Error('backend did not start');
}
async function stop(){if(!proc)return;const p=proc;proc=null;if(p.exitCode===null){p.kill();await new Promise(r=>p.once('exit',r))}}
async function clearJournal(){await stop();fs.rmSync(path.join(tmp,'data'),{recursive:true,force:true});resetFake()}
const call=async(route,body,origin='http://127.0.0.1:5273')=>{const r=await fetch('http://127.0.0.1:4274'+route,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
const getCard=async()=>{const c=await call('/api/card');assert.equal(c.status,200);assert.equal(c.data.status,'ready');return {revision:c.data.revision,key:c.data.ackKey}};
try{
 await start(false);let payload=await getCard();assert.ok(gets>=2,'paginates');assert.equal((await call('/api/ack',payload)).data.result,'writes_disabled');assert.equal(patches,0);
 assert.equal((await call('/api/ack',payload,'https://attacker.invalid')).status,403);assert.equal((await call('/api/reset',{})).status,403);assert.equal(patches,0);
 await clearJournal();await start();payload=await getCard();let a=await call('/api/ack',payload);assert.equal(a.status,201);assert.equal(a.data.record.type,'handover_acknowledgement');assert.equal((await call('/api/ack',payload)).data.result,'already_acknowledged');assert.equal(patches,1);
 await clearJournal();await start();payload=await getCard();const changed=structuredClone(source);changed.records[0].active=true;blocks[0]=block('SHIFTBRIEF_SOURCE_V1 '+JSON.stringify(changed));assert.equal((await call('/api/ack',payload)).data.result,'stale_or_unresolved');assert.equal(patches,0);
 await clearJournal();await start();payload=await getCard();blocks[0]=block('SHIFTBRIEF_SOURCE_V1 {broken');assert.equal((await call('/api/ack',payload)).data.result,'source_unavailable');assert.equal(patches,0);
 await clearJournal();await start();payload=await getCard();blocks.push(block('SHIFTBRIEF_SOURCE_V1 '+JSON.stringify(source)));assert.equal((await call('/api/ack',payload)).data.result,'source_unavailable');assert.equal(patches,0);
 await clearJournal();await start();payload=await getCard();behavior='reject';assert.equal((await call('/api/ack',payload)).data.result,'write_unconfirmed');assert.equal((await call('/api/ack',payload)).data.result,'pending_verification');assert.equal(patches,1);
 await clearJournal();await start();payload=await getCard();behavior='lost-after-commit';assert.equal((await call('/api/ack',payload)).data.result,'write_unconfirmed');await stop();await start();assert.equal((await call('/api/ack',payload)).data.result,'already_acknowledged');assert.equal(patches,1);
 await clearJournal();await start();payload=await getCard();behavior='lost-no-commit';assert.equal((await call('/api/ack',payload)).data.result,'write_unconfirmed');await stop();await start();assert.equal((await call('/api/ack',payload)).data.result,'pending_verification');assert.equal(patches,1);
 await clearJournal();await start();payload=await getCard();behavior='malformed';assert.equal((await call('/api/ack',payload)).data.result,'write_unconfirmed');assert.equal((await call('/api/ack',payload)).data.result,'already_acknowledged');assert.equal(patches,1);
 await clearJournal();await start();payload=await getCard();const both=await Promise.all([call('/api/ack',payload),call('/api/ack',payload)]);assert.equal(patches,1);assert.ok(both.some(x=>x.data.result==='acknowledged'));
 console.log('PASS: fake Notion pagination, write gate, origin gate, stale source, append, duplicates, 403, lost response, restart reconciliation, malformed response and concurrent requests');
}finally{await stop();fake.close();fs.rmSync(tmp,{recursive:true,force:true})}
