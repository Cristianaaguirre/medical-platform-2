const MAX_FILE_SIZE=4*1024*1024
const ALLOWED_TYPES=new Set(['application/pdf','image/png','image/jpeg','text/plain'])
const CLINIC_TOPIC=/^gm12:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
const OBJECT_KEY=/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

function allowedOrigins(env){
 return new Set((env.ALLOWED_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean))
}

function headersFor(request,env){
 const headers=new Headers({Vary:'Origin'})
 const origin=request.headers.get('Origin')
 if(origin&&allowedOrigins(env).has(origin)){
  headers.set('Access-Control-Allow-Origin',origin)
  headers.set('Access-Control-Allow-Methods','GET, PUT, OPTIONS')
  headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Object-Key')
  headers.set('Access-Control-Max-Age','300')
 }
 return headers
}

function json(status,error,headers){
 const result=new Headers(headers)
 result.set('Content-Type','application/json; charset=utf-8')
 result.set('Cache-Control','no-store')
 return new Response(JSON.stringify({error}),{status,headers:result})
}

async function activeClinic(request,env){
 const authorization=request.headers.get('Authorization')
 if(!authorization?.startsWith('Bearer '))return {error:json(401,'Iniciá sesión para acceder a los estudios.',headersFor(request,env))}
 if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)return {error:json(503,'El servicio de almacenamiento no está configurado.',headersFor(request,env))}
 let response
 try{
  response=await fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/gm12_topic',{
   method:'POST',
   headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:authorization,'Content-Type':'application/json'},
   body:'{}',
  })
 }catch{
  return {error:json(503,'No se pudo verificar el acceso a la cuenta.',headersFor(request,env))}
 }
 if(response.status===401)return {error:json(401,'La sesión expiró. Volvé a iniciar sesión.',headersFor(request,env))}
 if(response.status===403)return {error:json(403,'La cuenta no tiene acceso activo al consultorio.',headersFor(request,env))}
 if(!response.ok)return {error:json(503,'No se pudo verificar el acceso a la cuenta.',headersFor(request,env))}
 let topic
 try{topic=await response.json()}catch{return {error:json(503,'Respuesta inválida al verificar la cuenta.',headersFor(request,env))}}
 const clinic=typeof topic==='string'?topic.match(CLINIC_TOPIC)?.[1]:undefined
 if(!clinic)return {error:json(403,'La cuenta no tiene acceso activo al consultorio.',headersFor(request,env))}
 return {clinic}
}

export default {
 async fetch(request,env){
  const headers=headersFor(request,env)
  const origin=request.headers.get('Origin')
  if(origin&&!allowedOrigins(env).has(origin))return json(403,'Origen no permitido.',headers)
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers})
  if(new URL(request.url).pathname!=='/study')return json(404,'Ruta inexistente.',headers)
  if(request.method!=='GET'&&request.method!=='PUT')return json(405,'Método no permitido.',headers)
  if(!env.STUDIES)return json(503,'El bucket R2 no está configurado.',headers)

  const access=await activeClinic(request,env)
  if(access.error)return access.error
  const key=request.headers.get('X-Object-Key')||''
  const match=key.match(OBJECT_KEY)
  if(!match)return json(400,'Identificador de archivo inválido.',headers)
  if(match[1].toLowerCase()!==access.clinic.toLowerCase())return json(403,'El archivo pertenece a otro consultorio.',headers)

  if(request.method==='PUT'){
   const contentType=(request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()
   if(!ALLOWED_TYPES.has(contentType))return json(415,'Formato de archivo no permitido.',headers)
   const length=Number(request.headers.get('Content-Length')||0)
   if(length>MAX_FILE_SIZE)return json(413,'El archivo supera el límite de 4 MB.',headers)
   const bytes=await request.arrayBuffer()
   if(bytes.byteLength>MAX_FILE_SIZE)return json(413,'El archivo supera el límite de 4 MB.',headers)
   try{
    await env.STUDIES.put(key,bytes,{httpMetadata:{contentType}})
   }catch{
    return json(502,'No se pudo guardar el estudio en R2.',headers)
   }
   return new Response(null,{status:204,headers})
  }

  let object
  try{object=await env.STUDIES.get(key)}catch{return json(502,'No se pudo leer el estudio desde R2.',headers)}
  if(!object)return json(404,'No se encontró el archivo.',headers)
  object.writeHttpMetadata(headers)
  headers.set('Cache-Control','private, no-store')
  if(object.httpEtag)headers.set('ETag',object.httpEtag)
  return new Response(object.body,{headers})
 },
}
