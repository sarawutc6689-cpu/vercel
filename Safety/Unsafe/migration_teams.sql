-- ============================================================
-- MIGRATION: แยกหน้าตามฝ่าย (forward_group)
-- รันถ้าเคยรัน schema.sql / migration_classify.sql เวอร์ชันก่อนหน้าไปแล้ว (รันซ้ำได้)
-- ============================================================
alter table public.unsafe_reports add column if not exists forward_group text;
alter table public.unsafe_reports drop constraint if exists unsafe_reports_forward_group_check;
alter table public.unsafe_reports add constraint unsafe_reports_forward_group_check
  check (forward_group in ('eng','fac','prod','other','all'));

-- งานเดิมที่ส่งต่อ "ทุกฝ่าย" → all (งานอื่นหน้าเว็บจะคำนวณกลุ่มจากชื่อแผนกให้เอง)
update public.unsafe_reports set forward_group = 'all' where forward_group is null and forward_to = 'ทุกฝ่าย';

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

grant execute on function public.unsafe_classify(uuid,text,text,text,text,text,text,text) to anon, authenticated;
