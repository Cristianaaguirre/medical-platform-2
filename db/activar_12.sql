-- Ejecutar una vez en SQL Editor. Guardar el código devuelto en privado.
begin;
create schema gm12;
revoke all on schema gm12 from public,anon,authenticated;
create table gm12.clinics(id uuid primary key default gen_random_uuid(), code uuid unique default gen_random_uuid());
create table gm12.profiles(id uuid primary key references auth.users, clinic uuid not null references gm12.clinics,
 name text not null, role text not null check(role in ('medica','secretaria')), license text, active boolean not null);
create table gm12.permissions(clinic uuid references gm12.clinics,role text,body jsonb not null,primary key(clinic,role));
create table gm12.records(clinic uuid references gm12.clinics,kind text,id text,body jsonb not null,
 revision bigint not null default 1, editor uuid not null, changed timestamptz default now(),primary key(clinic,kind,id));
create unique index unique_record on gm12.records(clinic,(body->>'recordNumber')) where kind='patients';
create unique index one_consult on gm12.records(clinic,(body->>'appointmentId')) where kind='consultations' and body->>'status'='open';
create table gm12.consultation_versions(clinic uuid,id text,version int,body jsonb,author uuid,created timestamptz default now(),primary key(clinic,id,version));
alter table gm12.clinics enable row level security;
alter table gm12.profiles enable row level security;
alter table gm12.permissions enable row level security;
alter table gm12.records enable row level security;
alter table gm12.consultation_versions enable row level security;
insert into gm12.clinics default values;
insert into gm12.permissions select id, r, jsonb_build_object('manageAgenda',true,'editVitals',true,'editEvolution',r='medica','manageUsers',r='medica','finalizeConsultation',r='medica') from gm12.clinics cross join unnest(array['medica','secretaria']) r;

create function public.gm12_topic() returns text language sql stable security definer set search_path='' as $$
 select 'gm12:'||clinic from gm12.profiles where id=auth.uid() and active
$$;
create policy gm12_read on realtime.messages for select to authenticated using
 (extension in ('presence','broadcast') and realtime.topic()=public.gm12_topic());
create policy gm12_track on realtime.messages for insert to authenticated with check
 (extension='presence' and realtime.topic()=public.gm12_topic());

create function public.gm12_activate(token uuid, display_name text) returns void language plpgsql security definer set search_path='' as $$
declare c uuid;
begin
 if not exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Confirmá tu correo'; end if;
 update gm12.clinics set code=null where code=token returning id into c;
 if c is null then raise exception 'Código inválido o ya utilizado'; end if;
 insert into gm12.profiles values(auth.uid(),c,display_name,'medica','',true);
end $$;

create function public.gm12_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid;
begin
 select clinic into c from gm12.profiles where id=auth.uid() and active;
 if c is null then raise exception 'Cuenta sin acceso. Pedí al administrador que vincule tu correo.'; end if;
 return jsonb_build_object('clinic',c,'users',(select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'username',u.email,'license',p.license,'role',p.role,'active',p.active)) from gm12.profiles p join auth.users u using(id) where p.clinic=c),
 'permissions',(select jsonb_object_agg(role,body) from gm12.permissions where clinic=c),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'body',body,'revision',revision) order by changed desc) from gm12.records where clinic=c),'[]'));
end $$;

