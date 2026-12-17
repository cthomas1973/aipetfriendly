-- Permite preparar desde Admin el plan visual de un borrador que todavía no tiene infografía asociada.
-- Solo escribe editorial_metadata.infographic_plan: no toca texto, fuentes, portada ni la infografía vigente.
begin;

create function public.service_set_blog_infographic_plan(p_actor uuid, p_blog_post_id uuid, p_plan jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.visual_infographic_require_admin(p_actor);
  if jsonb_typeof(p_plan) is distinct from 'object' or p_plan->>'status' is distinct from 'proposed' then
    raise exception 'Plan visual inválido';
  end if;
  if exists (select 1 from public.visual_scene_attempts where blog_post_id = p_blog_post_id) then
    raise exception 'Ya hay escenas generadas para este borrador: el plan no se reemplaza';
  end if;
  update public.blog_posts
    set editorial_metadata = jsonb_set(editorial_metadata, '{infographic_plan}', p_plan, true)
    where id = p_blog_post_id and status = 'draft'
      and editorial_metadata->>'editorial_version' = 'editorial-v2'
      and editorial_metadata->'visual_infographic' is null;
  if not found then
    raise exception 'Solo se prepara el plan de borradores editoriales sin infografía asociada';
  end if;
end;
$$;

revoke all on function public.service_set_blog_infographic_plan(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.service_set_blog_infographic_plan(uuid,uuid,jsonb) to service_role;

commit;
