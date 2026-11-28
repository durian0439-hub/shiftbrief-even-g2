import assert from 'node:assert/strict';
const base='http://127.0.0.1:5273';
const request=async(path,body)=>{const r=await fetch(base+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','Origin':base},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
await request('/api/reset',{});
let card=(await request('/api/card')).data;
assert.equal(card.status,'ready');assert.match(card.text,/09:00 Check 2 missing/);assert.match(card.text,/Rerun ON HOLD/);
const payload={revision:card.revision,key:card.ackKey};
let a=await request('/api/ack',payload);assert.equal(a.status,201);assert.equal(a.data.record.type,'handover_acknowledgement');
let b=await request('/api/ack',payload);assert.equal(b.data.result,'already_acknowledged');assert.equal((await request('/api/acks')).data.length,1);
await request('/api/scenario',{name:'conflict'});assert.equal((await request('/api/ack',payload)).status,409);assert.equal((await request('/api/acks')).data.length,1);
await request('/api/reset',{});
try{await request('/api/ack',{...payload,simulateLostResponse:true});assert.fail('response should be lost')}catch(e){assert.notEqual(e.code,'ERR_ASSERTION')}
assert.equal((await request('/api/acks')).data.length,1);
assert.equal((await request('/api/ack',payload)).data.result,'already_acknowledged');
assert.equal((await request('/api/acks')).data.length,1);
await request('/api/reset',{});
for(const name of ['conflict','missing','old']){let s=await request('/api/scenario',{name});assert.equal(s.data.status,'hold',name);let denied=await request('/api/ack',payload);assert.equal(denied.status,409,name);assert.equal((await request('/api/acks')).data.length,0,name)}
await request('/api/reset',{});
console.log('PASS: replacement, acknowledgement only, duplicate, lost response retry, conflict, missing evidence and stale card');
