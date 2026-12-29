// Run after npm run build with playwright-core and Edge. All network calls intercepted.
const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict')
const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date())
const permissions={manageAgenda:true,editVitals:true,editEvolution:true,finalizeConsultation:true,manageUsers:true}
const patient={id:'p',name:'Paciente ficticio',initials:'PF',coverages:[],notes:[],studies:[],medications:[],antecedents:{},birthDate:'01/01/1990'}
const appointment={id:'a',patientId:'p',date,status:'En espera',time:'10:30',consultationId:'con-test'}
const consult={id:'con-test',patientId:'p',appointmentId:'a',title:'Prueba',date,status:'open',vitals:{bloodPressure:'',weight:'',height:''},evolution:''}
const state={clinic:'demo',permissions:{medica:permissions,secretaria:{...permissions,editEvolution:false,finalizeConsultation:false,manageUsers:false}},
 users:['medica','secretaria'].map(role=>({role,name:role,id:role,active:true})),
 rows:[patient,appointment,consult].map((body,i)=>({body,kind:['patients','appointments','consultations'][i],revision:1}))}
let cursor=0, broadcasts=0, fullReads=0, r2Downloads=0, cachedOpenCalls=0, nativeOpenCalls=0
const sockets=new Map()
const r2Objects=new Map()
function event(ws,topic,name,payload){
 const ref=sockets.get(ws)?.topics.get(topic)
 if(ref)ws.send(JSON.stringify([ref,null,topic,name,payload]))
}
const main='realtime:gm12:demo'
function refresh(){for(const ws of sockets.keys())event(ws,main,'broadcast',{type:'broadcast',event:'refresh',payload:{}})}
function join(ws,id){
 const info={topics:new Map(),id}
 sockets.set(ws,info)
 ws.onClose(()=>sockets.delete(ws))
 ws.onMessage(raw=>{
  if(Buffer.isBuffer(raw)){
   broadcasts++
   const offset=7+raw[1]+raw[2],topic=raw.toString('utf8',offset,offset+raw[3])
   const payload=JSON.parse(raw.subarray(offset+raw[3]+raw[4]+raw[5]).toString())
   assert.ok(topic.startsWith(main+':con-test:'))
   for(const peer of sockets.keys())if(peer!==ws)event(peer,topic,'broadcast',{type:'broadcast',event:'draft',payload})
   return
  }
  const [jr,r,t,e,p]=JSON.parse(raw)
  if(e==='phx_join'){assert.equal(p.config.private,true);info.topics.set(t,jr)}
  if(e==='phx_leave')info.topics.delete(t)
  ws.send(JSON.stringify([jr,r,t,'phx_reply',{status:'ok',response:{}}]))
  if(e==='presence'){
   info.meta=p.payload
   const members=Object.fromEntries([...sockets.values()].filter(v=>v.meta).map(v=>[v.id,{metas:[{...v.meta,phx_ref:v.id+v.meta.room}]}]))
   for(const peer of sockets.keys())event(peer,t,'presence_state',members)
  }
 })
}
async function session(b,id,home=false){
 const p=await b.newPage()
 p.setDefaultTimeout(8500)
 if(process.env.TEST_OFFLINE||process.env.TEST_STUDY_CACHE){
  let row=null
  const cachedStudies=new Set()
  await p.exposeFunction('mockIPC',(name,args)=>{
    if(name==='cache_read')return row
    if(name==='cache_write'){
      assert.equal(args.rev,row?.[0]??0)
      row=[args.rev+1,args.snapshot??row[1],args.queue]
    }
    if(name==='open_cached_study'){
      cachedOpenCalls++
      return cachedStudies.has(args.cacheKey)
    }
    if(name==='open_study_native'){
      nativeOpenCalls++
      cachedStudies.add(args.cacheKey)
    }
  })
  await p.addInitScript(()=>{
    window.__TAURI_INTERNALS__={invoke:(n,a)=>window.mockIPC(n,a),transformCallback:()=>1,metadata:{currentWindow:{label:'main'}}}
  })
 }
 p.on('pageerror',e=>console.error(e.message))
 p.on('dialog',async d=>{console.log(d.message());await d.dismiss()})
 await p.routeWebSocket('**/*',ws=>join(ws,id))
 await p.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(u.hostname==='r2-worker.test'&&u.pathname==='/study'){
   const origin=req.headers().origin||'*'
   const corsHeaders={
    'Access-Control-Allow-Origin':origin,
    'Access-Control-Allow-Methods':'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Object-Key',
   }
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:corsHeaders})
   assert.ok(req.headers().authorization?.startsWith('Bearer '))
   const key=req.headers()['x-object-key']
   if(req.method()==='PUT'){
    r2Objects.set(key,req.postDataBuffer())
    return route.fulfill({status:204,headers:corsHeaders})
   }
   r2Downloads++
   const file=r2Objects.get(key)
   return file
    ?route.fulfill({status:200,body:file,headers:{...corsHeaders,'Content-Type':'application/pdf'}})
    :route.fulfill({status:404,json:{error:'missing'},headers:corsHeaders})
  }
  if(u.hostname==='localhost'){
   const f='dist'+(u.pathname==='/'?'/index.html':u.pathname)
   return fs.existsSync(f)?route.fulfill({path:f}):route.abort()
  }
  if(u.pathname.endsWith('/token'))return route.fulfill({json:{user:{id},access_token:'fake',refresh_token:'fake',expires_in:3600,token_type:'bearer'}})
  if(u.pathname.endsWith('gm12_delta')){
   const seq=req.postDataJSON().since_seq
   if(seq===null)fullReads++
   const rows=state.rows.filter(row=>seq===null||row.seq>Number(seq))
   return route.fulfill({json:{...state,rows,cursor:String(cursor),full:seq===null,removed:[]}})
  }
  if(u.pathname.endsWith('gm12_read'))return route.fulfill({json:state})
  if(u.pathname.endsWith('gm12_save')){
   for(const x of req.postDataJSON().changes){
    let row=state.rows.find(y=>y.kind===x.kind&&y.body.id===x.id)
    if(!row&&x.revision===0){row={kind:x.kind,revision:0};state.rows.push(row)}
    if(x.revision!==row.revision)return route.fulfill({status:400,json:{message:'Conflicto de revisión'}})
    row.body=x.body;row.revision++;row.seq=++cursor
   }
   refresh()
   return route.fulfill({status:204})
  }
  return route.abort()
 })
 await p.goto('http://localhost/')
 await p.locator('[name=email]').fill(id+'@example.org')
 await p.locator('[name=password]').fill('ficticia')
 await p.getByText('Ingresar',{exact:true}).click()
 if(home){await p.getByText('Iniciar consulta').waitFor();return p}
 await p.getByText('Abrir borrador').click()
 await p.getByText('En vivo',{exact:true}).waitFor()
 return p
}
;(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
 if(process.env.TEST_OFFLINE){
   const a=await session(b,'medica')
   await a.context().setOffline(true)
   await a.locator('textarea[rows="13"]').fill('Edición sin red')
   await a.waitForTimeout(500)
   assert.equal(await a.evaluate(()=>localStorage.getItem('gm12:demo:medica')),null)
   await a.reload()
   await a.getByText('Ingresar sin conexión',{exact:true}).click()
   await a.locator('[name=email]').fill('medica@example.org')
   await a.locator('[name=password]').fill('incorrecta')
   await a.getByText('Ingresar sin conexión',{exact:true}).click()
   await a.getByText('Contraseña incorrecta.').waitFor()
   await a.locator('[name=password]').fill('ficticia')
   await a.getByText('Ingresar sin conexión',{exact:true}).click()
   await a.getByText('Abrir borrador').click()
   assert.equal(await a.locator('textarea[rows="13"]').inputValue(),'Edición sin red')
   assert.ok(await a.getByText('Finalizar consulta',{exact:true}).isDisabled())
   assert.equal(state.rows[2].body.evolution,'')
   await a.context().setOffline(false)
   await a.waitForTimeout(2500)
   assert.equal(state.rows[2].body.evolution,'Edición sin red')
   assert.equal(fullReads,1)
   console.log('OK: desconexión, reinicio, acceso, recuperación y sincronización incremental')
   return
 }
 if(process.env.TEST_HOME){
   state.rows.pop()
   appointment.status=process.env.TEST_HOME
   delete appointment.consultationId
   const pages=await Promise.all(['medica','secretaria'].map(id=>session(b,id,true)))
   await pages[0].waitForTimeout(400)
   await Promise.all(pages.map(p=>p.getByText('Iniciar consulta').click()))
   await Promise.all(pages.map(p=>p.getByText('Médica y Secretaría en línea').waitFor()))
   assert.equal(state.rows.length,3)
   assert.equal(state.rows[1].body.consultationId,state.rows[2].body.id)
   assert.equal(state.rows[1].body.status,'En espera')
   console.log('OK: inicio simultáneo, borrador único',process.env.TEST_HOME)
   return
 }
 if(process.env.TEST_STUDY_CACHE){
   const path='00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002'
   const study={id:'s-local-cache-test',title:'Estudio local',category:'Documento',date,summary:'Prueba',fileName:'cache-test.pdf',fileType:'application/pdf',path,storageProvider:'r2',uploadedBy:'Prueba'}
   patient.studies=[study]
   r2Objects.set(path,Buffer.from('%PDF-1.4\nlocal cache test\n%%EOF'))
   const p=await session(b,'medica')
   await p.getByRole('button',{name:'Volver',exact:true}).click()
   await p.getByRole('button',{name:'Estudios',exact:true}).click()
   const open=p.getByRole('button',{name:'Abrir en sistema'})
   const firstDownload=p.waitForResponse(response=>response.url().endsWith('/study')&&response.request().method()==='GET')
   await open.click()
   await firstDownload
   for(let i=0;i<20&&nativeOpenCalls===0;i++)await p.waitForTimeout(50)
   assert.equal(r2Downloads,1)
   assert.equal(nativeOpenCalls,1)
   await open.click()
   await p.waitForTimeout(200)
   assert.equal(cachedOpenCalls,2)
   assert.equal(nativeOpenCalls,1)
   assert.equal(r2Downloads,1)
   console.log('OK: descarga una vez; las aperturas siguientes usan la copia local')
   return
 }
 if(process.env.TEST_IMAGE_COMPRESSION){
   const p=await session(b,'medica')
   await p.getByRole('button',{name:'Volver',exact:true}).click()
   await p.getByRole('button',{name:'Estudios',exact:true}).click()
   await p.getByRole('button',{name:'Cargar estudio'}).click()
   await p.getByPlaceholder('Ej. Ecografía abdominal').fill('JPG de prueba')
   const image=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=1200;canvas.height=900
    const context=canvas.getContext('2d')
    const gradient=context.createLinearGradient(0,0,canvas.width,canvas.height)
    gradient.addColorStop(0,'#263f66');gradient.addColorStop(1,'#e8c8a4')
    context.fillStyle=gradient;context.fillRect(0,0,canvas.width,canvas.height)
    context.fillStyle='#fff';context.font='bold 72px sans-serif'
    for(let i=0;i<100;i++)context.fillText('Imagen clínica de prueba '+i,20,(i*89)%canvas.height)
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.99))
    return {bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),width:canvas.width,height:canvas.height}
   })
   await p.locator('input[type=file]').setInputFiles({name:'prueba.jpg',mimeType:'image/jpeg',buffer:Buffer.from(image.bytes)})
   const optimized=p.getByRole('button',{name:'Usar versión optimizada'})
   await optimized.waitFor()
   const sizes=await p.locator('.study-image-choice p').allInnerTexts()
   assert.ok(sizes.every(text=>text.includes(`${image.width} × ${image.height} px`)))
   await optimized.click()
   await p.getByRole('button',{name:'Guardar en ficha'}).click()
   await p.waitForTimeout(300)
   const pending=await p.evaluate(()=>JSON.parse(localStorage.getItem('gm12:demo:medica')||'[]'))
   const patientChange=pending.find(change=>change.kind==='patients'&&change.id==='p')
   assert.ok(patientChange)
   const attached=patientChange.body.studies[0].fileDataUrl
   const uploaded=Buffer.from(attached.split(',')[1],'base64')
   assert.ok(uploaded.length<image.bytes.length)
   await p.getByRole('button',{name:'Cargar estudio'}).click()
   await p.getByPlaceholder('Ej. Ecografía abdominal').fill('PNG original de prueba')
   const png=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=128;canvas.height=96
    const context=canvas.getContext('2d')
    context.fillStyle='#274866';context.fillRect(0,0,128,96)
    context.fillStyle='#fff';context.fillRect(24,20,80,56)
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
   })
   await p.locator('input[type=file]').setInputFiles({name:'prueba.png',mimeType:'image/png',buffer:Buffer.from(png)})
   await p.getByText('Los PNG se conservan sin cambios para evitar alterar la imagen.').waitFor()
   assert.equal(await p.locator('.study-image-choice').count(),1)
   await p.getByRole('button',{name:'Guardar en ficha'}).click()
   await p.waitForTimeout(300)
   const pngData=await p.evaluate(()=>{
    const pending=JSON.parse(localStorage.getItem('gm12:demo:medica')||'[]')
    return pending.find(change=>change.kind==='patients'&&change.id==='p')?.body.studies.find(study=>study.title==='PNG original de prueba')?.fileDataUrl
   })
   assert.equal(pngData,'data:image/png;base64,'+Buffer.from(png).toString('base64'))
   console.log('OK: JPG elegido explícitamente reduce peso sin cambiar dimensiones; PNG conserva el original')
   return
 }
 if(process.env.TEST_R2_STORAGE){
   const p=await session(b,'medica')
   await p.getByRole('button',{name:'Volver',exact:true}).click()
   await p.getByRole('button',{name:'Estudios',exact:true}).click()
   await p.getByRole('button',{name:'Cargar estudio'}).click()
   await p.getByPlaceholder('Ej. Ecografía abdominal').fill('Archivo de prueba R2')
   const bytes=Buffer.from('%PDF-1.4\nR2 fake upload test\n%%EOF')
   await p.locator('input[type=file]').setInputFiles({name:'r2-test.pdf',mimeType:'application/pdf',buffer:bytes})
   await p.getByRole('button',{name:'Guardar en ficha'}).click()
   for(let i=0;i<30;i++){
    const saved=state.rows[0].body.studies?.find(study=>study.title==='Archivo de prueba R2'&&study.storageProvider==='r2')
    if(saved)break
    await p.waitForTimeout(100)
   }
   const study=state.rows[0].body.studies?.find(item=>item.title==='Archivo de prueba R2')
   assert.equal(study.storageProvider,'r2')
   assert.equal(study.fileDataUrl,undefined)
   assert.equal(r2Objects.get(study.path).toString(),bytes.toString())
   console.log('OK: la app sube nuevos estudios al Worker R2 y persiste solo su referencia')
   return
 }
 const a=await session(b,'medica')
 await a.locator('textarea[rows="13"]').fill('solo')
 await a.waitForTimeout(450)
 assert.equal(broadcasts,0)
 await a.locator('textarea[rows="13"]').fill('')
 const s=await session(b,'secretaria')
 assert.equal(fullReads,2)
 console.log('OK: solo editor, cero broadcasts')
 await a.getByText('Médica y Secretaría en línea').waitFor()
 const text=p=>p.locator('textarea[rows="13"]'),weight=p=>p.getByPlaceholder('63.1 kg')
 const close=p=>p.getByText('Finalizar consulta',{exact:true})
 assert.ok(await text(s).isDisabled())
 await Promise.all([weight(s).fill('62'),text(a).fill('Prueba clínica')])
 await a.waitForTimeout(550)
 assert.equal(await text(s).inputValue(),'Prueba clínica')
 assert.equal(await weight(a).inputValue(),'62')
 assert.equal(state.rows[2].revision,1)
 assert.ok(await close(a).isDisabled())
 assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem('gm12:demo:medica'))[0].body.vitals.weight),'')
 console.log('OK: presencia, vistas previas en ambos sentidos y cola aislada')
 await a.waitForTimeout(3100)
 assert.equal(state.rows[2].body.vitals.weight,'62')
 assert.equal(state.rows[2].body.evolution,'Prueba clínica')
 assert.equal(state.rows[2].revision,3)
 await Promise.all([weight(a).fill('71'),weight(s).fill('72')])
 await a.waitForTimeout(550)
 assert.equal(await weight(a).inputValue(),'71')
 assert.equal(await weight(s).inputValue(),'72')
 assert.ok(await close(a).isDisabled())
 await a.waitForTimeout(3000)
 const winner=state.rows[2].body.vitals.weight
 assert.ok(['71','72'].includes(winner))
 const loser=winner==='71'?s:a
 assert.equal(state.rows[2].revision,4)
 assert.notEqual(await weight(loser).inputValue(),winner)
 const pendingWeight=await weight(loser).inputValue()
 state.rows[2].body.vitals.height='170'
 state.rows[2].revision++
 state.rows[2].seq=++cursor
 await loser.getByText('Revisar pendientes',{exact:true}).click()
 await loser.getByText('Guardar mi versión',{exact:true}).waitFor()
 assert.equal(await loser.locator('.pending-review-field').count(),1)
 assert.equal(await loser.locator('.pending-review-field h3').innerText(),'Peso')
 assert.equal(await loser.locator('.pending-review-field').locator('pre').count(),0)
 assert.ok((await loser.locator('.pending-review-field').innerText()).includes(pendingWeight))
 await loser.getByText('Guardar mi versión',{exact:true}).click()
 await loser.waitForTimeout(500)
 assert.equal(state.rows[2].body.vitals.weight,pendingWeight)
 assert.equal(state.rows[2].body.vitals.height,'170')
 assert.equal(await weight(loser).inputValue(),pendingWeight)
 console.log('OK: guardar la versión pendiente conserva cambios remotos en otros campos')
 state.permissions.secretaria.editEvolution=true
 refresh()
 await a.waitForTimeout(600)
 assert.ok(await text(s).isEnabled())
 const initial=state.rows[2].body.evolution
 const combined='Inicio · '+initial+' · fin'
 await Promise.all([text(a).fill('Inicio · '+initial),text(s).fill(initial+' · fin')])
 await s.waitForTimeout(600)
 for(const page of [a,s]){
  assert.ok(await text(page).isEnabled())
  assert.equal(await text(page).inputValue(),combined)
 }
 assert.equal(await text(s).evaluate(el=>el.selectionStart),combined.length)
 assert.equal(state.rows[2].body.evolution,initial)
 await a.waitForTimeout(3000)
 assert.equal(state.rows[2].body.evolution,combined)
 console.log('OK: escritura simultánea en ambos extremos y cursor')
 await text(a).fill(combined+' hoy')
 await s.waitForTimeout(400)
 assert.equal(await text(s).inputValue(),combined+' hoy')
 assert.ok(await text(s).isEnabled())
 await text(s).press('Control+End')
 await text(s).press('!')
 await a.waitForTimeout(450)
 assert.equal(await text(a).inputValue(),combined+' hoy!')
 await a.waitForTimeout(3000)
 assert.equal(state.rows[2].body.evolution,combined+' hoy!')
 console.log('OK: continuar un borrador sin esperar el guardado')
 const prior=state.rows[2].body.evolution
 const first=prior+' Seguimiento en siete días. Paciente estable.'
 await text(a).fill(first)
 await a.getByText('Guardar',{exact:true}).click()
 await s.waitForTimeout(600)
 assert.equal(await text(s).inputValue(),first)
 await Promise.all([text(a).fill(first.replace('siete','dos')),text(s).fill(first.replace('siete','tres'))])
 await s.waitForTimeout(550)
 assert.ok(await text(s).isEnabled())
 assert.ok(await text(a).isEnabled())
 assert.ok(await close(a).isDisabled())
 await s.waitForTimeout(3000)
 const confirmed=state.rows[2].body.evolution
 assert.ok([first.replace('siete','dos'),first.replace('siete','tres')].includes(confirmed))
 const pending=confirmed.includes('dos días')?s:a
 assert.notEqual(await text(pending).inputValue(),confirmed)
 await pending.getByText('Revisar pendientes',{exact:true}).click()
 pending.removeAllListeners('dialog')
 pending.once('dialog',d=>d.accept())
 await pending.getByText('Descartar este cambio local').click()
 await pending.waitForTimeout(500)
 assert.equal(await text(pending).inputValue(),confirmed)
 console.log('OK: Guardar, texto compacto y revisión de cambios superpuestos')
 await close(a).click()
 await s.getByText('Finalizada',{exact:true}).first().waitFor()
 assert.ok(await weight(s).isDisabled())
 assert.equal(fullReads,2)
 assert.equal(state.rows[1].body.status,'Atendido')
 console.log('OK: guardado concurrente, agenda y cierre remoto')
 }finally{await b.close()}
})()
