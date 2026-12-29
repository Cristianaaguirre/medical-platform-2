import {mergeEvolution} from './evolution'
import {DraftRoom,emptyLive,LiveState} from './live'
﻿import { createClient } from '@supabase/supabase-js'
import project from './project.json'
import { AppData, Appointment, Consultation, UserAccount, getInitials } from './types'

export const db=createClient(project.url,project.key,{auth:{persistSession:false,detectSessionInUrl:false}})
const kinds=['patients','appointments','consultations','attentionItems'] as const
type Kind=typeof kinds[number]
type Body=AppData[Kind][number]
type Row={kind:Kind,body:Body,revision:number}
type Change={adopted?:string,kind:Kind,id:string,before:Body|null,body:Body|null}
type Snapshot={cursor?:string,clinic:string,users:UserAccount[],permissions:AppData['permissions'],rows:Row[]}
const equal=(a:unknown,b:unknown):boolean=>{
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
 return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>equal((a as any)[k],(b as any)[k]))
}
export function message(e:any){
 return e?.code==='PGRST202'?'Falta ejecutar activar_12.sql en Supabase.':e?.message||'Sin conexión al servidor'
}
async function rpc(name:string,args={}){
 const {data,error}=await db.rpc('gm12_'+name,args)
 if(error)throw error
 return data
}
async function readSnapshot(base?:Snapshot):Promise<Snapshot>{
 if(base&&base.cursor===undefined)return rpc('read')
 const {data,error}=await db.rpc('gm12_delta',{since_seq:base?.cursor??null,expected_clinic:base?.clinic??null})
 if(error){
   if(!base&&error.code==='PGRST202')return rpc('read')
   throw error
 }
 if(data.full)return data
 if(!base||base.clinic!==data.clinic)throw Error('Cuenta sin acceso')
 const touched=new Set<string>()
 for(const [kind,id] of data.removed)touched.add(kind+':'+id)
 for(const r of data.rows)touched.add(r.kind+':'+r.body.id)
 return {...data,rows:touched.size?[...data.rows,...base.rows.filter(r=>!touched.has(r.kind+':'+r.body.id))]:base.rows}
}

export async function connect(id:string){
 const snap:Snapshot=await readSnapshot()
 return new Cloud(id,snap)
}
function merge(change:Change,current:Body|null){
 const {before,body}=change
 if(equal(current,before)||equal(current,body))return body
 if(before&&body&&current&&change.kind==='consultations'&&'status' in current&&current.status==='open'&&'status' in body&&body.status==='open'){
   const result:any=structuredClone(current)
   for(const key of ['title','evolution','vitals','updatedByName','updatedAt']){
    const a=(before as any)[key],b=(body as any)[key]
    if(equal(a,b))continue
    if(key==='evolution'){
     const merged=mergeEvolution(change.adopted===result.evolution?result.evolution:a,b,result.evolution)
     if(merged===undefined)throw Error('Conflicto en evolución · revisá ambas versiones')
     result.evolution=merged
    }else if(key==='vitals'){
     for(const field of Object.keys(b)){
      if(a[field]===b[field])continue
      if(result.vitals[field]!==a[field]&&result.vitals[field]!==b[field])throw Error('Conflicto en signos vitales')
      result.vitals[field]=b[field]
     }
    }else{
     if(!key.startsWith('updated')&&result[key]!==a&&result[key]!==b)throw Error('Conflicto en '+key)
     result[key]=b
    }
   }
   return result as Body
 }
 throw Error('Conflicto en '+change.kind+' · '+change.id)
}

export class Cloud {
 data:AppData
 pending:Change[]
 key:string
 busy=false
 timer=0
 live=false
 notify=()=>{}
 status='Conectando…'
 active=''
 room?:DraftRoom
 state:LiveState=emptyLive
 publish=(state:LiveState)=>{this.state=state;this.notify()}
 private peers=new Set<string>()
 private roomKey=''
 private conflicted=new Set<string>()
 private openRoom(){
  const id=this.active
  const baseline=()=>this.snap.rows.find(r=>r.kind==='consultations'&&r.body.id===id)?.body as Consultation|undefined
  const current=()=>this.data.consultations.find(c=>c.id===id)
  const key=this.live&&id&&baseline()?.status==='open'&&current()?.status==='open'
    ?JSON.stringify([id,this.snap.permissions,this.snap.users.map(u=>[u.id,u.active,u.role]).sort()]):''
  if(key===this.roomKey){this.room?.reconcile();return}
  this.roomKey=key
  this.room?.stop()
  this.room=undefined
  if(key){
    this.room=new DraftRoom(db,'gm12:'+this.snap.clinic+':'+id,current,baseline,this.publish,()=>this.snap.rows.find(r=>r.kind==='consultations'&&r.body.id===id)?.revision??0,()=>this.peers.has(id)&&!this.conflicted.has(id))
    this.room.start()
  }
 }
 private install(fresh:Snapshot){
  const before=this.snap.rows.find(r=>r.kind==='consultations'&&r.body.id===this.active)
  this.snap=fresh
  this.data=this.unpack()
  this.overlay()
  this.openRoom()
  if(before&&!this.conflicted.has(this.active)&&fresh.rows.some(r=>r.kind==='consultations'&&r.body.id===this.active&&r.revision!==before.revision))
    this.room?.sendDirty()
 }

