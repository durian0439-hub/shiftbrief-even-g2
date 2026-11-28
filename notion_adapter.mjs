import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Reads paginated Notion child blocks and appends acknowledgment paragraphs.
// One explicit test page only. This is not a general-purpose Notion connector.
const SOURCE='SHIFTBRIEF_SOURCE_V1 ';
const ACK='SHIFTBRIEF_ACK_V1 ';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const validId=x=>typeof x==='string'&&/^[0-9a-f]{32}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const scalar=x=>typeof x==='string'&&x.length>0&&x.length<=80&&/^[\w:.-]+$/.test(x);
const rich=t=>[{type:'text',text:{content:t}}];

export function createNotionAdapter({token,pageId,writeEnabled=false,base='https://api.notion.com/v1',journalPath=path.resolve('data/notion-ledger.json')}){
 if(!token||!validId(pageId))throw Error('Notion mode requires a token and an explicit test page UUID');
 const u=new URL(base);
 if(base!=='https://api.notion.com/v1'&&!(process.env.NODE_ENV==='test'&&u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw Error('Invalid API origin');
 fs.mkdirSync(path.dirname(journalPath),{recursive:true});
 let busy=false;
 const getJournal=()=>fs.existsSync(journalPath)?JSON.parse(fs.readFileSync(journalPath,'utf8')):{};
 function setJournal(j){const tmp=journalPath+'.tmp';fs.writeFileSync(tmp,JSON.stringify(j,null,2)+'\n');fs.renameSync(tmp,journalPath)}
 async function request(route,method='GET',payload){
  const r=await fetch(base+route,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','Notion-Version':'2026-03-11'},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(10000),redirect:'error'});
  let data;try{data=await r.json()}catch{throw Error('Invalid Notion response')}
  if(!r.ok)throw Error(`Notion HTTP ${r.status}`);
  return data;
 }
 async function allChildren(){
  const out=[];let cursor,seen=new Set();
  for(let pages=0;pages<20;pages++){
   const q=new URLSearchParams({page_size:'100'});if(cursor)q.set('start_cursor',cursor);
   const result=await request(`/blocks/${pageId}/children?${q}`);
   if(!Array.isArray(result.results)||typeof result.has_more!=='boolean')throw Error('Invalid block list');
   out.push(...result.results);
   if(!result.has_more)return out;
   if(typeof result.next_cursor!=='string'||!result.next_cursor||seen.has(result.next_cursor))throw Error('Invalid pagination');
   seen.add(result.next_cursor);cursor=result.next_cursor;
  }
  throw Error('Too many blocks');
 }
 function parse(blocks){
  const texts=blocks.filter(b=>b.type==='paragraph'&&Array.isArray(b.paragraph?.rich_text)).map(b=>b.paragraph.rich_text.map(t=>t.plain_text??t.text?.content??'').join(''));
  const sources=texts.filter(t=>t.startsWith(SOURCE)),acks=texts.filter(t=>t.startsWith(ACK));
  if(sources.length!==1)throw Error('Expected exactly one source block');
  let source;try{source=JSON.parse(sources[0].slice(SOURCE.length))}catch{throw Error('Malformed source')}
  if(!Array.isArray(source.records)||source.records.length===0||source.records.length>20)throw Error('Invalid source records');
  const ids=new Set();
  for(const r of source.records){
   if(!r||!scalar(r.id)||!scalar(r.version)||!/^\d{2}:\d{2}$/.test(r.time)||!['rerun','hold'].includes(r.kind)||typeof r.active!=='boolean'||ids.has(r.id))throw Error('Invalid source record');
   if(r.replaces!==undefined&&!scalar(r.replaces))throw Error('Invalid replacement');
   if(r.missing!==undefined&&(!Number.isSafeInteger(r.missing)||r.missing<0||r.missing>999))throw Error('Invalid missing count');
   ids.add(r.id);
  }
  const parsedAcks=acks.map(t=>{let x;try{x=JSON.parse(t.slice(ACK.length))}catch{throw Error('Malformed acknowledgement')};if(!x||typeof x.key!=='string'||typeof x.revision!=='string'||x.type!=='handover_acknowledgement'||typeof x.evidence!=='string')throw Error('Invalid acknowledgement');return x});
  return {source,acks:parsedAcks};
 }
 function cardOf(source){
  const records=source.records, revision=hash(JSON.stringify(source)),active=records.filter(r=>r.active);
  const update=active.length===1&&active[0].kind==='hold'?active[0]:null;
  const prior=update&&records.find(r=>r.id===update.replaces&&r.kind==='rerun'&&!r.active);
  if(!update||!prior||!Number.isInteger(update.missing))return {revision,status:'hold',text:'HOLD JUDGMENT\nConflict or missing evidence\nRefresh / ask supervisor',evidence:records.map(r=>`${r.time} ${r.version}`).join(' / ')};
  const evidence=`${prior.time} ${prior.version} -> ${update.time} ${update.version}`;
  return {revision,status:'ready',text:`SHIFT BRIEF\n${update.time} Check ${update.missing} missing\nRerun ON HOLD\nSource ${update.time} / ${update.version}\nTap: acknowledge`,evidence,ackKey:hash(pageId+':'+revision+':'+update.id)};
 }
 async function read(){const p=parse(await allChildren());return {...p,card:cardOf(p.source)}}
 async function acknowledge(input){
  if(busy)return {status:409,body:{result:'busy'}};
  busy=true;
  try{
   const {card,acks}=await read();
   if(card.status!=='ready'||input.revision!==card.revision||input.key!==card.ackKey)return {status:409,body:{result:'stale_or_unresolved',card}};
   const matches=acks.filter(x=>x.key===card.ackKey);
   if(matches.length>1||matches.some(x=>x.revision!==card.revision||x.evidence!==card.evidence))return {status:409,body:{result:'pending_verification'}};
   if(matches.length===1)return {status:200,body:{result:'already_acknowledged',record:matches[0]}};
   const journal=getJournal(), prior=journal[card.ackKey];
   // Absence from a read is not proof that an earlier uncertain write failed.
   if(prior)return {status:409,body:{result:'pending_verification'}};
   if(!writeEnabled)return {status:403,body:{result:'writes_disabled'}};
   const record={key:card.ackKey,revision:card.revision,type:'handover_acknowledgement',evidence:card.evidence,acknowledgedAt:new Date().toISOString()};
   journal[card.ackKey]={state:'pending',record};setJournal(journal);
   let response;
   try{response=await request(`/blocks/${pageId}/children`,'PATCH',{children:[{object:'block',type:'paragraph',paragraph:{rich_text:rich(ACK+JSON.stringify(record))}}]})}
   catch{return {status:502,body:{result:'write_unconfirmed'}}}
   // Only a properly shaped response referring to the exact appended marker can confirm.
   const appended=response?.results;
   if(!Array.isArray(appended)||appended.length!==1||appended[0].type!=='paragraph'||!Array.isArray(appended[0].paragraph?.rich_text)||appended[0].paragraph.rich_text.map(t=>t.plain_text??t.text?.content??'').join('')!==ACK+JSON.stringify(record))return {status:502,body:{result:'write_unconfirmed'}};
   journal[card.ackKey].state='confirmed';setJournal(journal);
   return {status:201,body:{result:'acknowledged',record}};
  }catch{return {status:503,body:{result:'source_unavailable'}}}finally{busy=false}
 }
 return {read,acknowledge};
}
