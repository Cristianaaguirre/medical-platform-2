-- Aplicar una vez sobre 1.2.1. Solo agrega permisos para canales privados.
begin;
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
commit;
