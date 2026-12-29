begin;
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
