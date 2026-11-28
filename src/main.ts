import './style.css'
import {startG2} from './g2'
type Card={revision:string;status:string;text:string;evidence:string}
const app=document.querySelector<HTMLDivElement>('#app')!
app.innerHTML=`<main><h1>ShiftBrief</h1><p id="mode">Loading mode…</p><section><h2>Scenario controls</h2><p>Controls change fictional local snapshots; they are disabled in Notion test-page mode. The glasses display is rendered by the simulator.</p><div id="buttons"></div><pre id="card"></pre><button id="refresh">Refresh card</button><button id="reset">Reset local demo</button><h2>Acknowledgement records</h2><pre id="records"></pre></section></main>`
const buttons=document.querySelector<HTMLDivElement>('#buttons')!
for(const name of ['replacement','conflict','missing','old']){const b=document.createElement('button');b.textContent=name;b.onclick=async()=>{await fetch('/api/scenario',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});await refresh()};buttons.appendChild(b)}
async function refresh(){const r=await fetch('/api/card');const c:Card=await r.json();document.querySelector('#card')!.textContent=r.ok?c.text+'\nEvidence: '+c.evidence+'\nSnapshot: '+c.revision:'Source unavailable — no write';document.querySelector('#records')!.textContent=JSON.stringify(await(await fetch('/api/acks')).json(),null,2)}
document.querySelector<HTMLButtonElement>('#refresh')!.onclick=()=>void refresh()
document.querySelector<HTMLButtonElement>('#reset')!.onclick=async()=>{await fetch('/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await refresh()}
void fetch('/api/mode').then(r=>r.json()).then(x=>{document.querySelector('#mode')!.textContent=x.mode==='synthetic'?'Synthetic handover demo · local store only':'Notion test page · connection unverified';if(x.mode!=='synthetic'){buttons.replaceChildren();document.querySelector<HTMLButtonElement>('#reset')!.disabled=true}})
void refresh()
if(new URLSearchParams(location.search).get('even')==='1'||'flutter_inappwebview' in window||navigator.userAgent.includes('EvenHub'))void startG2().catch(console.error)