create function public.gm12_save(changes jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me gm12.profiles; rights jsonb; x jsonb; k text; i text; b jsonb; oldb jsonb; rev bigint; uid uuid; c uuid;
begin
 select * into me from gm12.profiles where id=auth.uid() and active for share;
 if me.id is null then raise exception 'Cuenta sin acceso'; end if;
 c:=me.clinic;
 select body into strict rights from gm12.permissions where clinic=c and role=me.role for share;
 for x in select value from jsonb_array_elements(changes) loop
 k:=x->>'kind'; i:=x->>'id'; b:=x->'body';
 if k in ('users','permissions') then
   if not (rights @> '{"manageUsers":true}') then raise exception 'Sin permiso de administración'; end if;
   if k='users' then
     select id into uid from auth.users where lower(email)=lower(b->>'username') and email_confirmed_at is not null;
     if uid is null then raise exception 'El usuario debe registrarse y confirmar su correo primero'; end if;
     if uid=me.id then raise exception 'No podés modificar tu propio acceso'; end if;
     insert into gm12.profiles values(uid,c,b->>'name',b->>'role',b->>'license',(b->>'active')::boolean)
       on conflict(id) do update set name=excluded.name, role=excluded.role,license=excluded.license,active=excluded.active where gm12.profiles.clinic=c;
     if not found then raise exception 'Cuenta no disponible'; end if;
   else
     if i=me.role and not (b @> '{"manageUsers":true}') then raise exception 'Conservá tu permiso de administración'; end if;
     update gm12.permissions set body=b where clinic=c and role=i and body=x->'before';
     if not found then raise exception 'Permisos modificados en otro equipo'; end if;
   end if;
   continue;
 end if;
 select body,revision into oldb,rev from gm12.records where clinic=c and kind=k and id=i for update;
 if coalesce(rev,0) is distinct from (x->>'revision')::bigint then raise exception 'Conflicto de revisión'; end if;
 if k='attentionItems' and b='null' then
   delete from gm12.records where clinic=c and kind=k and id=i;
   continue;
 end if;
 if i is null or (b->>'id') is distinct from i then raise exception 'Registro inválido'; end if;
 if k='appointments' then
   if not (rights @> '{"manageAgenda":true}') and (rights @> '{"finalizeConsultation":true}' and (b-'status')=(oldb-'status') and b->>'status'='Atendido') is not true then raise exception 'Sin permiso de agenda'; end if;
   if coalesce(b->>'status','') not in ('Programado','Confirmado','En espera','Atendido','Finalizado','Ausente') then raise exception 'Estado inválido'; end if;
 elsif k='patients' then
   if not (rights @> '{"manageAgenda":true}' or rights @> '{"editEvolution":true}') then raise exception 'Sin permiso de pacientes'; end if;
   if not (rights @> '{"editEvolution":true}') and (b->'medications' is distinct from coalesce(oldb->'medications','[]') or b->'antecedents' is distinct from coalesce(oldb->'antecedents','{"familiares":"","patologicos":"","quirurgicos":"","alergias":"","otros":""}')) then raise exception 'Sin permiso clínico'; end if;
 elsif k='consultations' then
   if coalesce(b->>'status','') not in ('open','closed') or oldb->>'status'='closed' or
      (b->>'date') is distinct from to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYY-MM-DD') then raise exception 'Consulta no editable'; end if;
   if oldb is null then
     if not (rights @> '{"editVitals":true}' or rights @> '{"editEvolution":true}') then raise exception 'Sin permiso de consulta'; end if;
     b:=b||jsonb_build_object('createdById',me.id,'createdByName',me.name);
   elsif (oldb-array['vitals','evolution','title','updatedAt','updatedByName','status','finalizedById','finalizedByName','finalizedAt']) is distinct from (b-array['vitals','evolution','title','updatedAt','updatedByName','status','finalizedById','finalizedByName','finalizedAt']) then raise exception 'Identidad de consulta inválida';
   end if;
   if not (rights @> '{"editVitals":true}') and b->'vitals' is distinct from coalesce(oldb->'vitals','{"weight":"","height":"","bloodPressure":""}') then raise exception 'Sin permiso de signos vitales'; end if;
   if not (rights @> '{"editEvolution":true}') and ((b->>'evolution') is distinct from coalesce(oldb->>'evolution','') or (b->>'title') is distinct from coalesce(oldb->>'title','Control clínico ambulatorio')) then raise exception 'Sin permiso de evolución'; end if;
   b:=(b-array['finalizedById','finalizedByName','finalizedAt'])||jsonb_build_object('updatedByName',me.name);
   if b->>'status'='closed' then
     if not (rights @> '{"finalizeConsultation":true}') then raise exception 'Sin permiso de cierre'; end if;
     b:=b||jsonb_build_object('finalizedById',me.id,'finalizedByName',me.name,'finalizedAt',now());
     insert into gm12.consultation_versions(clinic,id,version,body,author) values(c,i,1,b,me.id);
   end if;
 elsif k is distinct from 'attentionItems' then raise exception 'Tipo inválido';
 end if;
 if k in ('appointments','consultations','attentionItems') and not exists(select from gm12.records where clinic=c and kind='patients' and id=b->>'patientId') then raise exception 'Paciente inexistente'; end if;
 if rev is null then insert into gm12.records(clinic,kind,id,body,editor) values(c,k,i,b,me.id);
 else update gm12.records set body=b,revision=rev+1,editor=me.id,changed=now() where clinic=c and kind=k and id=i; end if;
 end loop;
 perform realtime.send('{}'::jsonb,'refresh','gm12:'||c,true);
end $$;
revoke all on function public.gm12_activate(uuid,text),public.gm12_read(),public.gm12_save(jsonb),public.gm12_topic() from public,anon;
grant execute on function public.gm12_activate(uuid,text),public.gm12_read(),public.gm12_save(jsonb),public.gm12_topic() to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gm12-studies','gm12-studies',false,4194304,array['application/pdf','image/png','image/jpeg','text/plain']);
create policy gm12_download on storage.objects for select to authenticated using
 (bucket_id='gm12-studies' and 'gm12:'||split_part(name,'/',1)=public.gm12_topic());
create policy gm12_upload on storage.objects for insert to authenticated with check
 (bucket_id='gm12-studies' and 'gm12:'||split_part(name,'/',1)=public.gm12_topic());
-- No altera registros existentes ni versiones firmadas.
create or replace function gm12.guard_retired_vitals()
returns trigger language plpgsql set search_path = '' as $$
declare
  previous jsonb;
  field text;
begin
  if tg_op = 'UPDATE' then previous := old.body; end if;
  foreach field in array array['pulse','temperature'] loop
    if (new.body->'vitals'->field) is distinct from (previous->'vitals'->field) then
      raise exception 'Temperatura y frecuencia cardíaca retiradas. Actualizá la aplicación a 1.2.1 y revisá los cambios pendientes.';
    end if;
  end loop;
  return new;
end $$;
create or replace trigger guard_retired_vitals
before insert or update of body on gm12.records
for each row when (new.kind = 'consultations')
execute function gm12.guard_retired_vitals();
create or replace function public.gm12_preview_allowed(topic_name text, writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from gm12.profiles p
    join gm12.permissions perm on perm.clinic=p.clinic and perm.role=p.role
    join gm12.records r on r.clinic=p.clinic and r.kind='consultations'
      and r.id=split_part(topic_name,':',3)
    where p.id=auth.uid() and p.active and r.body->>'status'='open'
      and split_part(topic_name,':',3) ~ '^con-[a-zA-Z0-9-]+$'
      and (
        (topic_name='gm12:'||p.clinic||':'||r.id||':vitals'
          and (not writing or perm.body @> '{"editVitals":true}'))
        or
        (topic_name='gm12:'||p.clinic||':'||r.id||':evolution'
          and (not writing or perm.body @> '{"editEvolution":true}'))
      )
  )
$$;
revoke all on function public.gm12_preview_allowed(text,boolean) from public,anon;
grant execute on function public.gm12_preview_allowed(text,boolean) to authenticated;
drop policy if exists gm12_preview_receive on realtime.messages;
drop policy if exists gm12_preview_send on realtime.messages;
create policy gm12_preview_receive on realtime.messages for select to authenticated
  using (extension='broadcast' and public.gm12_preview_allowed(realtime.topic(),false));
create policy gm12_preview_send on realtime.messages for insert to authenticated
  with check (extension='broadcast' and public.gm12_preview_allowed(realtime.topic(),true));

alter table gm12.clinics add column if not exists sync_seq bigint not null default 0;
create table if not exists gm12.sync_keys(
 clinic uuid references gm12.clinics on delete cascade, kind text, id text,
 seq bigint not null, primary key(clinic,kind,id));
alter table gm12.sync_keys enable row level security;
create index if not exists gm12_sync_seq on gm12.sync_keys(clinic,seq);

-- Serialize cursor allocation per clinic in the same transaction as the write.
create or replace function gm12.mark_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare item gm12.records; n bigint;
begin
 if tg_op='DELETE' then item:=old; else item:=new; end if;
 update gm12.clinics set sync_seq=sync_seq+1 where id=item.clinic returning sync_seq into n;
 insert into gm12.sync_keys values(item.clinic,item.kind,item.id,n)
 on conflict(clinic,kind,id) do update set seq=excluded.seq;
 return null;
end $$;
create or replace trigger gm12_changed after insert or update or delete on gm12.records
for each row execute function gm12.mark_changed();

create or replace function public.gm12_delta(since_seq bigint, expected_clinic uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; n bigint; result jsonb;
begin
 select p.clinic,k.sync_seq into c,n from gm12.profiles p join gm12.clinics k on k.id=p.clinic
 where p.id=auth.uid() and p.active;
 if c is null then raise exception 'Cuenta sin acceso'; end if;
 if expected_clinic is not null and expected_clinic<>c then raise exception 'Cuenta sin acceso al consultorio anterior'; end if;
 if expected_clinic is null or since_seq is null or since_seq<0 or since_seq>n then
   return public.gm12_read() || jsonb_build_object('cursor',n::text,'full',true);
 end if;
 select jsonb_build_object('clinic',c,'cursor',n::text,
 'rows',coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'body',r.body,'revision',r.revision)
 order by s.seq desc) filter(where r.id is not null),'[]'),
 'removed',coalesce(jsonb_agg(jsonb_build_array(s.kind,s.id)) filter(where r.id is null),'[]'))
 into result from gm12.sync_keys s left join gm12.records r using(clinic,kind,id)
 where s.clinic=c and s.seq>since_seq;
 return result || jsonb_build_object(
 'users',(select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'username',u.email,'license',p.license,'role',p.role,'active',p.active)) from gm12.profiles p join auth.users u using(id) where p.clinic=c),
 'permissions',(select jsonb_object_agg(role,body) from gm12.permissions where clinic=c));
end $$;
revoke all on function public.gm12_delta(bigint,uuid) from public,anon;
grant execute on function public.gm12_delta(bigint,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
select code as codigo_unico_de_activacion from gm12.clinics where code is not null;
