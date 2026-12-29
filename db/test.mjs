import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const run=s=>db.exec(s)
const admin='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002'
const as=id=>run("set test.uid='"+id+"'")
const save=(...xs)=>db.query('select gm12_save($1)',[JSON.stringify(xs)])
try{
await run(`create role anon;create role authenticated;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values('${admin}','a@example.org',now()),('${other}','b@example.org',now());
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create schema realtime; create table realtime.messages(extension text);
create function realtime.topic() returns text language sql as $$select ''::text$$;
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$begin return; end$$;
create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);`)
await run(readFileSync(new URL('activar_12.sql',import.meta.url),'utf8').trim())
await run(readFileSync(new URL('actualizar_1_2_2.sql',import.meta.url),'utf8'))
await run(readFileSync(new URL('actualizar_1_2_4.sql',import.meta.url),'utf8').trim())
const clinic=(await db.query('select id from gm12.clinics')).rows[0].id
await as(admin)
const token=(await db.query('select code from gm12.clinics')).rows[0].code
await run("set role authenticated;select gm12_activate('"+token+"','Ana')")
await assert.rejects(run('select * from gm12.records'))
await as(other)
await assert.rejects(run("select gm12_activate('"+token+"','Otra')"),/Código/)
await assert.rejects(run('select gm12_read()'),/sin acceso/)
await as(admin)
await save({kind:'users',body:{username:'b@example.org',name:'B',active:true,role:'secretaria'}})
await as(other)
await assert.rejects(save({kind:'permissions',id:'secretaria',body:{manageUsers:true}}),/administración/)
const p={kind:'patients',id:'p',revision:0,body:{id:'p',recordNumber:'1',medications:[],antecedents:{familiares:'',patologicos:'',quirurgicos:'',alergias:'',otros:''}}}
await save(p)
await assert.rejects(save(p),/Conflicto/)
const c={kind:'consultations',id:'con-test',revision:0,body:{id:'con-test',patientId:'p',date:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date()),title:'Control clínico ambulatorio',vitals:{},evolution:'',status:'open'}}
for(const field of ['pulse','temperature']){
  await assert.rejects(save({...c,body:{...c.body,vitals:{[field]:'1'}}}),/retiradas/)
}
c.body.vitals={weight:'60',height:'165',bloodPressure:'120/80'}
await save(c)
const can=async(group,writing=true,tenant=clinic)=>(await db.query('select gm12_preview_allowed($1,$2) as ok',['gm12:'+tenant+':con-test:'+group,writing])).rows[0].ok
assert.equal(await can('vitals'),true)
assert.equal(await can('evolution'),false)
assert.equal(await can('evolution',false),true)
assert.equal(await can('vitals',false,admin),false)
assert.equal(await can('vitals:other'),false)
Object.assign(c.body,{createdById:other,createdByName:'B',evolution:'texto'})
c.revision=1
await assert.rejects(save(c),/evolución/)
c.body.evolution=''
c.body.status='closed'
await assert.rejects(save(c),/cierre/)
await as(admin)
assert.equal(await can('evolution'),true)
await save(c)
assert.equal(await can('evolution',false),false)
console.log('OK: Realtime por rol, consultorio y estado')
c.revision++
await assert.rejects(save(c),/editable/)
await run('select gm12_read();reset role')
assert.equal((await db.query('select * from gm12.consultation_versions')).rows.length,1)
await run("insert into gm12.records(clinic,kind,id,body,editor) select '"+clinic+"','patients','mock-'||i,jsonb_build_object('id','mock-'||i,'notes',repeat('abcd',250)),'"+admin+"' from generate_series(1,500) i;set role authenticated")
const delta=async(seq=null,c=clinic)=>(await db.query('select gm12_delta($1,$2) as d',[seq,c])).rows[0].d
const full=await delta()
assert.equal(full.rows.length,502)
await assert.rejects(delta(full.cursor,admin),/sin acceso/)
assert.equal((await delta(full.cursor)).rows.length,0)
const alert={kind:'attentionItems',id:'att',revision:0,body:{id:'att',patientId:'p'}}
await save(alert)
const one=await delta(full.cursor)
assert.equal(one.rows.length,1)
console.log('JSON bytes full / one change:',Buffer.byteLength(JSON.stringify(full)),Buffer.byteLength(JSON.stringify(one)))
await save({...alert,body:null,revision:1})
assert.deepEqual((await delta(one.cursor)).removed,[['attentionItems','att']])
await run('reset role')
const migration=readFileSync(new URL('actualizar_1_2_1.sql',import.meta.url),'utf8').trim()
const versions=async()=> (await db.query('select * from gm12.consultation_versions')).rows
const previous=await versions()
await run(`drop trigger guard_retired_vitals on gm12.records;
insert into gm12.records(clinic,kind,id,body,editor)
select clinic,'consultations','legacy','{"vitals":{"pulse":"70","temperature":"37"},"status":"open"}',id from gm12.profiles limit 1;`)
await run(migration)
await run(migration)
await run(`update gm12.records set body=jsonb_set(body,'{vitals,weight}','"63"') where id='legacy'`)
await assert.rejects(run(`update gm12.records set body=body #- '{vitals,pulse}' where id='legacy'`),/retiradas/)
assert.deepEqual((await db.query("select body from gm12.records where id='legacy'")).rows[0].body.vitals,{pulse:'70',temperature:'37',weight:'63'})
assert.deepEqual(await versions(),previous)
console.log('OK: migración 1.2.1, signos históricos y versiones intactos')
console.log('OK: activación, aislamiento, permisos, revisión, cierre y versión')
}catch(e){console.error(e.message,e.where,e.position);process.exitCode=1}
await db.close()
