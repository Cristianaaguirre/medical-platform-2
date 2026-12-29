import {Cache,desktop} from './cache'
import {mergeEvolution} from './evolution'
import {DraftRoom,emptyLive,LiveState} from './live'
import {db} from './supabase'
import {uploadStudyFile} from './studyStorage'
import { AppData, Appointment, Consultation, UserAccount, getInitials } from './types'

export {db} from './supabase'
const kinds=['patients','appointments','consultations','attentionItems'] as const
type Kind=typeof kinds[number]
type Body=AppData[Kind][number]
type Row={kind:Kind,body:Body,revision:number}
export type Change={adopted?:string,kind:Kind,id:string,before:Body|null,body:Body|null}
export type Snapshot={cursor?:string,clinic:string,users:UserAccount[],permissions:AppData['permissions'],rows:Row[]}
const equal=(a:unknown,b:unknown):boolean=>{
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
 return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>equal((a as any)[k],(b as any)[k]))
}
async function stableStudyObjectId(id:string){
 const normalized=id.replace(/^s-/,'')
 if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalized))return normalized
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))).slice(0,16)
 digest[6]=(digest[6]&0x0f)|0x50
 digest[8]=(digest[8]&0x3f)|0x80
 const hex=Array.from(digest,value=>value.toString(16).padStart(2,'0')).join('')
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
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

