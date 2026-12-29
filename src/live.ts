import {mergeEvolution,compactText,expandText} from './evolution'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { Consultation, Vitals } from './types'

export type Field = keyof Vitals | 'evolution'
type Group = 'vitals' | 'evolution'
const fields: Field[] = ['bloodPressure','weight','height','evolution']
const groupOf = (field: Field): Group => field==='evolution'?'evolution':'vitals'
const valueOf = (c:Consultation, field:Field) => field==='evolution'?c.evolution:c.vitals[field]
type Preview = {value:string,base:string,expires:number,raw?:string,stamp?:string}
export interface LiveState {
  ready:boolean
  preview:Partial<Record<Field,string>>
  collision:boolean
}
export const emptyLive:LiveState={ready:false,preview:{},collision:false}

// A remote draft stays separate until the user actually edits the displayed text.
export class DraftRoom {
  private channels = new Map<Group,RealtimeChannel>()
  private ready = new Set<Group>()
  private previews = new Map<Field,Preview>()
  private outgoing = new Set<Field>()
  private timer=0
  private expiry=0
  private disposed=false
  private collision=false
  private sent=new Map<string,string>()
  private parent?:string
  private revisionSeen=0
  get remoteText(){return this.previews.get('evolution')?.raw}

  constructor(private client:SupabaseClient, private topic:string,
    private current:()=>Consultation|undefined,
    private baseline:()=>Consultation|undefined,
    private publish:(state:LiveState)=>void, private revision:()=>number, private hasPeer:()=>boolean) {}

  start(){
    this.revisionSeen=this.revision()
    for(const group of ['vitals','evolution'] as const){
      const ch=this.client.channel(this.topic+':'+group,{config:{private:true,broadcast:{self:false}}})
      this.channels.set(group,ch)
      ch.on('broadcast',{event:'draft'},({payload})=>this.receive(group,payload))
        .subscribe(state=>{
          if(this.disposed)return
          if(state==='SUBSCRIBED'){
            this.ready.add(group)
            this.sendDirty()
          }else{
            this.ready.delete(group)
            for(const f of this.previews.keys())if(groupOf(f)===group)this.previews.delete(f)
          }
          this.emit()
        })
    }
    this.expiry=window.setInterval(()=>this.reconcile(),1000)
  }
  private emit(){
    const preview:LiveState['preview']={}
    for(const [key,item] of this.previews)preview[key]=item.value
    this.publish({ready:this.ready.size===2,preview,collision:this.collision})
  }
  private receive(group:Group, payload:unknown){
    const current=this.current(), base=this.baseline()
    if(this.disposed||!base||!current||current.status!=='open'||!payload||typeof payload!=='object')return
    const patch=payload as Record<string,unknown>
    if(group==='evolution'&&patch.delta!==undefined){
      if(patch.rev!==this.revision())return
      patch.evolution=expandText(base.evolution,patch.delta)
    }
    for(const field of fields){
      const value=patch[field]
      if(groupOf(field)!==group||typeof value!=='string'||value.length>(field==='evolution'?64000:100))continue
      const original=valueOf(base,field)
      if(field==='evolution'){
        if(patch.rev!==undefined&&patch.rev!==this.revision())continue
        const local=current.evolution
        const ancestor=typeof patch.parent==='string'?this.sent.get(patch.parent):undefined
        const combined=mergeEvolution(ancestor??original,local,value)
        if(combined===undefined){
          this.collision=true
          this.previews.delete(field)
        }else if(combined===local)this.previews.delete(field)
        else this.previews.set(field,{base:original,value:combined,raw:value,
          stamp:typeof patch.stamp==='string'&&patch.stamp.length<=48?patch.stamp:undefined,expires:Date.now()+12000})
        continue
      }
      if(valueOf(current,field)!==original){
        if(value!==valueOf(current,field))this.collision=true
        continue
      }
      if(value===original)this.previews.delete(field)
      else this.previews.set(field,{value,base:original,expires:Date.now()+12000})
    }
    this.emit()
  }
  reconcile(){
    if(this.revisionSeen!==this.revision()){this.sent.clear();this.parent=undefined;this.revisionSeen=this.revision()}
    const base=this.baseline(), current=this.current()
    let changed=false
    for(const [field,item] of this.previews){
      if(!base||!current||current.status!=='open'||item.expires<=Date.now()||
        valueOf(base,field)!==item.base||(field!=='evolution'&&valueOf(current,field)!==item.base)){
        this.previews.delete(field)
        changed=true
      }
    }
    if(this.collision&&base&&current&&fields.every(f=>valueOf(current,f)===valueOf(base,f))){
      this.collision=false
      changed=true
    }
    if(changed)this.emit()
  }
  sendDirty(){
    const c=this.current(), b=this.baseline()
    if(c&&b)for(const f of fields)if(valueOf(c,f)!==valueOf(b,f))this.queue(f)
  }
  changed(before:Consultation,after:Consultation){
    for(const f of fields)if(valueOf(before,f)!==valueOf(after,f)){
      if(f==='evolution'&&this.previews.has(f))this.parent=this.previews.get(f)?.stamp
      if(this.previews.delete(f))this.emit()
      this.queue(f)
    }
  }
  private queue(field:Field){
    if(!this.hasPeer())return
    this.outgoing.add(field)
    if(this.timer)return
    this.timer=window.setTimeout(()=>{
      this.timer=0
      const c=this.current()
      if(!this.disposed&&c?.status==='open'&&navigator.onLine&&this.hasPeer()){
        for(const group of this.ready){
          const payload:Record<string,unknown>={}
          for(const f of this.outgoing)if(groupOf(f)===group){
            const value=valueOf(c,f)
            if(value.length<=(f==='evolution'?64000:100))payload[f]=value
          }
          if(typeof payload.evolution==='string'){
            const stamp=crypto.randomUUID()
            this.sent.set(stamp,payload.evolution)
            if(this.sent.size>12)this.sent.delete(this.sent.keys().next().value!)
            payload.stamp=stamp
            payload.parent=this.parent
            payload.rev=this.revision()
            const delta=compactText(this.baseline()?.evolution??'',payload.evolution)
            if(delta){payload.delta=delta;delete payload.evolution}
          }
          if(Object.keys(payload).length)void this.channels.get(group)?.send({type:'broadcast',event:'draft',payload})
        }
      }
      this.outgoing.clear()
    },200)
  }
  stop(){
    this.disposed=true
    this.sent.clear()
    clearTimeout(this.timer)
    clearInterval(this.expiry)
    for(const ch of this.channels.values())void this.client.removeChannel(ch)
    this.publish(emptyLive)
  }
}