 channel:ReturnType<typeof db.channel>|null=null
 constructor(public id:string,public snap:Snapshot){
  this.key='gm12:'+snap.clinic+':'+id
  this.pending=JSON.parse(localStorage.getItem(this.key)||'[]')
  this.data=this.unpack()
  this.overlay()
 }
 unpack():AppData{
  const {permissions,users,rows}=this.snap
  const d:AppData={theme:this.data?.theme||'light',palette:this.data?.palette||'petroleo',permissions,
   users:users.map(u=>({...u,password:'',initials:getInitials(u.name),subtitle:u.role==='medica'?'Médica':'Secretaría'})),
   patients:[],appointments:[],consultations:[],attentionItems:[]}
  for(const row of rows)(d[row.kind] as Body[]).push(row.body)
  return d
 }
 overlay(){
  this.conflicted.clear()
  for(const change of this.pending){
   const {kind,id}=change
   let body=change.body
   if(kind==='consultations'&&change.before){
    const remote=this.data.consultations.find(c=>c.id===id)
    if(remote?.status==='closed')continue
    if(remote){
      try{
        body=merge(change,remote)
        // Rebase the queue so later keystrokes never resend fields saved by a peer.
        if(!equal(remote,change.before)){
          change.adopted=undefined
          change.before=remote
          change.body=body
          localStorage.setItem(this.key,JSON.stringify(this.pending))
        }
      }
      catch{this.conflicted.add(id);this.status='Conflicto de edición · revisá los pendientes'}
    }
   }
   const list=this.data[kind] as Body[]
   const idx=list.findIndex(v=>v.id===id)
   if(idx>=0)list.splice(idx,1)
   if(body)list.unshift(body)
  }
 }
 diff(next:AppData){
  const changes:Change[]=[]
  for(const kind of kinds){
   if(this.data[kind]===next[kind])continue
   const old=new Map<string,Body>(this.data[kind].map(r=>[r.id,r]))
   for(const body of next[kind]){
    const before=old.get(body.id)||null
    if(!equal(body,before))changes.push({kind,id:body.id,before,body})
    old.delete(body.id)
   }
   old.forEach((before,id)=>changes.push({kind,id,before,body:null}))
  }
  return changes
 }
 commit(next:AppData){
  const pending=this.pending.slice()
  for(const x of this.diff(next)){
   const n=pending.findIndex(y=>y.kind===x.kind&&y.id===x.id)
   if(x.kind==='consultations'&&x.id===this.active&&x.before&&x.body&&
      'evolution' in x.before&&'evolution' in x.body){
     const edited=x.before.evolution!==x.body.evolution
     x.adopted=(edited?this.room?.remoteText:undefined)??pending[n]?.adopted
   }
   if(n<0)pending.push(x)
   else pending[n]={...x,before:pending[n].before}
  }
  try{localStorage.setItem(this.key,JSON.stringify(pending))}
  catch{alert('No hay espacio local. No se guardó el cambio.');return}
  this.pending=pending
  const previous=this.data.consultations.find(c=>c.id===this.active)
  this.data=next
  const edited=next.consultations.find(c=>c.id===this.active)
  if(previous&&edited)this.room?.changed(previous,edited)
  this.status='Pendiente de confirmación'
  this.notify()
  clearTimeout(this.timer)
  this.timer=window.setTimeout(()=>void this.sync(),pending.every(x=>x.kind==='consultations'&&x.before)?2000:50)
 }
 async sync(extra:any[]=[],closing=false):Promise<boolean>{
  if(this.busy){if(extra.length)alert('Sincronizando. Volvé a intentar.');return false}
  if(!navigator.onLine){this.status='Sin conexión';this.notify();return false}
  clearTimeout(this.timer)
  this.busy=true
  const sent=this.pending.slice()
  let saved=false
  try{
   // Existing consultations use a revision-checked write. Refetch on conflict.
   const onlyEdits=!extra.length&&sent.length>0&&sent.every(x=>x.kind==='consultations'&&x.before)
   const fresh:Snapshot=onlyEdits?this.snap:await readSnapshot(this.snap)
   if(closing&&(Object.keys(this.state.preview).length||this.state.collision||this.pending.length))
     throw Error('Hay cambios en curso. Revisá antes de cerrar.')
   const changes=sent.map(x=>{
    const row=fresh.rows.find(r=>r.kind===x.kind&&r.body.id===x.id)
    const body=merge(x,row?.body||null)
    return {kind:x.kind,id:x.id,body,revision:row?.revision||0,skip:equal(body,row?.body||null)}
   }).filter(x=>!x.skip)
   if(closing){
    for(const x of extra as Change[]){
     const row=fresh.rows.find(r=>r.kind===x.kind&&r.body.id===x.id)
     if(!row||!equal(row.body,x.before))throw Error('Hay cambios recientes. Revisá antes de finalizar.')
     changes.push({...x,revision:row.revision,skip:false})
    }
   }else changes.push(...extra)
   for(const x of changes){
     if(x.kind!=='patients'||!x.body||!('studies' in x.body))continue
     const patient=structuredClone(x.body)
     for(const doc of patient.studies){
       if(!doc.fileDataUrl)continue
       const blob=await (await fetch(doc.fileDataUrl)).blob()
       const path=this.snap.clinic+'/'+crypto.randomUUID()
       const {error}=await db.storage.from('gm12-studies').upload(path,blob)
       if(error)throw error
       doc.path=path
       delete doc.fileDataUrl
     }
     x.body=patient
   }
   if(changes.length)await rpc('save',{changes})
   saved=true
   this.pending=this.pending.filter(x=>!sent.includes(x)).map(x=>{
    const prior=sent.find(y=>y.kind===x.kind&&y.id===x.id)
    return prior?{...x,before:prior.body}:x
   })
   if(this.pending.length)localStorage.setItem(this.key,JSON.stringify(this.pending))
   else localStorage.removeItem(this.key)
   this.install(changes.length||onlyEdits?await readSnapshot(this.snap):fresh)
   this.status=this.pending.length?'Cambios pendientes':this.live?'Sincronizado':'Guardado · reconectando Realtime'
   return !this.pending.length
  }catch(e:any){
   if(!saved&&(e.message?.includes('Conflicto')||closing)){
     try{this.install(await readSnapshot(this.snap))}catch{/* preserve queue */}
     if(e.message.includes('revisión')&&!extra.length&&sent.length&&sent.every(x=>x.kind==='consultations')&&!this.conflicted.size){
       this.timer=window.setTimeout(()=>void this.sync(),350)
     }
   }
   this.status=message(e)
   if(extra.length)alert(this.status)
   if(this.status.includes('Cuenta sin acceso')||e.code==='PGRST301')location.reload()
   return false
  }finally{
   this.busy=false
   this.notify()
   if(this.pending.some(x=>!sent.includes(x))){clearTimeout(this.timer);this.timer=window.setTimeout(()=>void this.sync(),2000)}
  }
 }
 async openAppointment(appointment:Appointment,draft:Consultation){
  const row=this.snap.rows.find(r=>r.kind==='appointments'&&r.body.id===appointment.id)
  if(!row||this.busy){alert('Sincronizando turnos. Volvé a intentar.');return}
  this.busy=true
  clearTimeout(this.timer)
  try{
    try{
      // Claim the appointment revision before inserting its draft in the same transaction.
      await rpc('save',{changes:[
        {kind:'appointments',id:appointment.id,revision:row.revision,
         body:{...appointment,status:'En espera',consultationId:draft.id}},
        {kind:'consultations',id:draft.id,revision:0,body:draft}
      ]})
    }catch(e:any){
      if(!e.message?.includes('Conflicto')&&e.code!=='23505')throw e
    }
    this.install(await readSnapshot(this.snap))
    const shared=this.data.consultations.find(c=>c.appointmentId===appointment.id&&c.patientId===appointment.patientId&&c.status==='open')
    if(!shared)alert('El turno cambió en otro equipo. Revisá su estado.')
    return shared?.id
  }catch(e){alert(message(e))}
  finally{this.busy=false;this.notify()}
 }
 async admin(body:Partial<UserAccount>){
  const {name,username,role,license,active}=body
  return this.sync([{kind:'users',body:{name,username,role,license,active}}])
 }
 track(id:string){
  this.active=id
  this.openRoom()
  if(this.live)void this.channel?.track({user:this.id,room:id})
 }
 async review(){
   if(this.busy)return
   try{
    const fresh:Snapshot=await readSnapshot(this.snap)
    const item=this.pending[0]
    if(!item)return
    const remote=fresh.rows.find(r=>r.kind===item.kind&&r.body.id===item.id)?.body||null
    const show=(body:Body|null)=>JSON.stringify(body,(k,v)=>k==='fileDataUrl'?'[archivo]':v,2)
    const dialog=document.createElement('dialog')
    dialog.style.cssText='margin:auto;padding:24px;width:80vw;border-radius:12px'
    const pre=document.createElement('pre')
    pre.style.cssText='white-space:pre-wrap;max-height:60vh;overflow:auto'
    pre.textContent='Tu cambio pendiente\n'+show(item.body)+'\n\nEn Supabase\n'+show(remote)
    dialog.append(pre)
    for(const label of ['Conservar pendiente','Descartar este cambio local']){
     const btn=document.createElement('button')
     btn.className='btn btn-secondary'
     btn.textContent=label
     btn.onclick=()=>{
      if(label.startsWith('Descartar')&&this.pending[0]===item&&!this.busy&&confirm('¿Descartar definitivamente este cambio local?')){
       const previous=this.data.consultations.find(c=>c.id===this.active)
       this.pending.shift()
       localStorage.setItem(this.key,JSON.stringify(this.pending))
       this.install(fresh)
       const restored=this.data.consultations.find(c=>c.id===this.active)
       if(previous&&restored&&item.kind==='consultations'&&item.id===this.active)
         this.room?.changed(previous,restored)
       this.notify()
       void this.sync()
      }
      dialog.close()
     }
     dialog.append(btn)
    }
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
   }catch(e){alert(message(e))}
 }
 listen(update:()=>void,presence:(items:{user:string,room:string}[])=>void){
  this.notify=update
  let deferred=0, disposed=false, reading=false
  let previousPeers=''
  const snapshot=async()=>{
    if(disposed)return
    if(this.busy||reading){refresh();return}
    reading=true
    const old=this.snap
    try{
      const fresh:Snapshot=await readSnapshot(this.snap)
      if(!disposed&&!this.busy&&old===this.snap){
        this.install(fresh)
        if(!this.pending.length)this.status=this.live?'Sincronizado':'Reconectando Realtime'
        else if(this.pending.some(x=>x.kind==='consultations'&&this.data.consultations.some(c=>c.id===x.id&&c.status==='closed')))
          this.status='Consulta cerrada en otro equipo · revisá tus pendientes'
        update()
      }else if(!disposed)refresh()
    }catch(e:any){
      if(!disposed){
        this.status=message(e)
        if(this.status.includes('Cuenta sin acceso')||e.code==='PGRST301')location.reload()
        update()
      }
    }finally{reading=false}
  }
  const refresh=()=>{
    clearTimeout(deferred)
    if(!disposed)deferred=window.setTimeout(snapshot,150)
  }
  const join=window.setTimeout(()=>{
  const ch=this.channel=db.channel('gm12:'+this.snap.clinic,{config:{private:true}})
  ch.on('broadcast',{event:'refresh'},refresh)
    .on('presence',{event:'sync'},()=>{
      if(disposed)return
      const items=Object.values(ch.presenceState<{user:string,room:string}>()).flat()
      this.peers=new Set(items.filter(p=>p.user!==this.id&&this.data.users.some(u=>u.id===p.user&&u.active)).map(p=>p.room))
      presence(items)
      const peers=JSON.stringify(items.filter(p=>p.room===this.active&&p.user!==this.id))
      if(peers!==previousPeers&&!this.conflicted.has(this.active))this.room?.sendDirty()
      previousPeers=peers
    })
    .subscribe(state=>{
     if(disposed)return
     this.live=state==='SUBSCRIBED'
     if(this.live){this.track(this.active);void this.sync()}
     else {this.peers.clear();this.openRoom();presence([]);this.status='Realtime desconectado';update()}
    })
  },0)
  const retry=setInterval(()=>{if(!this.live||this.pending.length&&this.status!=='Pendiente de confirmación')void this.sync()},30000)
  const online=()=>void this.sync()
  window.addEventListener('online',online)
  return ()=>{disposed=true;clearTimeout(join);this.notify=()=>{};this.live=false;this.openRoom();clearTimeout(deferred);clearTimeout(this.timer);clearInterval(retry);window.removeEventListener('online',online);if(this.channel)void db.removeChannel(this.channel);this.channel=null}
 }
}
