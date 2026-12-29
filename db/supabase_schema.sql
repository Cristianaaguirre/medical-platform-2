-- Gestión Médica — Esquema Supabase (PostgreSQL)
-- Alineado con la definición funcional final (sin tabla de versiones previas).

-- 1. Consultorios (multi-consultorio desde el día 1)
create table if not exists public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- 2. Perfiles de usuarios (vinculados a auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  username text not null unique,
  name text not null,
  initials text not null,
  role text not null check (role in ('medica', 'secretaria')),
  license text,
  active boolean not null default true,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  palette text not null default 'petroleo' check (palette in ('petroleo', 'morado', 'verde', 'rosa')),
  created_at timestamptz not null default now()
);

-- 3. Permisos editables por consultorio y rol
create table if not exists public.role_permissions (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  role text not null check (role in ('medica', 'secretaria')),
  manage_agenda boolean not null default true,
  edit_vitals boolean not null default true,
  edit_evolution boolean not null default true,
  finalize_consultation boolean not null default false,
  manage_users boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, role)
);

-- 4. Pacientes (con los 5 campos exactos de antecedentes)
create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  record_number text not null,
  name text not null,
  dni text not null,
  birth_date text,
  phones text,
  emergency_phone text,
  archived boolean not null default false,
  ant_familiares text not null default '',
  ant_patologicos text not null default '',
  ant_quirurgicos text not null default '',
  ant_alergias text not null default '',
  ant_otros text not null default '',
  last_consultation_date text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Coberturas médicas (múltiples por paciente: PAMI Cápita/Extracápita, Obra social, Particular)
create table if not exists public.patient_coverages (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  type text not null check (type in ('PAMI', 'Obra social', 'Particular')),
  provider text not null,
  plan text not null default '',
  pami_modality text check (pami_modality in ('Cápita', 'Extra cápita')),
  member_number text not null default '',
  notes text not null default '',
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

-- 6. Medicación habitual
create table if not exists public.patient_medications (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  name text not null,
  dose text not null,
  frequency text not null,
  since text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. Notas del paciente (fichas independientes)
create table if not exists public.patient_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  title text not null default 'Nota',
  content text not null,
  created_by uuid references public.profiles(id),
  created_by_name text not null,
  created_at timestamptz not null default now()
);

-- 8. Estudios y archivos (4 categorías exactas; archivo en bucket privado 'estudios')
create table if not exists public.patient_studies (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  title text not null,
  category text not null check (category in ('Laboratorio', 'Documento', 'Imágenes', 'Otro')),
  study_date text not null,
  summary text not null default '',
  storage_path text,
  file_name text,
  file_type text,
  flagged boolean not null default false,
  uploaded_by uuid references public.profiles(id),
  uploaded_by_name text not null,
  created_at timestamptz not null default now()
);

-- 9. Turnos / Agenda (5 estados exactos, lunes a sábado validado en app)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  date date not null,
  time text not null,
  reason text not null default 'Consulta clínica',
  coverage_label text not null default 'Particular',
  status text not null check (status in ('Programado', 'Confirmado', 'En espera', 'Atendido', 'Ausente')),
  consultation_id uuid,
  created_at timestamptz not null default now()
);

-- 10. Consultas / Evoluciones (solo se conserva la última edición; editable únicamente el mismo día)
create table if not exists public.consultations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  date date not null default current_date,
  title text not null default 'Control clínico ambulatorio',
  status text not null default 'open' check (status in ('open', 'closed')),
  vital_blood_pressure text not null default '',
  vital_weight text not null default '',
  vital_height text not null default '',
  evolution text not null default '',
  created_by_name text not null,
  finalized_by_name text,
  finalized_at timestamptz,
  updated_by_name text not null,
  updated_at timestamptz not null default now()
);

-- 11. Requieren atención (bandeja de Inicio)
create table if not exists public.attention_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  title text not null,
  subtitle text not null,
  badge text not null default 'Revisar',
  badge_tone text not null default 'warning' check (badge_tone in ('error', 'warning', 'info')),
  target_tab text not null default 'Estudios',
  created_by_name text not null,
  created_at timestamptz not null default now()
);

-- RLS (aislamiento por consultorio)
alter table public.clinics enable row level security;
alter table public.profiles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.patients enable row level security;
alter table public.patient_coverages enable row level security;
alter table public.patient_medications enable row level security;
alter table public.patient_notes enable row level security;
alter table public.patient_studies enable row level security;
alter table public.appointments enable row level security;
alter table public.consultations enable row level security;
alter table public.attention_items enable row level security;

-- Helper: obtener clinic_id del usuario autenticado
create or replace function public.current_clinic_id()
returns uuid language sql stable security definer as $$
  select clinic_id from public.profiles where id = auth.uid();
$$;

-- Políticas por clinic_id
create policy "clinic_read_patients" on public.patients
  for all using (clinic_id = public.current_clinic_id());

create policy "clinic_read_appointments" on public.appointments
  for all using (clinic_id = public.current_clinic_id());

create policy "clinic_read_consultations" on public.consultations
  for all using (clinic_id = public.current_clinic_id());

create policy "clinic_read_attention" on public.attention_items
  for all using (clinic_id = public.current_clinic_id());

create policy "clinic_read_permissions" on public.role_permissions
  for all using (clinic_id = public.current_clinic_id());

-- Storage: crear un bucket PRIVADO llamado "estudios" desde el panel de Supabase.
