import { waitForEvenAppBridge, TextContainerProperty, CreateStartUpPageContainer, TextContainerUpgrade, OsEventTypeList } from '@evenrealities/even_hub_sdk'
type Card={revision:string;status:string;text:string;evidence:string;ackKey?:string}
export async function startG2(){
 const bridge=await waitForEvenAppBridge(),container={containerID:1,containerName:'main'}
 const startup=await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({containerTotalNum:1,textObject:[new TextContainerProperty({...container,xPosition:0,yPosition:0,width:576,height:288,paddingLength:8,isEventCapture:1,content:'SHIFT BRIEF\nLoading...'})]}))
 if(startup!==0)throw Error('HUD startup failed')
 const show=async(content:string)=>{if(!await bridge.textContainerUpgrade(new TextContainerUpgrade({...container,content})))throw Error('HUD update failed')}
 let card:Card|null=null,busy=false
 async function refresh(prefix=''){try{const r=await fetch('/api/card');if(!r.ok)throw Error('source unavailable');card=await r.json();await show(prefix+card!.text);console.log('[ShiftBrief] ready',card!.revision)}catch{card=null;await show('SOURCE UNAVAILABLE\nNo confirmation shown\nTap: refresh')}}
 async function tap(){
  if(busy)return;busy=true
  try{
   if(!card||card.status!=='ready'||!card.ackKey){await refresh('NO RECORD\n');return}
   const current=card;await show('Recording acknowledgement...')
   let response:Response
   try{response=await fetch('/api/ack',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:current.revision,key:current.ackKey})})}
   catch{await show('RESULT UNKNOWN\nTap to retry safely');return}
   const result=await response.json()
   if(result.result==='stale_or_unresolved'&&result.card){card=result.card;await show('NO RECORD - REFRESHED\n'+card!.text);return}
   if(result.result==='write_unconfirmed'||result.result==='pending_verification'){await show('WRITE NOT CONFIRMED\nPending verification\nTap: check status');console.log('[ShiftBrief] pending verification');return}
   if(result.result==='writes_disabled'){await show('WRITES DISABLED\nNo acknowledgement saved');return}
   if(!response.ok){await show('SOURCE UNAVAILABLE\nNo confirmation shown');return}
   await show('HANDOVER ACKNOWLEDGED\nNot task completion\n'+current.evidence+'\nTap: refresh');card=null
  }catch{await show('UNAVAILABLE\nNo confirmation shown\nTap: refresh')}
  finally{busy=false}
 }
 bridge.onEvenHubEvent(event=>{const type=event.sysEvent?.eventType??event.textEvent?.eventType??(event.sysEvent||event.textEvent?OsEventTypeList.CLICK_EVENT:undefined);if(type===OsEventTypeList.CLICK_EVENT)void tap()})
 await refresh()
}
