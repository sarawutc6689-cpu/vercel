-- ============================================================
-- ระบบ Unsafe (UC / UA) — Supabase schema
-- รันทั้งไฟล์ใน Supabase > SQL Editor
-- ============================================================
create extension if not exists pgcrypto;

-- ตัวนับเลขงาน แยกตาม ประเภท + วันที่ (เช่น SF-UC-20261214-)
create table if not exists public.unsafe_counters (
  prefix  text primary key,
  last_no int  not null default 0
);

create table if not exists public.unsafe_reports (
  id              uuid primary key default gen_random_uuid(),
  report_no       text unique not null,                 -- ตอนแจ้ง SF-NEW-20261214-0001 → หลังจัดประเภท SF-UC-20261214-0001
  ref_no          text unique not null,                 -- เลขอ้างอิงตอนแจ้ง (ไม่เปลี่ยน) ใช้ตั้งชื่อโฟลเดอร์รูปใน Drive
  type            text check (type in ('UC','UA')),     -- ผู้ตรวจสอบเป็นผู้กำหนด
  reporter_id     text,
  reporter_name   text,
  department      text,
  area            text not null,
  position_detail text,
  detail          text not null,
  priority        text check (priority in ('emergency','urgent','medium','low')),  -- ผู้ตรวจสอบเป็นผู้กำหนด
  status          text not null default 'new'           -- new = รอผู้ตรวจสอบจัดประเภท
                  check (status in ('new','open','in_progress','fixed','rework','closed')),
  rework_count    int  not null default 0,              -- จำนวนครั้งที่ผู้ตรวจสอบส่งกลับให้แก้
  due_date        date,                                 -- นับจากวันที่ผู้ตรวจสอบจัดประเภท
  forward_to      text,
  forward_group   text check (forward_group in ('eng','fac','prod','other','all')),                                 -- ฝ่ายที่ส่งต่อ
  classified_by   text,
  classified_at   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  closed_at       timestamptz
);

create table if not exists public.unsafe_photos (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.unsafe_reports(id) on delete cascade,
  stage       text not null check (stage in ('before','after')),
  round       int  not null default 0,                  -- รอบการแก้ไข (after) เริ่มที่ 0
  file_id     text not null,                            -- Google Drive file id
  url         text not null,
  file_name   text,
  uploaded_by text,
  created_at  timestamptz not null default now()
);

