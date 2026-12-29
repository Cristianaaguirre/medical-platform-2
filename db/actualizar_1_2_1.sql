-- Aplicar después de sincronizar y actualizar todos los equipos.
begin;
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
commit;
