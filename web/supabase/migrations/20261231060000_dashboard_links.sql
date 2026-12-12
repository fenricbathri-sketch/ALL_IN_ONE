-- Dashboard links (owner request 2026-12-12): up to 4 link icons on every role's home dashboard. Slot 1 "Academy site"
-- (globe), slot 2 "Meeting link" (video), slots 3–4 spare. An icon shows only when its link is set.
--
--   • public.dashboard_links: one row per slot that is set. https:// only (at most 2048 characters), a label of 1–30
--     characters, an icon from a fixed set — all checked by the table itself.
--   • RLS: every signed-in role may read; nobody may write the table directly (no insert / update / delete policy, no
--     grant). Writes only through dashboard_link_set / dashboard_link_remove (SECURITY DEFINER): the caller is
--     auth.uid(), Admins and Super Admins only (a Coach is refused), one audit row each with the old and new value.
--   • Kept by Clear all (like the academy's branding): it is configuration, not academy data.
-- Additive and safe to run again.

create table if not exists public.dashboard_links (
  slot       smallint primary key check (slot between 1 and 4),
  label      text not null check (char_length(label) between 1 and 30 and label = btrim(label) and label !~ '[[:cntrl:]]'),
  url        text not null check (char_length(url) <= 2048 and url ~ '^https://[^[:space:][:cntrl:]<>"]+$'),
  icon       text not null check (icon in ('globe', 'video', 'link', 'calendar', 'book', 'chat', 'trophy', 'document')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.dashboard_links enable row level security;

drop policy if exists dashboard_links_read on public.dashboard_links;
create policy dashboard_links_read on public.dashboard_links for select to authenticated using (true);

revoke all on public.dashboard_links from public, anon, authenticated;
grant select on public.dashboard_links to authenticated;

create or replace function public.dashboard_link_set(p_slot smallint, p_label text, p_url text, p_icon text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_label text := btrim(coalesce(p_label, ''));
  v_url   text := btrim(coalesce(p_url, ''));
  v_old   public.dashboard_links;
  v_new   public.dashboard_links;
begin
  if v_uid is null or not public.actor_is_staff(v_uid) then
    raise exception 'Only Admins can change the dashboard links.' using errcode = '42501';
  end if;
  if p_slot is null or p_slot not between 1 and 4 then
    raise exception 'The slot must be 1 to 4.' using errcode = '22023';
  end if;
  if char_length(v_label) not between 1 and 30 or v_label ~ '[[:cntrl:]]' then
    raise exception 'The label must be 1 to 30 characters.' using errcode = '22023';
  end if;
  if char_length(v_url) > 2048 or v_url !~ '^https://[^[:space:][:cntrl:]<>"/?#]+([/?#][^[:space:][:cntrl:]<>"]*)?$' then
    raise exception 'The link must start with https:// (at most 2048 characters).' using errcode = '22023';
  end if;
  if p_icon is null or p_icon not in ('globe', 'video', 'link', 'calendar', 'book', 'chat', 'trophy', 'document') then
    raise exception 'Pick one of the icons.' using errcode = '22023';
  end if;
  select * into v_old from public.dashboard_links where slot = p_slot for update;
  insert into public.dashboard_links (slot, label, url, icon, updated_by, updated_at)
  values (p_slot, v_label, v_url, p_icon, v_uid, now())
  on conflict (slot) do update
     set label = excluded.label, url = excluded.url, icon = excluded.icon, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  returning * into v_new;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (v_uid, 'dashboard_link.set', 'dashboard_link', p_slot::text, jsonb_build_object(
    'module', 'settings', 'slot', p_slot,
    'before', case when v_old.slot is null then null else jsonb_build_object('label', v_old.label, 'url', v_old.url, 'icon', v_old.icon) end,
    'after', jsonb_build_object('label', v_new.label, 'url', v_new.url, 'icon', v_new.icon)));
  return jsonb_build_object('ok', true, 'link', jsonb_build_object('slot', v_new.slot, 'label', v_new.label, 'url', v_new.url, 'icon', v_new.icon,
                                                               'updated_at', v_new.updated_at));
end $$;

create or replace function public.dashboard_link_remove(p_slot smallint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_old public.dashboard_links;
begin
  if v_uid is null or not public.actor_is_staff(v_uid) then
    raise exception 'Only Admins can change the dashboard links.' using errcode = '42501';
  end if;
  if p_slot is null or p_slot not between 1 and 4 then
    raise exception 'The slot must be 1 to 4.' using errcode = '22023';
  end if;
  delete from public.dashboard_links where slot = p_slot returning * into v_old;
  if v_old.slot is null then
    return jsonb_build_object('ok', true, 'removed', false);
  end if;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (v_uid, 'dashboard_link.remove', 'dashboard_link', p_slot::text, jsonb_build_object(
    'module', 'settings', 'slot', p_slot,
    'before', jsonb_build_object('label', v_old.label, 'url', v_old.url, 'icon', v_old.icon), 'after', null));
  return jsonb_build_object('ok', true, 'removed', true);
end $$;

revoke execute on function public.dashboard_link_set(smallint, text, text, text), public.dashboard_link_remove(smallint) from public, anon;
grant execute on function public.dashboard_link_set(smallint, text, text, text), public.dashboard_link_remove(smallint) to authenticated;
