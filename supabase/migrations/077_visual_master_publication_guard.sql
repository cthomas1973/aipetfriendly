begin;

-- Los bytes son la fuente privada de verdad. Una version registrada nunca se
-- actualiza ni se elimina mediante las credenciales de la aplicacion.
create table public.visual_private_objects (
  path text primary key,
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes bytea not null check (octet_length(bytes) between 1 and 3225000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check (path = 'sha256/' || sha256),
  check (encode(sha256(bytes), 'hex') = sha256)
);
alter table public.visual_private_objects enable row level security;
revoke all on public.visual_private_objects from public, anon, authenticated, service_role;

create function public.guard_visual_private_object()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Los originales del Visual Engine son inmutables';
end;
$$;
create trigger visual_private_object_immutable before update or delete on public.visual_private_objects
  for each row execute function public.guard_visual_private_object();

-- Este registro no importa ni modifica los recursos locales.
create table public.visual_master_versions (
  resource_id text not null check (resource_id ~ '^[a-z0-9][a-z0-9-]*$'),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  name text not null check (btrim(name) <> ''),
  family_id text not null check (btrim(family_id) <> ''),
  original_sha256 text not null check (original_sha256 ~ '^[0-9a-f]{64}$'),
  original_storage_path text references public.visual_private_objects(path),
  original_format text check (original_format in ('png', 'jpeg', 'webp')),
  original_width integer check (original_width > 0),
  original_height integer check (original_height > 0),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  provenance jsonb not null check (jsonb_typeof(provenance) = 'object'),
  visual_status text not null default 'pending' check (visual_status in ('pending', 'approved', 'adjustments', 'rejected')),
  license_status text not null default 'pending-verification' check (license_status in ('pending-verification', 'verified', 'rejected')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (resource_id, version),
  check ((original_storage_path is null and original_format is null and original_width is null and original_height is null)
    or (nullif(btrim(original_storage_path), '') is not null and original_format is not null
      and original_width is not null and original_height is not null))
);

create table public.visual_master_relations (
  resource_id text not null,
  version text not null,
  dependency_id text not null,
  dependency_version text not null,
  role text not null check (btrim(role) <> ''),
  primary key (resource_id, version, dependency_id, dependency_version),
  foreign key (resource_id, version) references public.visual_master_versions,
  foreign key (dependency_id, dependency_version) references public.visual_master_versions,
  check (resource_id <> dependency_id or version <> dependency_version)
);

create table public.visual_master_reviews (
  id bigint generated always as identity primary key,
  resource_id text not null,
  version text not null,
  kind text not null check (kind in ('visual', 'license')),
  state text not null,
  evidence text not null check (btrim(evidence) <> ''),
  actor uuid not null,
  created_at timestamptz not null default now(),
  foreign key (resource_id, version) references public.visual_master_versions
);

-- Registro independiente de composiciones, formatos y revisiones.
create table public.visual_infographic_versions (
  infographic_id text not null check (infographic_id ~ '^infographic-[a-z0-9]+(-[a-z0-9]+)*$'),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  name text not null check (btrim(name) <> ''),
  origin jsonb,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (infographic_id, version)
);

create table public.visual_infographic_resources (
  infographic_id text not null,
  infographic_version text not null,
  resource_id text not null,
  resource_version text not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  role text not null check (btrim(role) <> ''),
  primary key (infographic_id, infographic_version, resource_id, resource_version),
  foreign key (infographic_id, infographic_version) references public.visual_infographic_versions,
  foreign key (resource_id, resource_version) references public.visual_master_versions
);

create table public.visual_infographic_files (
  infographic_id text not null,
  infographic_version text not null,
  format text not null check (format in ('horizontal', 'vertical')),
  storage_path text not null references public.visual_private_objects(path) check (btrim(storage_path) <> ''),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  primary key (infographic_id, infographic_version, format),
  foreign key (infographic_id, infographic_version) references public.visual_infographic_versions,
  check ((format = 'horizontal' and width > height) or (format = 'vertical' and height > width))
);

create table public.visual_infographic_reviews (
  id bigint generated always as identity primary key,
  infographic_id text not null,
  infographic_version text not null,
  state text not null check (state in ('approved', 'rejected')),
  evidence text not null check (btrim(evidence) <> ''),
  actor uuid not null,
  created_at timestamptz not null default now(),
  foreign key (infographic_id, infographic_version) references public.visual_infographic_versions
);

create table public.visual_infographic_publications (
  id bigint generated always as identity primary key,
  blog_post_id uuid not null references public.blog_posts on delete cascade,
  infographic_id text not null,
  infographic_version text not null,
  format text not null,
  published_at timestamptz,
  is_current boolean not null default true,
  foreign key (infographic_id, infographic_version, format) references public.visual_infographic_files
);
create unique index visual_infographic_current_blog on public.visual_infographic_publications(blog_post_id) where is_current;

create table public.visual_infographic_social_uses (
  id bigint generated always as identity primary key,
  social_post_id uuid unique references public.social_posts on delete set null,
  infographic_id text not null,
  infographic_version text not null,
  format text not null,
  channels text[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (infographic_id, infographic_version, format) references public.visual_infographic_files
);

create table public.visual_infographic_publication_tokens (
  blog_post_id uuid not null,
  transaction_id bigint not null,
  primary key (blog_post_id, transaction_id)
);

alter table public.visual_master_versions enable row level security;
alter table public.visual_master_relations enable row level security;
alter table public.visual_master_reviews enable row level security;
alter table public.visual_infographic_versions enable row level security;
alter table public.visual_infographic_resources enable row level security;
alter table public.visual_infographic_files enable row level security;
alter table public.visual_infographic_reviews enable row level security;
alter table public.visual_infographic_publications enable row level security;
alter table public.visual_infographic_social_uses enable row level security;
alter table public.visual_infographic_publication_tokens enable row level security;
revoke all on public.visual_master_versions, public.visual_master_relations,
  public.visual_master_reviews, public.visual_infographic_versions, public.visual_infographic_resources,
  public.visual_infographic_files, public.visual_infographic_reviews, public.visual_infographic_publications,
  public.visual_infographic_social_uses, public.visual_infographic_publication_tokens
  from public, anon, authenticated, service_role;

create function public.visual_master_is_eligible(p_id text, p_version text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with recursive dependencies(resource_id, version) as (
    select v.resource_id, v.version from public.visual_master_versions v
      where v.resource_id = p_id and v.version = p_version
    union
    select r.dependency_id, r.dependency_version
      from dependencies d join public.visual_master_relations r
        on r.resource_id = d.resource_id and r.version = d.version
  )
  select count(*) > 0 and bool_and(v.visual_status = 'approved' and v.license_status = 'verified')
    from dependencies d join public.visual_master_versions v using (resource_id, version);
$$;

create function public.admin_register_visual_master_version(
  p_id text, p_version text, p_name text, p_family text, p_sha256 text, p_fingerprint text, p_provenance jsonb
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'No autorizado';
  end if;
  insert into public.visual_master_versions(resource_id, version, name, family_id, original_sha256, fingerprint, provenance, created_by)
    values (p_id, p_version, p_name, p_family, p_sha256, p_fingerprint, p_provenance, auth.uid());
end;
$$;

create function public.admin_review_visual_master_version(
  p_id text, p_version text, p_fingerprint text, p_kind text, p_state text, p_evidence text
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'No autorizado';
  end if;
  if p_evidence is null or btrim(p_evidence) = '' or length(p_evidence) > 4000
    or (p_kind = 'visual' and p_state not in ('pending', 'approved', 'adjustments', 'rejected'))
    or (p_kind = 'license' and p_state not in ('pending-verification', 'verified', 'rejected'))
    or p_kind is null or p_kind not in ('visual', 'license') or p_state is null then
    raise exception 'Decision o evidencia invalida';
  end if;
  perform 1 from public.visual_master_versions
    where resource_id = p_id and version = p_version and fingerprint = p_fingerprint for update;
  if not found then raise exception 'Version o fingerprint no coincide'; end if;
  insert into public.visual_master_reviews(resource_id, version, kind, state, evidence, actor)
    values (p_id, p_version, p_kind, p_state, btrim(p_evidence), auth.uid());
  if p_kind = 'visual' then
    update public.visual_master_versions set visual_status = p_state where resource_id = p_id and version = p_version;
  else
    update public.visual_master_versions set license_status = p_state where resource_id = p_id and version = p_version;
  end if;
end;
$$;

create function public.admin_link_visual_master_dependency(
  p_id text, p_version text, p_dependency_id text, p_dependency_version text, p_role text
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'No autorizado';
  end if;
  -- Las dependencias forman parte de la revision; no se agregan despues de aprobar.
  perform 1 from public.visual_master_versions where resource_id = p_id and version = p_version
    and visual_status = 'pending' and license_status = 'pending-verification' for update;
  if not found then raise exception 'Solo se vinculan versiones pendientes'; end if;
  if exists (
    with recursive deps(id, version) as (
      select p_dependency_id, p_dependency_version
      union
      select r.dependency_id, r.dependency_version from deps d
        join public.visual_master_relations r on r.resource_id = d.id and r.version = d.version
    ) select 1 from deps where id = p_id and version = p_version
  ) then raise exception 'Relacion circular'; end if;
  insert into public.visual_master_relations values (p_id, p_version, p_dependency_id, p_dependency_version, p_role);
end;
$$;

-- Solo el servidor de confianza llama estas funciones despues de comprobar
-- los bytes privados. El actor debe seguir siendo admin.
create function public.visual_infographic_require_admin(p_actor uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_actor is null or not exists (select 1 from public.admin_users where user_id = p_actor) then
    raise exception 'No autorizado';
  end if;
end;
$$;

create function public.service_store_visual_object(p_actor uuid, p_base64 text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare content bytea; digest text; object_path text; existing bytea;
begin
  perform public.visual_infographic_require_admin(p_actor);
  if p_base64 is null or length(p_base64) > 4300000 then raise exception 'Archivo invalido o demasiado grande'; end if;
  content := decode(p_base64, 'base64');
  if octet_length(content) < 1 or octet_length(content) > 3225000 then raise exception 'Archivo invalido o demasiado grande'; end if;
  digest := encode(sha256(content), 'hex');
  object_path := 'sha256/' || digest;
  insert into public.visual_private_objects(path, sha256, bytes, created_by)
    values (object_path, digest, content, p_actor) on conflict (path) do nothing;
  select bytes into existing from public.visual_private_objects where path = object_path;
  if existing is distinct from content then raise exception 'El original existente no coincide'; end if;
  return jsonb_build_object('path', object_path, 'sha256', digest);
end;
$$;

create function public.service_read_visual_object(p_path text)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select encode(bytes, 'base64') from public.visual_private_objects where path = p_path;
$$;

create function public.service_get_visual_resource(p_actor uuid, p_id text, p_version text)
returns public.visual_master_versions language plpgsql security definer set search_path = public, pg_temp as $$
declare result public.visual_master_versions%rowtype;
begin
  perform public.visual_infographic_require_admin(p_actor);
  select * into result from public.visual_master_versions where resource_id = p_id and version = p_version;
  if not found then raise exception 'Recurso o version inexistente'; end if;
  return result;
end;
$$;

create function public.service_bind_visual_original(
  p_actor uuid, p_id text, p_version text, p_path text, p_sha256 text,
  p_format text, p_width integer, p_height integer
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  update public.visual_master_versions set original_storage_path = p_path, original_format = p_format,
    original_width = p_width, original_height = p_height
    where resource_id = p_id and version = p_version and original_sha256 = p_sha256
      and original_storage_path is null and exists (
        select 1 from public.visual_private_objects where path = p_path and sha256 = p_sha256);
  if not found then raise exception 'Original inexistente, diferente o ya vinculado'; end if;
end;
$$;

create function public.service_get_visual_resource_dependencies(p_actor uuid, p_id text, p_version text)
returns setof public.visual_master_versions language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  return query
    with recursive dependencies(resource_id, version) as (
      select v.resource_id, v.version from public.visual_master_versions v
        where v.resource_id = p_id and v.version = p_version
      union
      select r.dependency_id, r.dependency_version from dependencies d
        join public.visual_master_relations r on r.resource_id = d.resource_id and r.version = d.version
    )
    select v.* from dependencies d join public.visual_master_versions v using (resource_id, version);
end;
$$;

create function public.visual_master_originals_bound(p_id text, p_version text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with recursive dependencies(resource_id, version) as (
    select v.resource_id, v.version from public.visual_master_versions v
      where v.resource_id = p_id and v.version = p_version
    union
    select r.dependency_id, r.dependency_version from dependencies d
      join public.visual_master_relations r on r.resource_id = d.resource_id and r.version = d.version
  )
  select count(*) > 0 and bool_and(v.original_storage_path is not null)
  from dependencies d join public.visual_master_versions v using (resource_id, version);
$$;

create function public.visual_infographic_resources_eligible(p_id text, p_version text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) > 0 and bool_and(v.fingerprint = r.fingerprint
    and public.visual_master_originals_bound(r.resource_id, r.resource_version)
    and public.visual_master_is_eligible(r.resource_id, r.resource_version))
  from public.visual_infographic_resources r
  join public.visual_master_versions v on v.resource_id = r.resource_id and v.version = r.resource_version
  where r.infographic_id = p_id and r.infographic_version = p_version;
$$;

create function public.visual_infographic_lock_resources(p_id text, p_version text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform v.resource_id from public.visual_master_versions v
  join (
    with recursive dependencies(resource_id, version) as (
      select r.resource_id, r.resource_version from public.visual_infographic_resources r
        where r.infographic_id = p_id and r.infographic_version = p_version
      union
      select r.dependency_id, r.dependency_version from dependencies d
        join public.visual_master_relations r on r.resource_id = d.resource_id and r.version = d.version
    ) select * from dependencies
  ) d on v.resource_id = d.resource_id and v.version = d.version
  order by v.resource_id, v.version for share of v;
end;
$$;

create function public.service_register_visual_infographic(
  p_actor uuid, p_id text, p_version text, p_name text, p_origin jsonb, p_resources jsonb, p_files jsonb
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare item jsonb;
begin
  perform public.visual_infographic_require_admin(p_actor);
  if jsonb_typeof(p_resources) is distinct from 'array' or jsonb_array_length(p_resources) = 0
    or jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) <> 2 then
    raise exception 'Se requieren recursos y dos formatos';
  end if;
  insert into public.visual_infographic_versions(infographic_id, version, name, origin, created_by)
    values (p_id, p_version, p_name, p_origin, p_actor);
  for item in select value from jsonb_array_elements(p_resources) loop
    insert into public.visual_infographic_resources(infographic_id, infographic_version,
      resource_id, resource_version, fingerprint, role)
    values (p_id, p_version, item->>'id', item->>'version', item->>'fingerprint', item->>'role');
  end loop;
  perform public.visual_infographic_lock_resources(p_id, p_version);
  if not public.visual_infographic_resources_eligible(p_id, p_version) then
    raise exception 'Recurso no elegible, sin original privado o con fingerprint diferente';
  end if;
  for item in select value from jsonb_array_elements(p_files) loop
    if not exists (select 1 from public.visual_private_objects
      where path = item->>'path' and sha256 = item->>'sha256') then
      raise exception 'Archivo privado o SHA-256 inexistente';
    end if;
    insert into public.visual_infographic_files(infographic_id, infographic_version, format, storage_path, sha256, width, height)
    values (p_id, p_version, item->>'format', item->>'path', item->>'sha256', (item->>'width')::integer, (item->>'height')::integer);
  end loop;
  if not exists (select 1 from public.visual_infographic_files where infographic_id = p_id and infographic_version = p_version and format = 'horizontal')
    or not exists (select 1 from public.visual_infographic_files where infographic_id = p_id and infographic_version = p_version and format = 'vertical') then
    raise exception 'Faltan formatos horizontal y vertical';
  end if;
end;
$$;

create function public.service_get_visual_infographic(p_actor uuid, p_id text, p_version text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare result jsonb;
begin
  perform public.visual_infographic_require_admin(p_actor);
  select jsonb_build_object('id', v.infographic_id, 'version', v.version, 'name', v.name, 'origin', v.origin,
    'resources', coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.resource_id, 'version', r.resource_version, 'fingerprint', r.fingerprint, 'role', r.role))
      from public.visual_infographic_resources r where r.infographic_id = v.infographic_id and r.infographic_version = v.version), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('format', f.format, 'path', f.storage_path,
      'sha256', f.sha256, 'width', f.width, 'height', f.height))
      from public.visual_infographic_files f where f.infographic_id = v.infographic_id and f.infographic_version = v.version), '[]'::jsonb),
    'approval', coalesce((select state from public.visual_infographic_reviews r
      where r.infographic_id = v.infographic_id and r.infographic_version = v.version order by r.id desc limit 1), 'pending'))
    into result from public.visual_infographic_versions v where v.infographic_id = p_id and v.version = p_version;
  if result is null then raise exception 'Infografia inexistente'; end if;
  return result;
end;
$$;

-- No entrega metadatos privados al navegador: solo el servidor puede resolver
-- archivos de una composicion aprobada y vinculada al articulo publicado.
create function public.service_get_published_visual_file(p_id text, p_version text, p_format text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('path', f.storage_path, 'sha256', f.sha256, 'format', 'png',
    'width', f.width, 'height', f.height)
  from public.visual_infographic_files f
  where f.infographic_id = p_id and f.infographic_version = p_version and f.format = p_format
    and (select r.state from public.visual_infographic_reviews r
      where r.infographic_id = p_id and r.infographic_version = p_version order by r.id desc limit 1) = 'approved'
    and exists (
      select 1 from public.visual_infographic_publications p
      join public.blog_posts b on b.id = p.blog_post_id
      where p.infographic_id = p_id and p.infographic_version = p_version and p.format = 'horizontal'
        and p.published_at <= now() and b.status = 'published'
        and (not p.is_current or (
          b.editorial_metadata->>'infographic_url' =
            'https://www.aipetfriendly.ar/api/infographic?id=' || p_id || '&version=' || p_version || '&format=horizontal'
          and (b.editorial_metadata->>'editorial_version' is distinct from 'editorial-v2'
            or b.editorial_metadata #>> '{validation_snapshot,infographic_url}' = b.editorial_metadata->>'infographic_url')))
    )
  limit 1;
$$;

create function public.service_list_visual_blog_candidates(p_actor uuid, p_blog_post_id uuid)
returns table (infographic_id text, version text, name text, origin jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  return query select v.infographic_id, v.version, v.name, v.origin
    from public.visual_infographic_versions v
    where v.origin->>'blogPostId' = p_blog_post_id::text
      and (select r.state from public.visual_infographic_reviews r
        where r.infographic_id = v.infographic_id and r.infographic_version = v.version order by r.id desc limit 1) = 'approved'
      and public.visual_infographic_resources_eligible(v.infographic_id, v.version)
    order by v.name, v.infographic_id, v.version;
end;
$$;

create function public.service_attach_visual_blog(
  p_actor uuid, p_blog_post_id uuid, p_id text, p_version text, p_expected_hash text, p_article jsonb
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare post public.blog_posts%rowtype; composition public.visual_infographic_versions%rowtype; result public.blog_posts%rowtype;
  v_excluded text[] := array['infographic_url', 'infographic_validation', 'visual_infographic', 'revision_key', 'validation_snapshot'];
begin
  perform public.visual_infographic_require_admin(p_actor);
  select * into post from public.blog_posts where id = p_blog_post_id for update;
  if not found or post.status <> 'draft' or post.editorial_metadata->>'editorial_version' is distinct from 'editorial-v2' then
    raise exception 'Se requiere un borrador editorial-v2';
  end if;
  select * into composition from public.visual_infographic_versions
    where infographic_id = p_id and version = p_version for update;
  if not found then raise exception 'Infografia inexistente'; end if;
  perform public.visual_infographic_lock_resources(p_id, p_version);
  if (select state from public.visual_infographic_reviews where infographic_id = p_id and infographic_version = p_version order by id desc limit 1)
      is distinct from 'approved' or not public.visual_infographic_resources_eligible(p_id, p_version)
    or composition.origin->>'blogPostId' is distinct from p_blog_post_id::text
    or composition.origin->>'contentHash' is distinct from p_article #>> '{infographic_validation,content_hash}'
    or p_article #>> '{infographic_validation,valid}' is distinct from 'true'
    or p_article #>> '{visual_infographic,id}' is distinct from p_id
    or p_article #>> '{visual_infographic,version}' is distinct from p_version
    or p_article #>> '{visual_infographic,editorial_review}' is distinct from 'confirmed'
    or p_article #>> '{visual_infographic,editorial_review_actor}' is distinct from p_actor::text
    or p_article->>'infographic_url' is distinct from
      'https://www.aipetfriendly.ar/api/infographic?id=' || p_id || '&version=' || p_version || '&format=horizontal'
    or (p_article - v_excluded) is distinct from (post.editorial_metadata - v_excluded) then
    raise exception 'Infografia, articulo o revision incompatibles';
  end if;
  select * into result from public.save_blog_editorial_revision(p_blog_post_id, p_expected_hash, p_article);
  if result.id is distinct from p_blog_post_id or result.status is distinct from 'draft'
    or result.editorial_metadata->>'infographic_url' is distinct from p_article->>'infographic_url' then
    raise exception 'No se pudo asociar la infografia al borrador';
  end if;
  update public.visual_infographic_publications set is_current = false where blog_post_id = p_blog_post_id and is_current;
  insert into public.visual_infographic_publications(blog_post_id, infographic_id, infographic_version, format)
    values (p_blog_post_id, p_id, p_version, 'horizontal');
end;
$$;

create function public.guard_visual_blog_publication()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare association public.visual_infographic_publications%rowtype;
begin
  select * into association from public.visual_infographic_publications where blog_post_id = new.id and is_current;
  if not found then return new; end if;
  if old.status = 'published' and new.status = 'published'
    and (new.editorial_metadata->>'infographic_url' is distinct from old.editorial_metadata->>'infographic_url'
      or new.editorial_metadata->'visual_infographic' is distinct from old.editorial_metadata->'visual_infographic'
      or new.editorial_metadata->'validation_snapshot' is distinct from old.editorial_metadata->'validation_snapshot') then
    raise exception 'La infografia publicada requiere una revision nueva';
  end if;
  if new.status = 'published' and old.status is distinct from 'published' then
    if not exists (select 1 from public.visual_infographic_publication_tokens
      where blog_post_id = new.id and transaction_id = txid_current())
      or (select state from public.visual_infographic_reviews where infographic_id = association.infographic_id
        and infographic_version = association.infographic_version order by id desc limit 1) is distinct from 'approved'
      or not public.visual_infographic_resources_eligible(association.infographic_id, association.infographic_version)
      or new.editorial_metadata->>'infographic_url' is distinct from
        'https://www.aipetfriendly.ar/api/infographic?id=' || association.infographic_id || '&version=' || association.infographic_version || '&format=horizontal'
      or new.editorial_metadata #>> '{visual_infographic,id}' is distinct from association.infographic_id
      or new.editorial_metadata #>> '{visual_infographic,version}' is distinct from association.infographic_version then
      raise exception 'La infografia requiere comprobacion del servidor antes de publicar';
    end if;
  end if;
  return new;
end;
$$;
create trigger visual_infographic_blog_guard before update on public.blog_posts
  for each row execute function public.guard_visual_blog_publication();

create function public.service_publish_visual_blog(p_actor uuid, p_blog_post_id uuid, p_id text, p_version text, p_expected_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare current_token text;
begin
  perform public.visual_infographic_require_admin(p_actor);
  perform 1 from public.blog_posts where id = p_blog_post_id and status = 'draft' for update;
  if not found then raise exception 'Solo se puede publicar un borrador'; end if;
  select public.blog_editorial_revision_token(p_blog_post_id)->>'token' into current_token;
  if current_token is distinct from p_expected_hash then raise exception 'El borrador cambio: revisar antes de publicar'; end if;
  perform 1 from public.visual_infographic_publications where blog_post_id = p_blog_post_id
    and infographic_id = p_id and infographic_version = p_version and format = 'horizontal' and is_current for update;
  if not found then raise exception 'Asociacion de infografia inexistente'; end if;
  perform 1 from public.visual_infographic_versions where infographic_id = p_id and version = p_version for update;
  perform public.visual_infographic_lock_resources(p_id, p_version);
  insert into public.visual_infographic_publication_tokens values (p_blog_post_id, txid_current());
  update public.blog_posts set status = 'published' where id = p_blog_post_id and status = 'draft';
  if not found then raise exception 'Solo se puede publicar un borrador'; end if;
  update public.visual_infographic_publications set published_at = coalesce(published_at, now())
    where blog_post_id = p_blog_post_id and is_current;
  delete from public.visual_infographic_publication_tokens where blog_post_id = p_blog_post_id and transaction_id = txid_current();
end;
$$;

create function public.service_list_published_visual_infographics(p_actor uuid)
returns table (infographic_id text, version text, name text, blog_post_id uuid, blog_title text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  return query
    select v.infographic_id, v.version, v.name, b.id, b.title
    from public.visual_infographic_publications p
    join public.visual_infographic_versions v on v.infographic_id = p.infographic_id and v.version = p.infographic_version
    join public.blog_posts b on b.id = p.blog_post_id
    where public.service_get_published_visual_file(v.infographic_id, v.version, 'horizontal') is not null
      and public.service_get_published_visual_file(v.infographic_id, v.version, 'vertical') is not null
    group by v.infographic_id, v.version, v.name, b.id, b.title
    order by max(p.published_at) desc, v.infographic_id, v.version;
end;
$$;

create function public.service_create_visual_social_post(
  p_actor uuid, p_id text, p_version text, p_format text, p_caption text,
  p_scheduled_at timestamptz, p_platforms text[]
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_post_id uuid; v_platform text;
begin
  perform public.visual_infographic_require_admin(p_actor);
  if p_format not in ('horizontal', 'vertical') or p_format is null
    or public.service_get_published_visual_file(p_id, p_version, p_format) is null then
    raise exception 'Infografia no publicada o no aprobada';
  end if;
  if p_scheduled_at is null or p_platforms is null or cardinality(p_platforms) = 0 then
    raise exception 'Falta fecha o redes sociales';
  end if;
  insert into public.social_posts(media_url, media_type, caption, scheduled_at, status, source, created_by)
    values ('https://www.aipetfriendly.ar/api/infographic?id=' || p_id || '&version=' || p_version || '&format=' || p_format,
      'image', nullif(btrim(coalesce(p_caption, '')), ''), p_scheduled_at, 'scheduled', 'visual_infographic', p_actor)
    returning id into v_post_id;
  insert into public.visual_infographic_social_uses(social_post_id, infographic_id, infographic_version, format)
    values (v_post_id, p_id, p_version, p_format);
  foreach v_platform in array p_platforms loop
    if v_platform is null or v_platform not in ('facebook', 'instagram', 'youtube', 'tiktok') then
      raise exception 'Red social invalida: %', v_platform;
    end if;
    insert into public.social_post_targets(post_id, platform) values (v_post_id, v_platform)
      on conflict (post_id, platform) do nothing;
  end loop;
  return v_post_id;
end;
$$;

create function public.service_get_visual_social_file(p_post_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select public.service_get_published_visual_file(u.infographic_id, u.infographic_version, u.format)
  from public.visual_infographic_social_uses u
  join public.social_posts p on p.id = u.social_post_id
  where p.id = p_post_id and p.source = 'visual_infographic' and p.media_type = 'image'
    and p.media_url = 'https://www.aipetfriendly.ar/api/infographic?id=' || u.infographic_id
      || '&version=' || u.infographic_version || '&format=' || u.format
  limit 1;
$$;

create function public.guard_visual_social_post()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.source = 'visual_infographic'
    and (new.source is distinct from old.source or new.media_url is distinct from old.media_url
      or new.media_type is distinct from old.media_type) then
    raise exception 'La publicacion debe conservar el archivo y la composicion registrados';
  end if;
  if new.source = 'visual_infographic' or position('/api/infographic?' in coalesce(new.media_url, '')) > 0 then
    if new.status in ('draft', 'scheduled', 'processing') and public.service_get_visual_social_file(new.id) is null then
      raise exception 'Publicacion social de infografia sin asociacion o aprobacion';
    end if;
  end if;
  return null;
end;
$$;
create constraint trigger visual_infographic_social_guard
  after insert or update on public.social_posts deferrable initially deferred
  for each row execute function public.guard_visual_social_post();

create function public.record_visual_social_channel()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.visual_infographic_social_uses set channels = array_append(channels, new.platform)
    where social_post_id = new.post_id and not (new.platform = any(channels));
  return new;
end;
$$;
create trigger visual_infographic_social_channel after insert on public.social_post_targets
  for each row execute function public.record_visual_social_channel();

create function public.service_review_visual_infographic(
  p_actor uuid, p_id text, p_version text, p_state text, p_evidence text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  if p_state not in ('approved', 'rejected') or p_state is null
    or nullif(btrim(p_evidence), '') is null or length(p_evidence) > 4000 then
    raise exception 'Revision o evidencia invalida';
  end if;
  perform 1 from public.visual_infographic_versions where infographic_id = p_id and version = p_version for update;
  if not found then raise exception 'Infografia inexistente'; end if;
  perform public.visual_infographic_lock_resources(p_id, p_version);
  if p_state = 'approved' and (
    not public.visual_infographic_resources_eligible(p_id, p_version)
    or (select count(*) from public.visual_infographic_files where infographic_id = p_id and infographic_version = p_version) <> 2
  ) then raise exception 'Infografia incompleta o recursos no elegibles'; end if;
  insert into public.visual_infographic_reviews(infographic_id, infographic_version, state, evidence, actor)
    values (p_id, p_version, p_state, btrim(p_evidence), p_actor);
end;
$$;

revoke all on function public.visual_master_is_eligible(text,text),
  public.admin_register_visual_master_version(text,text,text,text,text,text,jsonb),
  public.admin_review_visual_master_version(text,text,text,text,text,text),
  public.admin_link_visual_master_dependency(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.admin_register_visual_master_version(text,text,text,text,text,text,jsonb),
  public.admin_review_visual_master_version(text,text,text,text,text,text),
  public.admin_link_visual_master_dependency(text,text,text,text,text) to authenticated;

revoke all on function public.visual_infographic_require_admin(uuid),
  public.guard_visual_private_object(),
  public.service_store_visual_object(uuid,text),
  public.service_read_visual_object(text),
  public.visual_infographic_resources_eligible(text,text),
  public.visual_infographic_lock_resources(text,text),
  public.visual_master_originals_bound(text,text),
  public.service_get_visual_resource(uuid,text,text),
  public.service_get_visual_resource_dependencies(uuid,text,text),
  public.service_bind_visual_original(uuid,text,text,text,text,text,integer,integer),
  public.service_register_visual_infographic(uuid,text,text,text,jsonb,jsonb,jsonb),
  public.service_get_visual_infographic(uuid,text,text),
  public.service_get_published_visual_file(text,text,text),
  public.service_list_visual_blog_candidates(uuid,uuid),
  public.service_attach_visual_blog(uuid,uuid,text,text,text,jsonb),
  public.service_publish_visual_blog(uuid,uuid,text,text,text),
  public.guard_visual_blog_publication(),
  public.service_list_published_visual_infographics(uuid),
  public.service_create_visual_social_post(uuid,text,text,text,text,timestamptz,text[]),
  public.service_get_visual_social_file(uuid),
  public.guard_visual_social_post(),
  public.record_visual_social_channel(),
  public.service_review_visual_infographic(uuid,text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.service_get_visual_resource(uuid,text,text),
  public.service_store_visual_object(uuid,text),
  public.service_read_visual_object(text),
  public.service_get_visual_resource_dependencies(uuid,text,text),
  public.service_bind_visual_original(uuid,text,text,text,text,text,integer,integer),
  public.service_register_visual_infographic(uuid,text,text,text,jsonb,jsonb,jsonb),
  public.service_get_visual_infographic(uuid,text,text),
  public.service_get_published_visual_file(text,text,text),
  public.service_list_visual_blog_candidates(uuid,uuid),
  public.service_attach_visual_blog(uuid,uuid,text,text,text,jsonb),
  public.service_publish_visual_blog(uuid,uuid,text,text,text),
  public.service_list_published_visual_infographics(uuid),
  public.service_create_visual_social_post(uuid,text,text,text,text,timestamptz,text[]),
  public.service_get_visual_social_file(uuid),
  public.service_review_visual_infographic(uuid,text,text,text,text) to service_role;

commit;
