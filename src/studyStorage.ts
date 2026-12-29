import {db} from './supabase'
import type {StudyDocument} from './types'

const workerUrl=import.meta.env.VITE_STUDY_STORAGE_URL?.trim().replace(/\/+$/,'')
const bucket='gm12-studies'

async function workerRequest(method:'GET'|'PUT',path:string,body?:Blob){
 if(!workerUrl)throw Error('Falta configurar VITE_STUDY_STORAGE_URL.')
 const {data,error}=await db.auth.getSession()
 if(error)throw error
 if(!data.session)throw Error('La sesión expiró. Volvé a iniciar sesión para acceder al estudio.')
 const response=await fetch(workerUrl+'/study',{
  method,
  headers:{
   Authorization:'Bearer '+data.session.access_token,
   'X-Object-Key':path,
   ...(body?{'Content-Type':body.type||'application/octet-stream'}:{}),
  },
  body:body??null,
 })
 if(!response.ok){
  const result=await response.json().catch(()=>({}))
  throw Error(result.error||'No se pudo acceder al almacenamiento de estudios.')
 }
 return response
}

export async function uploadStudyFile(path:string,blob:Blob):Promise<StudyDocument['storageProvider']>{
 if(workerUrl){
  await workerRequest('PUT',path,blob)
  return 'r2'
 }
 const {error}=await db.storage.from(bucket).upload(path,blob,{upsert:true,contentType:blob.type||'application/octet-stream'})
 if(error)throw error
 return 'supabase'
}

export async function downloadStudyFile(path:string,provider:StudyDocument['storageProvider']):Promise<Blob>{
 if(provider==='r2')return (await workerRequest('GET',path)).blob()
 const {data,error}=await db.storage.from(bucket).createSignedUrl(path,60)
 if(error)throw error
 const response=await fetch(data.signedUrl)
 if(!response.ok)throw Error('No se pudo descargar el estudio desde Supabase Storage.')
 return response.blob()
}
