/// <reference types="vite/client" />
import {desktop,exclusive} from './cache'
import sql from '../db/activar_12.sql?raw'
﻿import {useState} from 'react'
import App from './App'
import {Cloud,connect,db,message,offline} from './cloud'

export function Access(){
 const [cloud,setCloud]=useState<Cloud>()
 const [local,setLocal]=useState(false)
 const [mode,setMode]=useState('Ingresar')
 const [info,setInfo]=useState('')
 const [busy,setBusy]=useState(false)
 if(local)return <App/>
 if(cloud)return <App cloud={cloud}/>
 return <div className="login-page">
 <form className="card" style={{width:420,padding:30,display:'grid',gap:15}} onSubmit={async e=>{
  e.preventDefault()
  const f=new FormData(e.currentTarget)
  const value=(key:string)=>String(f.get(key)||'').trim()
  const credentials={email:value('email'),password:String(f.get('password'))}
  setBusy(true);setInfo('')
  try{
   if(mode==='Ingresar sin conexión'){setCloud(await exclusive(credentials.email,()=>offline(credentials.email,credentials.password)));return}
   if(mode==='Crear cuenta'){
    const {error}=await db.auth.signUp(credentials)
    if(error)throw error
    setInfo('Revisá tu correo para confirmar el registro. Si ya tenés cuenta, ingresá con tu contraseña.')
    setMode('Ingresar')
    return
   }
   const {data,error}=await db.auth.signInWithPassword(credentials)
   if(error)throw error
   if(mode==='Activar consultorio'){
    const res=await db.rpc('gm12_activate',{token:value('code'),display_name:value('name')})
    if(res.error)throw res.error
   }
   await db.realtime.setAuth(data.session.access_token)
   setCloud(await exclusive(credentials.email,()=>connect(data.user.id,credentials.email,credentials.password,data.session.refresh_token)))
  }catch(e){setInfo(message(e))}
  finally{setBusy(false)}
 }}>
 <h1>Gestión Médica</h1><p>Consultorio compartido · Supabase</p>
 <label className="field">Correo electrónico<input className="input" type="email" name="email" required/></label>
 <label className="field">Contraseña<input className="input" type="password" name="password" minLength={mode==='Crear cuenta'?10:1} required/></label>
 {mode==='Activar consultorio'&&<>
 <label className="field">Nombre del administrador<input className="input" name="name" required/></label>
 <label className="field">Código de un solo uso del editor SQL<input className="input" name="code" required/></label></>}
 {mode==='Ingresar sin conexión'&&<p>Disponible durante 24 horas desde el último ingreso en línea en este equipo. Usá la misma contraseña. Cerrar sesión desactiva el acceso sin conexión.</p>}
 {info&&<p role="status">{info}</p>}
 <button className="btn btn-primary" disabled={busy}>{busy?'Conectando…':mode}</button>
 {['Ingresar','Crear cuenta','Activar consultorio',...(desktop?['Ingresar sin conexión']:[])].filter(m=>m!==mode).map(m=><button type="button" className="btn btn-secondary" key={m} disabled={busy} onClick={()=>{setMode(m);setInfo('')}}>{m}</button>)}
 <details><summary style={{cursor:'pointer'}}>Configurar Supabase por primera vez</summary>
 <p style={{marginBlock:12}}>Copiá el SQL y ejecutalo una sola vez en el editor SQL del proyecto configurado. Conservá el código privado del resultado. Creá y confirmá tu cuenta y elegí Activar consultorio.</p>
 <button type="button" className="btn btn-secondary" onClick={async()=>{
 try{await navigator.clipboard.writeText(sql);setInfo('SQL copiado. Pegalo en una consulta nueva y pulsá Run.')}
 catch{setInfo('Abrí el archivo db/activar_12.sql y copiá el contenido.')}
 }}>Copiar SQL</button></details>
 <button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>setLocal(true)}>Abrir versión local sin sincronización</button>
 </form></div>
}
