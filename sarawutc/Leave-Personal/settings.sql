-- รันครั้งเดียวใน SQL Editor หลัง schema.sql
alter table public.leave_types add constraint quota_ok check (quota >= 0);
grant insert, update, delete on public.leave_types, public.holidays to authenticated;
create policy admin_types on public.leave_types for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy admin_holidays on public.holidays for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
