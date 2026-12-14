begin;

-- La infografia definitiva se compone y se aprueba en Admin con los elementos del Visual Engine.
-- Un borrador generado puede crearse con la infografia pendiente (sin URL); sigue sin poder publicarse:
-- guard_generated_blog_publication exige infographic_url y infographic_validation.valid = true.
-- Unico cambio respecto de la version vigente: la condicion de infographic_url.
create or replace function public.finish_blog_generation(p_id uuid, p_token uuid)
returns public.blog_posts language plpgsql security definer set search_path = public as $$
declare
  run_row public.blog_generation_runs%rowtype;
  article jsonb;
  public_metadata jsonb;
  post_row public.blog_posts%rowtype;
begin
  perform 1 from public.blog_generation_state where singleton for update;
  select * into run_row from public.blog_generation_runs where id = p_id for update;
  select * into post_row from public.blog_posts where generation_run_id = p_id;
  if found then return post_row; end if;
  if run_row.lease_token is distinct from p_token or run_row.lease_until < now() or run_row.stage <> 'finalize' then raise exception 'Reserva de generacion invalida'; end if;
  article := run_row.payload;
  if article #>> '{quality,ready}' is distinct from 'true'
    or coalesce(article->>'cover_url', '') = ''
    or (coalesce(article->>'infographic_url', '') = '' and article #>> '{infographic_validation,pending}' is distinct from 'true')
    or jsonb_array_length(coalesce(article->'sources', '[]'::jsonb)) < 1 then raise exception 'Borrador incompleto'; end if;
  if exists (select 1 from public.blog_posts where lower(btrim(title)) = lower(btrim(article->>'title'))
    or slug = article->>'slug' or md5(content) = md5(article->>'content')
    or (topic = article->>'topic' and created_at > now() - interval '90 days')) then raise exception 'Articulo duplicado'; end if;
  public_metadata := jsonb_set(article, '{sources}', (select jsonb_agg(source - 'text') from jsonb_array_elements(article->'sources') source));
  insert into public.blog_posts(title, slug, content, status, image_url, source_name, estimated_reading_time, meta_description, topic, editorial_metadata, generation_run_id)
  values (article->>'title', article->>'slug', article->>'content', 'draft', article->>'cover_url', article->>'source_name',
    greatest(1, ceil(array_length(regexp_split_to_array(article->>'content', '\s+'), 1) / 200.0)::integer),
    article->>'meta_description', article->>'topic', public_metadata, p_id) returning * into post_row;
  update public.blog_generation_runs set stage = 'complete', completed_at = now(), lease_token = null, lease_until = null, error = null where id = p_id;
  update public.blog_generation_state set active_run_id = null, last_success_at = now(), next_eligible_at = now() + interval '36 hours' where singleton;
  return post_row;
end;
$$;

commit;