export async function connect(id:string,email:string,password:string,refresh:string){
 const cache=desktop?await Cache.open(email):undefined
 const h=cache?.header
 if(h&&h.id!==id&&cache?.queue.pending.length)throw Error('Existen pendientes de otra cuenta. Revisá la copia local.')
 let snap:Snapshot
 try{snap=await readSnapshot(h?.id===id?h.snap:undefined)}
 catch(e){
   if(cache&&h?.id===id&&message(e).includes('Cuenta sin acceso')){
    cache.queue.blocked=true;cache.queue.refresh=''
    await cache.save(cache.queue.pending)
   }
   throw e
 }
 if(cache)await cache.authorize(id,password,snap,refresh)
 const cloud=new Cloud(id,snap,cache)
 if(cache){
  await cache.save(cloud.pending,snap)
  await cache.flush()
  localStorage.removeItem(cloud.key)
 }
 return cloud
}
export async function offline(email:string,password:string){
 const cache=await Cache.open(email)
 const h=await cache.unlock(password)
 return new Cloud(h.id,h.snap,cache,true)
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
function preserveLocalChanges(before:unknown,local:unknown,remote:unknown):unknown{
 if(equal(before,local))return structuredClone(remote)
 const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
 if(record(before)&&record(local)&&record(remote)){
  const result=structuredClone(remote)
  for(const key of new Set([...Object.keys(before),...Object.keys(local)])){
   if(equal(before[key],local[key]))continue
   if(!Object.prototype.hasOwnProperty.call(local,key))delete result[key]
   else result[key]=preserveLocalChanges(before[key],local[key],remote[key])
  }
  return result
 }
 return structuredClone(local)
}
function pendingFieldChanges(before:unknown,local:unknown,remote:unknown){
 const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
 const fields:{path:string[],local:unknown,remote:unknown}[]=[]
 const visit=(oldValue:unknown,newValue:unknown,currentValue:unknown,path:string[])=>{
  if(path[0]?.startsWith('updated'))return
  if(equal(oldValue,newValue))return
  if(record(newValue)){
   const oldRecord=record(oldValue)?oldValue:{}
   const currentRecord=record(currentValue)?currentValue:{}
   for(const key of Object.keys(newValue))
    visit(oldRecord[key],newValue[key],currentRecord[key],[...path,key])
   for(const key of Object.keys(oldRecord))
    if(!Object.prototype.hasOwnProperty.call(newValue,key))
     visit(oldRecord[key],undefined,currentRecord[key],[...path,key])
   return
  }
  fields.push({path,local:newValue,remote:currentValue})
 }
 visit(before,local,remote,[])
 return fields
}
function pendingFieldLabel(path:string[]){
 const labels:Record<string,string>={
  title:'Título',evolution:'Evolución',bloodPressure:'Presión arterial',heartRate:'Frecuencia cardíaca',
  temperature:'Temperatura',weight:'Peso',height:'Talla',category:'Categoría',date:'Fecha',
  summary:'Descripción',fileName:'Archivo',flagged:'Marcado',notes:'Notas',vitals:'',
 }
 return path.map(key=>labels[key]??key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase())).filter(Boolean).join(' · ')
}
function pendingFieldValue(value:unknown){
 if(value===undefined||value===null||value==='')return 'Sin valor'
 if(typeof value==='boolean')return value?'Sí':'No'
 if(typeof value==='string')return value.startsWith('data:')?'Archivo adjunto':value
 if(Array.isArray(value))return `${value.length} elementos`
 if(typeof value==='object')return 'Información actualizada'
 return String(value)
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
  const beforeSnapshot=this.snap
  const before=this.snap.rows.find(r=>r.kind==='consultations'&&r.body.id===this.active)
  this.snap=fresh
  this.data=this.unpack()
  this.overlay()
  if(this.cache&&(beforeSnapshot.rows!==fresh.rows||beforeSnapshot.cursor!==fresh.cursor||!equal(beforeSnapshot.users,fresh.users)||!equal(beforeSnapshot.permissions,fresh.permissions)))this.persist(true)
  this.openRoom()
  if(before&&!this.conflicted.has(this.active)&&fresh.rows.some(r=>r.kind==='consultations'&&r.body.id===this.active&&r.revision!==before.revision))
    this.room?.sendDirty()
 }

 channel:ReturnType<typeof db.channel>|null=null
 get label(){
  if(this.cache?.error)return 'Error local · '+this.cache.error
  if(this.cache?.writing)return 'Guardando en SQLite…'
  if(this.conflicted.size)return 'Conflicto de edición · revisá los pendientes'
  if(this.locked)return 'Sesión sin conexión · '+this.pending.length+' pendientes'
  if(!navigator.onLine)return 'Sin conexión · '+this.pending.length+' pendientes'
  if(this.busy)return 'Sincronizando…'
  return this.status
 }
 private persist(snapshot=false){
  if(this.cache)void this.cache.save(this.pending,snapshot?this.snap:undefined)
  else if(this.pending.length)localStorage.setItem(this.key,JSON.stringify(this.pending))
  else localStorage.removeItem(this.key)
 }
 private async invalidate(){
  if(this.cache){
    this.cache.queue.blocked=true
    this.cache.queue.refresh=''
    await this.cache.save(this.pending)
    await this.cache.flush()
  }
  location.reload()
 }
 async logout(){
  if(this.cache){
   this.cache.queue.blocked=true
   this.cache.queue.refresh=''
   await this.cache.save(this.pending)
   await this.cache.flush()
  }
  if(navigator.onLine)await db.auth.signOut({scope:'local'})
  location.reload()
 }
 constructor(public id:string,public snap:Snapshot,public cache?:Cache,public locked=false){
  this.key='gm12:'+snap.clinic+':'+id
  this.pending=cache?.queue.pending.length?cache.queue.pending:JSON.parse(localStorage.getItem(this.key)||'[]')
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
          if(!this.cache)this.persist()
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
  try{if(this.cache)void this.cache.save(pending);else localStorage.setItem(this.key,JSON.stringify(pending))}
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
  if(this.locked||!navigator.onLine){if(extra.length)alert('Esta operación requiere conexión.');this.status='Sin conexión';this.notify();return false}
  clearTimeout(this.timer)
  this.busy=true
  this.notify()
  const sent=this.pending.slice()
  let saved=false
  try{
   await this.cache?.flush()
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
      const path=this.snap.clinic+'/'+await stableStudyObjectId(doc.id)
       doc.storageProvider=await uploadStudyFile(path,blob)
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
   this.persist()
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
   if(this.status.includes('Cuenta sin acceso')||e.code==='PGRST301')void this.invalidate()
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
   if(this.locked||!navigator.onLine){alert("Reconectate para comparar con Supabase.");return}
   if(this.busy)return
   try{
    const fresh:Snapshot=await readSnapshot(this.snap)
    const item=this.pending[0]
    if(!item)return
    const remote=fresh.rows.find(r=>r.kind===item.kind&&r.body.id===item.id)?.body||null
    const fieldChanges=pendingFieldChanges(item.before,item.body,remote)
    const dialog=document.createElement('dialog')
    dialog.className='pending-review-dialog'
    const header=document.createElement('header')
    header.className='card-header'
    const heading=document.createElement('h2')
    heading.className='card-title'
    heading.textContent='Revisar cambios pendientes'
    header.append(heading)
    const body=document.createElement('section')
    body.className='modal-body'
    const explanation=document.createElement('p')
    explanation.textContent='Podés guardar tu versión pendiente. Se conservarán los cambios de Supabase en los demás campos; si ambos cambiaron el mismo campo, prevalecerá tu versión.'
    const warning=document.createElement('p')
    warning.className='pending-review-warning'
    const remoteConsultation=item.kind==='consultations'&&remote&&'status' in remote?remote as Consultation:null
    const closed=remoteConsultation?.status==='closed'
    const deleted=!!item.before&&!remote
    warning.textContent=closed
      ?'Esta consulta ya fue finalizada en otro equipo. No se puede guardar sobre una consulta cerrada.'
      :deleted
        ?'Este registro ya no existe en Supabase. No se puede guardar automáticamente sobre un registro eliminado.'
        :'La versión pendiente se conserva en este equipo hasta que se guarde o se descarte.'
    const changes=document.createElement('section')
    changes.className='pending-review-fields'
    if(fieldChanges.length){
     for(const field of fieldChanges){
      const card=document.createElement('article')
      card.className='pending-review-field'
      const title=document.createElement('h3')
      title.textContent=pendingFieldLabel(field.path)
      const versions=document.createElement('div')
      versions.className='pending-review-versions'
      for(const [label,value] of [['Tu cambio',field.local],['En Supabase',field.remote]] as const){
       const version=document.createElement('p')
       const name=document.createElement('strong')
       name.textContent=label
       const text=document.createElement('span')
       text.textContent=pendingFieldValue(value)
       version.append(name,text)
       versions.append(version)
      }
      card.append(title,versions)
      changes.append(card)
     }
    }else{
     const unchanged=document.createElement('p')
     unchanged.textContent='No se encontraron campos distintos para mostrar.'
     changes.append(unchanged)
    }
    const status=document.createElement('p')
    status.className='pending-review-status'
    status.setAttribute('role','status')
    body.append(explanation,warning,changes,status)
    const footer=document.createElement('footer')
    footer.className='modal-footer'
    const save=document.createElement('button')
    save.className='btn btn-primary'
    save.textContent='Guardar mi versión'
    save.disabled=closed||deleted
    save.onclick=async()=>{
     if(this.busy)return
     const index=this.pending.indexOf(item)
     if(index<0){status.textContent='El pendiente cambió. Cerrá esta ventana y volvé a revisarlo.';return}
     save.disabled=true
     this.busy=true
     this.notify()
     try{
      const latest=await readSnapshot(this.snap)
      const current=latest.rows.find(r=>r.kind===item.kind&&r.body.id===item.id)?.body||null
      const currentConsultation=item.kind==='consultations'&&current&&'status' in current?current as Consultation:null
      if(currentConsultation?.status==='closed')throw Error('Esta consulta ya fue finalizada en otro equipo; no se puede guardar sobre ella.')
      if(item.before&&!current)throw Error('Este registro ya no existe en Supabase; no se puede guardar automáticamente.')
      const rebased:Change={...item,before:current,body:preserveLocalChanges(item.before,item.body,current) as Body|null,adopted:undefined}
      const pending=this.pending.slice()
      pending[index]=rebased
      if(this.cache){
       await this.cache.save(pending,latest)
       await this.cache.flush()
      }else localStorage.setItem(this.key,JSON.stringify(pending))
      this.pending=pending
      this.install(latest)
      await this.cache?.flush()
      this.busy=false
      this.notify()
      if(await this.sync())dialog.close()
      else status.textContent=(this.status||'No se pudo confirmar el guardado.')+' Tu versión sigue pendiente y no se descartó.'
     }catch(e){status.textContent=message(e)}
     finally{
      this.busy=false
      save.disabled=closed||deleted
      this.notify()
     }
    }
    const keep=document.createElement('button')
    keep.className='btn btn-secondary'
    keep.textContent='Dejar pendiente'
    keep.onclick=()=>dialog.close()
    const discard=document.createElement('button')
    discard.className='btn btn-danger-outline'
    discard.textContent='Descartar este cambio local'
    discard.onclick=()=>{
     const index=this.pending.indexOf(item)
     if(index>=0&&!this.busy&&confirm('¿Descartar definitivamente este cambio local?')){
      const previous=this.data.consultations.find(c=>c.id===this.active)
      this.pending.splice(index,1)
      this.persist()
      this.install(fresh)
      const restored=this.data.consultations.find(c=>c.id===this.active)
      if(previous&&restored&&item.kind==='consultations'&&item.id===this.active)
        this.room?.changed(previous,restored)
      this.notify()
      void this.sync()
     }
     dialog.close()
    }
    footer.append(discard,keep,save)
    dialog.append(header,body,footer)
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
   }catch(e){alert(message(e))}
 }
 listen(update:()=>void,presence:(items:{user:string,room:string}[])=>void){
  this.notify=update
  const cache=this.cache
  if(cache)cache.notify=update
  update()
  const auth=db.auth.onAuthStateChange((event,session)=>{
    if(cache&&!cache.queue.blocked&&session?.user.id===this.id&&event==='TOKEN_REFRESHED'){
      cache.queue.refresh=session.refresh_token
      void cache.save(this.pending)
    }
  })
  let closing=false
  const unlisten=cache?import('@tauri-apps/api/window').then(({getCurrentWindow})=>
    getCurrentWindow().onCloseRequested(async event=>{
     event.preventDefault()
     if(closing)return
     closing=true
     try{await cache.flush();await getCurrentWindow().destroy()}
     catch(e){closing=false;alert('No se pudo confirmar el guardado local. '+String(e))}
    })):undefined
  const expire=cache?window.setInterval(()=>{
    if((this.locked||!navigator.onLine)&&Date.now()>=(cache.header?.expires??0))void cache.flush().then(()=>location.reload())
  },30000):0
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
        if(this.status.includes('Cuenta sin acceso')||e.code==='PGRST301')void this.invalidate()
        update()
      }
    }finally{reading=false}
  }
  const refresh=()=>{
    clearTimeout(deferred)
    if(!disposed)deferred=window.setTimeout(snapshot,150)
  }
  const join=()=>{
  if(disposed||this.channel)return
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
  }
  let recovering=false
  const offline=()=>update()
  window.addEventListener('offline',offline)
  const online=async()=>{
   if(disposed||recovering||!navigator.onLine)return
   if(!this.locked){if(!this.channel)join();else void this.sync();return}
   if(!cache)return
   recovering=true
   try{
    const {data,error}=await db.auth.refreshSession({refresh_token:cache.queue.refresh})
    if(disposed)return
    if(error||!data.session||data.user?.id!==this.id)throw error||Error('Sesión inválida')
    cache.queue.refresh=data.session.refresh_token
    await cache.save(this.pending)
    const fresh=await readSnapshot(this.snap)
    if(disposed)return
    this.install(fresh)
    this.locked=false
    update()
    join()
    void this.sync()
   }catch(e:any){
    if(!disposed&&(e?.status===400||e?.status===401||message(e).includes('Cuenta sin acceso'))){
      cache.queue.blocked=true;cache.queue.refresh=''
      await cache.save(this.pending);await cache.flush()
      location.reload()
    }
   }finally{recovering=false}
  }
  const start=window.setTimeout(()=>void online(),0)
  const retry=setInterval(()=>{if(this.locked||!this.live||this.pending.length&&this.status!=='Pendiente de confirmación')void online()},30000)
  window.addEventListener('online',online)
  return ()=>{disposed=true;window.removeEventListener('offline',offline);clearTimeout(start);clearInterval(expire);auth.data.subscription.unsubscribe();void unlisten?.then(fn=>fn());if(cache)cache.notify=()=>{};this.notify=()=>{};this.live=false;this.openRoom();clearTimeout(deferred);clearTimeout(this.timer);clearInterval(retry);window.removeEventListener('online',online);if(this.channel)void db.removeChannel(this.channel);this.channel=null}
 }
}
