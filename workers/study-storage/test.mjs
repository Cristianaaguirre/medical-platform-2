import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './src/index.js'

const clinic='11111111-1111-4111-8111-111111111111'
const file='22222222-2222-4222-8222-222222222222'
const key=`${clinic}/${file}`

function environment(){
 const objects=new Map()
 return {
  objects,
  env:{
   SUPABASE_URL:'https://example.supabase.co',
   SUPABASE_ANON_KEY:'public-test-key',
   ALLOWED_ORIGINS:'https://app.example.test',
   STUDIES:{
    async put(name,bytes,options){objects.set(name,{bytes:new Uint8Array(bytes),options})},
    async get(name){
     const stored=objects.get(name)
     if(!stored)return null
     return {
      body:new Blob([stored.bytes]).stream(),
      httpEtag:'"test-etag"',
      writeHttpMetadata(headers){headers.set('Content-Type',stored.options.httpMetadata.contentType)},
     }
    },
   },
  },
 }
}

function request(method,objectKey=key,token='active',body,contentType='image/jpeg',origin='https://app.example.test'){
 const headers={Origin:origin}
 if(token)headers.Authorization='Bearer '+token
 if(objectKey)headers['X-Object-Key']=objectKey
 if(body)headers['Content-Type']=contentType
 return new Request('https://storage.example.test/study',{method,headers,body})
}

test('only an active Supabase profile may upload and download its clinic objects',async t=>{
 const originalFetch=globalThis.fetch
 const fixture=environment()
 t.after(()=>{globalThis.fetch=originalFetch})
 globalThis.fetch=async(url,options)=>{
  assert.equal(String(url),'https://example.supabase.co/rest/v1/rpc/gm12_topic')
  assert.equal(options.headers.apikey,'public-test-key')
  if(options.headers.Authorization==='Bearer active')return Response.json('gm12:'+clinic)
  return Response.json(null)
 }

 const denied=await worker.fetch(request('PUT',key,'revoked',new Blob(['secret'])),fixture.env)
 assert.equal(denied.status,403)
 assert.equal(fixture.objects.size,0)

 const uploaded=await worker.fetch(request('PUT',key,'active',new Blob(['image'])),fixture.env)
 assert.equal(uploaded.status,204)
 assert.equal(fixture.objects.size,1)

 const downloaded=await worker.fetch(request('GET',key,'active'),fixture.env)
 assert.equal(downloaded.status,200)
 assert.equal(await downloaded.text(),'image')
 assert.equal(downloaded.headers.get('Cache-Control'),'private, no-store')

 const revoked=await worker.fetch(request('GET',key,'revoked'),fixture.env)
 assert.equal(revoked.status,403)
})

test('rejects cross-clinic keys, oversized files, invalid MIME types, and unknown origins',async t=>{
 const originalFetch=globalThis.fetch
 t.after(()=>{globalThis.fetch=originalFetch})
 const fixture=environment()
 globalThis.fetch=async()=>Response.json('gm12:'+clinic)
 const otherClinic='33333333-3333-4333-8333-333333333333'

 assert.equal((await worker.fetch(request('GET',`${otherClinic}/${file}`),fixture.env)).status,403)
 assert.equal((await worker.fetch(request('PUT',key,'active',new Blob([new Uint8Array(4*1024*1024+1)])),fixture.env)).status,413)
 assert.equal((await worker.fetch(request('PUT',key,'active',new Blob(['not allowed']),'application/octet-stream'),fixture.env)).status,415)
 assert.equal((await worker.fetch(request('GET',key,'active',undefined,'image/jpeg','https://attacker.example'),fixture.env)).status,403)
 assert.equal(fixture.objects.size,0)
})
