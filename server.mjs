import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createNotionAdapter} from './notion_adapter.mjs';
const notionMode=process.env.SHIFTBRIEF_MODE==='notion';
const notion=notionMode?createNotionAdapter({token:process.env.SHIFTBRIEF_NOTION_TOKEN,pageId:process.env.SHIFTBRIEF_NOTION_TEST_PAGE,writeEnabled:process.env.SHIFTBRIEF_ENABLE_WRITES==='1',base:process.env.NODE_ENV==='test'&&process.env.SHIFTBRIEF_TEST_API_BASE?process.env.SHIFTBRIEF_TEST_API_BASE:undefined}):null;
const snapshots={
 replacement:{revision:'v2',records:[{id:'order-0800',version:'v1',time:'08:00',kind:'rerun',active:false},{id:'update-0900',version:'v2',time:'09:00',kind:'hold',missing:2,replaces:'order-0800',active:true}]},
 conflict:{revision:'v3-conflict',records:[{id:'order-0800',version:'v1',time:'08:00',kind:'rerun',active:true},{id:'update-0900',version:'v2',time:'09:00',kind:'hold',missing:2,active:true}]},
 missing:{revision:'v4-missing',records:[{id:'update-0900',version:'v2',time:'09:00',kind:'hold',active:true}]},
 old:{revision:'v1',records:[{id:'order-0800',version:'v1',time:'08:00',kind:'rerun',active:true}]}
};
let scenario='replacement';
const storePath=path.resolve('data/acknowledgements.json');
fs.mkdirSync(path.dirname(storePath),{recursive:true});
if(!fs.existsSync(storePath))fs.writeFileSync(storePath,'[]\n');
const readStore=()=>JSON.parse(fs.readFileSync(storePath,'utf8'));
function writeStore(records){const temp=storePath+'.tmp';fs.writeFileSync(temp,JSON.stringify(records,null,2)+'\n');fs.renameSync(temp,storePath)}
function card(){
 const s=snapshots[scenario],active=s.records.filter(r=>r.active);
 // Timestamp alone does not confer authority.
 const update=active.length===1&&active[0].kind==='hold'?active[0]:null;
 const prior=update&&s.records.find(r=>r.id===update.replaces&&r.kind==='rerun'&&!r.active);
 if(!update||!prior||!Number.isInteger(update.missing))return {revision:s.revision,status:'hold',text:'HOLD JUDGMENT\nConflict or missing evidence\nRefresh / ask supervisor',evidence:s.records.map(r=>`${r.time} ${r.version}`).join(' / ')};
 return {revision:s.revision,status:'ready',text:`SHIFT BRIEF\n09:00 Check ${update.missing} missing\nRerun ON HOLD\nSource ${update.time} / ${update.version}\nTap: acknowledge`,evidence:`${prior.time} ${prior.version} -> ${update.time} ${update.version}`,ackKey:`shift-demo:${update.id}:${update.version}`};
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
async function body(req){let s='';for await(const x of req){s+=x;if(s.length>10000)throw Error('request too large')}return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 if(!['127.0.0.1:4274','127.0.0.1:5273'].includes(req.headers.host))return json(res,403,{error:'Local host required'});
 if(req.method==='POST'&&(req.headers.origin!=='http://127.0.0.1:5273'||!req.headers['content-type']?.startsWith('application/json')))return json(res,403,{error:'Local origin and JSON required'});
 if(req.method==='GET'&&url.pathname==='/api/mode')return json(res,200,{mode:notionMode?'notion-test-page':'synthetic'});
 if(req.method==='GET'&&url.pathname==='/api/card'){if(!notion)return json(res,200,card());try{return json(res,200,(await notion.read()).card)}catch{return json(res,503,{result:'source_unavailable'})}}
 if(req.method==='GET'&&url.pathname==='/api/acks'){if(!notion)return json(res,200,readStore());try{return json(res,200,(await notion.read()).acks)}catch{return json(res,503,{result:'source_unavailable'})}}
 if(notion&&req.method==='POST'&&url.pathname==='/api/ack'){const result=await notion.acknowledge(await body(req));return json(res,result.status,result.body)}
 if(notion&&req.method==='POST')return json(res,403,{error:'Synthetic controls disabled in Notion mode'});
 if(req.method==='POST'&&url.pathname==='/api/scenario'){const b=await body(req);if(!Object.hasOwn(snapshots,b.name))return json(res,400,{error:'Unknown scenario'});scenario=b.name;return json(res,200,card())}
 if(req.method==='POST'&&url.pathname==='/api/reset'){writeStore([]);scenario='replacement';return json(res,200,{ok:true})}
 if(req.method==='POST'&&url.pathname==='/api/ack'){
  const b=await body(req),records=readStore(),existing=records.find(r=>r.key===b.key),current=card();
  if(current.status!=='ready'||b.revision!==current.revision||b.key!==current.ackKey)return json(res,409,{result:'stale_or_unresolved',card:current});
  // For a still-current card, return its durable result after a lost response.
  if(existing)return json(res,200,{result:'already_acknowledged',record:existing});
  const record={key:current.ackKey,revision:current.revision,type:'handover_acknowledgement',evidence:current.evidence,acknowledgedAt:new Date().toISOString()};
  records.push(record);writeStore(records);
  if(b.simulateLostResponse===true){res.destroy();return}
  return json(res,201,{result:'acknowledged',record});
 }
 return json(res,404,{error:'Not found'});
}catch(e){return json(res,500,{error:String(e)})}});
server.listen(4274,'127.0.0.1',()=>console.log('ShiftBrief local backend on 127.0.0.1:4274'));
export {server};
