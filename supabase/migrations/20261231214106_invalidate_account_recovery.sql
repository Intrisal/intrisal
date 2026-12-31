create function public.invalidate_account_recovery() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.password_reset_tokens set used_at = now() where user_id = new.id and used_at is null;
  delete from public.account_codes where user_id = new.id;
  return new;
end;
$$;
revoke all on function public.invalidate_account_recovery() from public, anon, authenticated;
grant execute on function public.invalidate_account_recovery() to service_role;
create trigger invalidate_account_recovery after update of email, password_hash on public.app_users
for each row when (old.email is distinct from new.email or old.password_hash is distinct from new.password_hash)
execute function public.invalidate_account_recovery();
