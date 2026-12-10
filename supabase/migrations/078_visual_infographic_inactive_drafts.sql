begin;

create function public.service_create_visual_social_post(
  p_actor uuid, p_id text, p_version text, p_format text, p_caption text,
  p_scheduled_at timestamptz, p_platforms text[], p_draft boolean
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_post_id uuid;
begin
  perform public.visual_infographic_require_admin(p_actor);
  if p_draft is null or p_platforms is null or cardinality(p_platforms) = 0
    or exists (select 1 from unnest(p_platforms) as platform where platform is null or platform not in ('facebook','instagram'))
    or (not p_draft and p_scheduled_at is null) then
    raise exception 'Destino, estado o fecha de infografia invalidos';
  end if;
  perform 1 from public.visual_infographic_versions where infographic_id = p_id and version = p_version for update;
  if not found or p_format is null or p_format not in ('horizontal','vertical')
    or public.service_get_published_visual_file(p_id, p_version, p_format) is null then
    raise exception 'Infografia no publicada o no aprobada';
  end if;
  select p.id into v_post_id
    from public.visual_infographic_social_uses u join public.social_posts p on p.id = u.social_post_id
    where u.infographic_id = p_id and u.infographic_version = p_version and u.format = p_format
      and p.caption is not distinct from nullif(btrim(coalesce(p_caption,'')), '')
      and ((p_draft and p.status = 'draft') or (not p_draft and p.scheduled_at = p_scheduled_at and p.status <> 'cancelled'))
      and (select array_agg(distinct t.platform order by t.platform) from public.social_post_targets t where t.post_id = p.id)
        = (select array_agg(distinct platform order by platform) from unnest(p_platforms) as platform)
    order by p.created_at limit 1;
  if found then return v_post_id; end if;
  v_post_id := public.service_create_visual_social_post(
    p_actor, p_id, p_version, p_format, p_caption, coalesce(p_scheduled_at, now()), p_platforms);
  if p_draft then
    update public.social_posts set status = 'draft', scheduled_at = null where id = v_post_id;
  end if;
  return v_post_id;
end;
$$;

create function public.guard_visual_social_channel()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.platform not in ('facebook','instagram')
    and exists (select 1 from public.social_posts where id = new.post_id and source = 'visual_infographic') then
    raise exception 'Las infografias solo admiten Facebook e Instagram';
  end if;
  return new;
end;
$$;
create trigger visual_infographic_supported_channel before insert or update on public.social_post_targets
  for each row execute function public.guard_visual_social_channel();

revoke all on function public.service_create_visual_social_post(uuid,text,text,text,text,timestamptz,text[],boolean),
  public.guard_visual_social_channel() from public, anon, authenticated, service_role;
grant execute on function public.service_create_visual_social_post(uuid,text,text,text,text,timestamptz,text[],boolean)
  to service_role;
commit;