create table if not exists public.unsafe_logs (
  id         uuid primary key default gen_random_uuid(),
  report_id  uuid not null references public.unsafe_reports(id) on delete cascade,
  action     text not null,        -- created | start | finish | send_back | close
  actor_id   text,
  actor_name text,
  note       text,
  round      int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_unsafe_reports_status on public.unsafe_reports(status, due_date);
create index if not exists idx_unsafe_photos_report  on public.unsafe_photos(report_id);
create index if not exists idx_unsafe_logs_report    on public.unsafe_logs(report_id, created_at);

-- ------------------------------------------------------------
-- ผู้แจ้งสร้างงาน: ได้เลขอ้างอิงชั่วคราว SF-NEW-yyyyMMdd-0001 (สถานะ new)
-- ------------------------------------------------------------
drop function if exists public.create_unsafe_report(text,text,text,text,text,text,text,text);

create or replace function public.create_unsafe_report(
  p_reporter_id text, p_reporter_name text, p_department text,
  p_area text, p_position text, p_detail text
) returns public.unsafe_reports
language plpgsql security definer set search_path = public as $$
declare
  v_prefix text;
  v_no     int;
  v_ref    text;
  r        public.unsafe_reports;
begin
  if coalesce(trim(p_area),'') = '' or coalesce(trim(p_detail),'') = '' then
    raise exception 'กรุณากรอกพื้นที่และรายละเอียด';
  end if;

  v_prefix := 'SF-NEW-' || to_char(now() at time zone 'Asia/Bangkok','YYYYMMDD') || '-';

  insert into unsafe_counters(prefix, last_no) values (v_prefix, 1)
  on conflict (prefix) do update set last_no = unsafe_counters.last_no + 1
  returning last_no into v_no;

  v_ref := v_prefix || lpad(v_no::text, 4, '0');

  insert into unsafe_reports(report_no, ref_no, reporter_id, reporter_name, department,
                             area, position_detail, detail)
  values (v_ref, v_ref, p_reporter_id, p_reporter_name, p_department,
          trim(p_area), nullif(trim(p_position),''), trim(p_detail))
  returning * into r;

  insert into unsafe_logs(report_id, action, actor_id, actor_name)
  values (r.id, 'created', p_reporter_id, p_reporter_name);

  return r;
end $$;

-- ------------------------------------------------------------
-- ผู้ตรวจสอบจัดประเภท UC/UA + ลำดับความสำคัญ + ส่งต่อฝ่าย
-- ออกเลขที่งานจริง SF-UC|UA-<วันที่แจ้ง>-0001 และนับกำหนดแก้ไขจากวันนี้
-- ------------------------------------------------------------
drop function if exists public.unsafe_classify(uuid,text,text,text,text,text,text);

create or replace function public.unsafe_classify(
  p_report_id uuid, p_type text, p_priority text, p_forward_to text, p_forward_group text,
  p_actor_id text, p_actor_name text, p_note text default null
) returns public.unsafe_reports
language plpgsql security definer set search_path = public as $$
declare
  r        public.unsafe_reports;
  v_days   int;
  v_label  text;
  v_fwd    text;
  v_prefix text;
  v_no     int;
begin
  select * into r from unsafe_reports where id = p_report_id for update;
  if not found then raise exception 'ไม่พบงาน'; end if;
  if r.status <> 'new' then raise exception 'งานนี้จัดประเภทไปแล้ว'; end if;
  if p_type not in ('UC','UA') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
  if p_forward_group not in ('eng','fac','prod','other','all') then raise exception 'กลุ่มฝ่ายไม่ถูกต้อง'; end if;

  v_days  := case p_priority when 'emergency' then 5 when 'urgent' then 10
                             when 'medium' then 15 when 'low' then 30 end;
  v_label := case p_priority when 'emergency' then 'ฉุกเฉิน' when 'urgent' then 'ด่วน'
                             when 'medium' then 'ปานกลาง' when 'low' then 'ต่ำ' end;
  if v_days is null then raise exception 'ลำดับความสำคัญไม่ถูกต้อง'; end if;

  v_fwd := nullif(trim(coalesce(p_forward_to,'')), '');
  if v_fwd is null then raise exception 'กรุณาเลือกแผนกที่ส่งต่อ'; end if;

  v_prefix := 'SF-' || p_type || '-' || to_char(r.created_at at time zone 'Asia/Bangkok','YYYYMMDD') || '-';

  insert into unsafe_counters(prefix, last_no) values (v_prefix, 1)
  on conflict (prefix) do update set last_no = unsafe_counters.last_no + 1
  returning last_no into v_no;

  update unsafe_reports set
    report_no     = v_prefix || lpad(v_no::text, 4, '0'),
    type          = p_type,
    priority      = p_priority,
    forward_to    = v_fwd,
    forward_group = p_forward_group,
    due_date      = (now() at time zone 'Asia/Bangkok')::date + v_days,
    status        = 'open',
    classified_by = coalesce(p_actor_name,'') || ' (' || coalesce(p_actor_id,'') || ')',
    classified_at = now(),
    updated_at    = now()
  where id = r.id returning * into r;

  insert into unsafe_logs(report_id, action, actor_id, actor_name, note, round)
  values (r.id, 'classify', p_actor_id, p_actor_name,
          concat_ws(' · ', 'จัดเป็น ' || p_type, 'ความสำคัญ: ' || v_label, 'ส่งต่อ: ' || v_fwd,
                    nullif(trim(coalesce(p_note,'')), '')),
          r.rework_count);

  return r;
end $$;

-- ------------------------------------------------------------
-- บันทึกรูป (ก่อน = ผู้แจ้ง, หลัง = ช่าง) สูงสุด 2 รูปต่อรอบ
-- ------------------------------------------------------------
create or replace function public.unsafe_add_photo(
  p_report_id uuid, p_stage text, p_round int, p_file_id text, p_url text,
  p_file_name text, p_actor_id text, p_actor_name text
) returns void
language plpgsql security definer set search_path = public as $$
declare r public.unsafe_reports; v_cnt int;
begin
  select * into r from unsafe_reports where id = p_report_id for update;
  if not found then raise exception 'ไม่พบงาน'; end if;

  if p_stage = 'before' then
    if p_round <> 0 or r.status not in ('new','open') then raise exception 'ไม่สามารถเพิ่มรูปก่อนแก้ไขได้'; end if;
  elsif p_stage = 'after' then
    if r.status not in ('open','in_progress','rework') or p_round <> r.rework_count then
      raise exception 'ไม่สามารถเพิ่มรูปหลังแก้ไขได้ในสถานะนี้';
    end if;
  else
    raise exception 'stage ไม่ถูกต้อง';
  end if;

  select count(*) into v_cnt from unsafe_photos
   where report_id = p_report_id and stage = p_stage and round = p_round;
  if v_cnt >= 2 then raise exception 'แนบรูปได้สูงสุด 2 รูป'; end if;

  insert into unsafe_photos(report_id, stage, round, file_id, url, file_name, uploaded_by)
  values (p_report_id, p_stage, p_round, p_file_id, p_url, p_file_name,
          coalesce(p_actor_name, '') || ' (' || coalesce(p_actor_id, '') || ')');
end $$;

-- ------------------------------------------------------------
-- เปลี่ยนสถานะ: start / finish / send_back / close
-- ------------------------------------------------------------
create or replace function public.unsafe_transition(
  p_report_id uuid, p_action text, p_actor_id text, p_actor_name text, p_note text default null
) returns public.unsafe_reports
language plpgsql security definer set search_path = public as $$
declare r public.unsafe_reports; v_cnt int;
begin
  select * into r from unsafe_reports where id = p_report_id for update;
  if not found then raise exception 'ไม่พบงาน'; end if;

  if p_action = 'start' then
    if r.status not in ('open','rework') then raise exception 'สถานะปัจจุบันเริ่มดำเนินการไม่ได้'; end if;
    update unsafe_reports set status='in_progress', updated_at=now() where id=r.id returning * into r;

  elsif p_action = 'finish' then
    if r.status not in ('open','in_progress','rework') then raise exception 'สถานะปัจจุบันปิดงานช่างไม่ได้'; end if;
    select count(*) into v_cnt from unsafe_photos
     where report_id=r.id and stage='after' and round=r.rework_count;
    if v_cnt < 1 then raise exception 'ต้องแนบรูปหลังแก้ไขอย่างน้อย 1 รูป'; end if;
    update unsafe_reports set status='fixed', updated_at=now() where id=r.id returning * into r;

  elsif p_action = 'send_back' then
    if r.status <> 'fixed' then raise exception 'งานนี้ยังไม่อยู่ในสถานะรอตรวจสอบ'; end if;
    if coalesce(trim(p_note),'') = '' then raise exception 'กรุณาระบุหมายเหตุเมื่อส่งกลับแก้ไข'; end if;
    update unsafe_reports set status='rework', rework_count=rework_count+1, updated_at=now()
     where id=r.id returning * into r;

  elsif p_action = 'close' then
    if r.status <> 'fixed' then raise exception 'งานนี้ยังไม่อยู่ในสถานะรอตรวจสอบ'; end if;
    update unsafe_reports set status='closed', closed_at=now(), updated_at=now()
     where id=r.id returning * into r;

  else
    raise exception 'action ไม่ถูกต้อง';
  end if;

  insert into unsafe_logs(report_id, action, actor_id, actor_name, note, round)
  values (r.id, p_action, p_actor_id, p_actor_name, nullif(trim(coalesce(p_note,'')),''), r.rework_count);

  return r;
end $$;

-- ------------------------------------------------------------
-- RLS: อ่านได้อย่างเดียวจากตารางโดยตรง, เขียนผ่านฟังก์ชันด้านบนเท่านั้น
-- ------------------------------------------------------------
alter table public.unsafe_counters enable row level security;
alter table public.unsafe_reports  enable row level security;
alter table public.unsafe_photos   enable row level security;
alter table public.unsafe_logs     enable row level security;

revoke all on public.unsafe_counters, public.unsafe_reports, public.unsafe_photos, public.unsafe_logs from anon, authenticated;
grant select on public.unsafe_reports, public.unsafe_photos, public.unsafe_logs to anon, authenticated;

drop policy if exists "read reports" on public.unsafe_reports;
drop policy if exists "read photos"  on public.unsafe_photos;
drop policy if exists "read logs"    on public.unsafe_logs;
create policy "read reports" on public.unsafe_reports for select to anon, authenticated using (true);
create policy "read photos"  on public.unsafe_photos  for select to anon, authenticated using (true);
create policy "read logs"    on public.unsafe_logs    for select to anon, authenticated using (true);

grant execute on function public.create_unsafe_report(text,text,text,text,text,text)            to anon, authenticated;
grant execute on function public.unsafe_classify(uuid,text,text,text,text,text,text,text)       to anon, authenticated;
grant execute on function public.unsafe_add_photo(uuid,text,int,text,text,text,text,text)       to anon, authenticated;
grant execute on function public.unsafe_transition(uuid,text,text,text,text)                    to anon, authenticated;

-- ------------------------------------------------------------
-- ตาราง employees (ของเดิมคุณ) — หน้าเว็บต้อง "อ่าน" ได้
-- ถ้าเปิด RLS ไว้ ให้สร้าง policy อ่านอย่างเดียว (ปรับชื่อคอลัมน์ให้ตรง)
-- แนะนำ: สร้าง view ที่เปิดเฉพาะคอลัมน์ที่จำเป็น แล้วใช้ view แทน
-- ------------------------------------------------------------
-- create policy "employees read" on public.employees for select to anon using (true);
