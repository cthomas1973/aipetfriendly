-- Intentos de generación de escenas desde Admin: una fila por escena y versión impide cobrar dos veces
-- la misma imagen. No modifica recursos, aprobaciones ni licencias existentes.
begin;

create table public.visual_scene_attempts (
  scene_id text not null check (scene_id ~ '^[a-z0-9][a-z0-9-]*$'),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  blog_post_id uuid not null references public.blog_posts on delete cascade,
  scene_key text not null check (btrim(scene_key) <> ''),
  format text not null check (format in ('horizontal', 'vertical')),
  status text not null default 'reserved' check (status in ('reserved', 'registered', 'failed')),
  request_id text,
  error text,
  requested_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (scene_id, version)
);
create index visual_scene_attempts_blog_post on public.visual_scene_attempts(blog_post_id);
alter table public.visual_scene_attempts enable row level security;
revoke all on public.visual_scene_attempts from public, anon, authenticated, service_role;

-- Devuelve true solo la primera vez: quien recibe false no debe llamar al proveedor de imágenes.
create function public.service_reserve_visual_scene_attempt(
  p_actor uuid, p_blog_post_id uuid, p_scene_id text, p_version text, p_scene_key text, p_format text
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare inserted integer;
begin
  perform public.visual_infographic_require_admin(p_actor);
  if not exists (select 1 from public.blog_posts where id = p_blog_post_id and status = 'draft') then
    raise exception 'El artículo debe ser un borrador';
  end if;
  insert into public.visual_scene_attempts(scene_id, version, blog_post_id, scene_key, format, requested_by)
    values (p_scene_id, p_version, p_blog_post_id, p_scene_key, p_format, p_actor)
    on conflict do nothing;
  get diagnostics inserted = row_count;
  return inserted = 1;
end;
$$;

create function public.service_finish_visual_scene_attempt(
  p_actor uuid, p_scene_id text, p_version text, p_status text, p_request_id text, p_error text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  if p_status not in ('registered', 'failed') then raise exception 'Estado de intento inválido'; end if;
  update public.visual_scene_attempts set status = p_status, request_id = left(p_request_id, 200),
    error = left(p_error, 1000), updated_at = now()
    where scene_id = p_scene_id and version = p_version and status = 'reserved';
  if not found then raise exception 'Intento inexistente o ya cerrado'; end if;
end;
$$;

create function public.service_list_visual_scenes(p_actor uuid, p_blog_post_id uuid)
returns table (
  scene_id text, version text, scene_key text, format text, attempt_status text, request_id text, error text,
  attempted_at timestamptz, visual_status text, license_status text, fingerprint text,
  original_storage_path text, original_width integer, original_height integer, eligible boolean
) language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  return query
    select a.scene_id, a.version, a.scene_key, a.format, a.status, a.request_id, a.error, a.created_at,
      v.visual_status, v.license_status, v.fingerprint, v.original_storage_path, v.original_width, v.original_height,
      case when v.resource_id is null then false else public.visual_master_is_eligible(v.resource_id, v.version) end
    from public.visual_scene_attempts a
    left join public.visual_master_versions v on v.resource_id = a.scene_id and v.version = a.version
    where a.blog_post_id = p_blog_post_id
    order by a.scene_key, a.format, a.version;
end;
$$;

create function public.service_list_visual_article_compositions(p_actor uuid, p_blog_post_id uuid)
returns table (infographic_id text, version text, name text, approval text, eligible boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  return query select v.infographic_id, v.version, v.name,
      coalesce((select r.state from public.visual_infographic_reviews r
        where r.infographic_id = v.infographic_id and r.infographic_version = v.version order by r.id desc limit 1), 'pending'),
      public.visual_infographic_resources_eligible(v.infographic_id, v.version), v.created_at
    from public.visual_infographic_versions v
    where v.origin->>'blogPostId' = p_blog_post_id::text
    order by v.created_at, v.infographic_id, v.version;
end;
$$;

revoke all on function public.service_reserve_visual_scene_attempt(uuid,uuid,text,text,text,text),
  public.service_finish_visual_scene_attempt(uuid,text,text,text,text,text),
  public.service_list_visual_scenes(uuid,uuid),
  public.service_list_visual_article_compositions(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.service_reserve_visual_scene_attempt(uuid,uuid,text,text,text,text),
  public.service_finish_visual_scene_attempt(uuid,text,text,text,text,text),
  public.service_list_visual_scenes(uuid,uuid),
  public.service_list_visual_article_compositions(uuid,uuid) to service_role;

commit;
