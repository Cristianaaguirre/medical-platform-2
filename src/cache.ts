import {invoke} from '@tauri-apps/api/core'
import project from './project.json'
import type {Snapshot,Change} from './cloud'

export const desktop='__TAURI_INTERNALS__' in window
const bytes=(s:string)=>new TextEncoder().encode(s)
const encode=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b)))
type Header={id:string,snap:Snapshot,salt:string,proof:string,expires:number}
type Queue={pending:Change[],refresh:string,blocked:boolean}

async function proof(password:string,salt:string){
 const key=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits'])
 return encode(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:600000},key,256))
}

export class Cache {
 private tail=Promise.resolve()
 error=''
 writing=0
 notify=()=>{}
 constructor(private scope:string,private rev:number,public header:Header|undefined,public queue:Queue){}
 static async open(email:string){
  const scope=encode(await crypto.subtle.digest('SHA-256',bytes(project.url+'|'+email.trim().toLowerCase())))
  const row=await invoke<[number,string,string]|null>('cache_read',{scope})
  return row?new Cache(scope,row[0],JSON.parse(row[1]),JSON.parse(row[2])):
   new Cache(scope,0,undefined,{pending:[],refresh:'',blocked:false})
 }
 async unlock(password:string){
  const h=this.header
  if(!h||this.queue.blocked||Date.now()>=h.expires||!this.queue.refresh)
    throw Error('Necesitás iniciar sesión con internet en este equipo.')
  if(await proof(password,h.salt)!==h.proof)throw Error('Contraseña incorrecta.')
  return h
 }
 async authorize(id:string,password:string,snap:Snapshot,refresh:string){
  const salt=crypto.randomUUID()
  this.header={id,salt,proof:await proof(password,salt),snap,expires:Date.now()+86400000}
  this.queue.refresh=refresh
  this.queue.blocked=false
 }
 save(pending:Change[],snap?:Snapshot){
  if(snap&&this.header)this.header.snap=snap
  this.queue.pending=pending
  const snapshot=snap?JSON.stringify(this.header):null
  const queue=JSON.stringify(this.queue)
  this.writing++
  this.tail=this.tail.then(async()=>{
   try{
    await invoke('cache_write',{scope:this.scope,rev:this.rev,snapshot,queue})
    this.rev++
    this.error=''
   }catch(e){this.error=String(e)}
   finally{this.writing--;this.notify()}
  })
  return this.tail
 }
 async flush(){
  while(this.writing)await this.tail
  if(this.error)throw Error(this.error)
 }
}

// WebView releases the lock automatically on reload or window destruction.
export async function exclusive<T>(email:string,start:()=>Promise<T>):Promise<T>{
 if(!desktop||!navigator.locks)return start()
 const name='gm12-session-'+encode(await crypto.subtle.digest('SHA-256',bytes(project.url+'|'+email.trim().toLowerCase())))
 return new Promise<T>((resolve,reject)=>{
  void navigator.locks.request(name,{ifAvailable:true},async lock=>{
   if(!lock){reject(Error('Esta cuenta ya está abierta en otra ventana de este equipo.'));return}
   try{
    const result=await start()
    resolve(result)
    await new Promise<void>(()=>{})
   }catch(e){reject(e)}
  }).catch(reject)
 })
}
