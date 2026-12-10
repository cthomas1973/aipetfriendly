import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../visual-engine/catalog.mjs';
import { infographicContentHash } from '../api/cron/_blog-infographic.js';
import { validationSnapshotOf } from '../api/cron/_blog-editorial-pipeline.js';
import { reviewArticleSemantically } from '../api/cron/_blog-vet-review.js';
import { HOLIDAY_CONTENT, HOLIDAY_TITLE, HOLIDAY_VISUAL_PLAN } from './editorial/cat-holiday-revision.mjs';
import { uploadInfographicOriginal, bindInfographicResourceOriginal, registerRemoteInfographic,
  reviewRemoteInfographic, listBlogInfographics, previewBlogInfographic, attachBlogInfographic,
  publishBlogInfographic, listPublishedInfographics, scheduleInfographicSocialPost,
  readPublishedInfographic } from '../api/admin/_infographic-service.js';
import { verifyScheduledInfographic } from '../supabase/functions/_shared/visualInfographicSocial.mjs';
import { ART_DIRECTION_CHECKS } from '../visual-engine/art-direction.mjs';

const sql = async (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
const actor = '72000000-0000-4000-8000-000000000001';
const postId = '72000000-0000-4000-8000-000000000003';
const fingerprint = 'b'.repeat(64);
const artDirection = { editorialContent: 'Contenido', action: 'Acción', participants: 'Participantes', relationship: 'Relación',
  objects: 'Objetos', identity: 'Identidad', focus: 'Foco', gaze: 'Miradas', handsAndObjects: 'Manos',
  proportions: 'Proporciones', lighting: 'Luz', depth: 'Profundidad', variation: 'Variación', formats: {
    horizontal: { framing: 'General', perspective: 'Lateral', layout: 'Texto al lado', textSpace: 'Izquierda' },
    vertical: { framing: 'Medio', perspective: 'Tres cuartos', layout: 'Texto abajo', textSpace: 'Abajo' },
  } };
const artDirectionChecks = Object.fromEntries(ART_DIRECTION_CHECKS.map(({ id }) => [id, true]));

function adapter(db, objects) {
  const methods = {
    blog_editorial_revision_token: ['p_id'],
    service_get_visual_resource: ['p_actor', 'p_id', 'p_version'],
    service_get_visual_resource_dependencies: ['p_actor', 'p_id', 'p_version'],
    service_bind_visual_original: ['p_actor', 'p_id', 'p_version', 'p_path', 'p_sha256', 'p_format', 'p_width', 'p_height'],
    service_register_visual_infographic: ['p_actor', 'p_id', 'p_version', 'p_name', 'p_origin', 'p_resources', 'p_files'],
    service_get_visual_infographic: ['p_actor', 'p_id', 'p_version'],
    service_review_visual_infographic: ['p_actor', 'p_id', 'p_version', 'p_state', 'p_evidence'],
    service_list_visual_blog_candidates: ['p_actor', 'p_blog_post_id'],
    service_attach_visual_blog: ['p_actor', 'p_blog_post_id', 'p_id', 'p_version', 'p_expected_hash', 'p_article'],
    service_publish_visual_blog: ['p_actor', 'p_blog_post_id', 'p_id', 'p_version', 'p_expected_hash'],
    service_get_published_visual_file: ['p_id', 'p_version', 'p_format'],
    service_list_published_visual_infographics: ['p_actor'],
    service_create_visual_social_post: ['p_actor', 'p_id', 'p_version', 'p_format', 'p_caption', 'p_scheduled_at', 'p_platforms'],
    service_get_visual_social_file: ['p_post_id'],
    service_store_visual_object: ['p_actor', 'p_base64'],
    service_read_visual_object: ['p_path'],
  };
  const json = ['p_origin', 'p_resources', 'p_files', 'p_article'];
  return {
    async rpc(name, args) {
      try {
        if (name === 'service_read_visual_object' && objects.has(args.p_path)) {
          return { data: objects.get(args.p_path).toString('base64'), error: null };
        }
        const keys = methods[name];
        if (!keys) throw new Error(`RPC desconocida: ${name}`);
        const values = keys.map((key) => json.includes(key) ? JSON.stringify(args[key]) : args[key]);
        const placeholders = keys.map((key, index) => `$${index + 1}${json.includes(key) ? '::jsonb' : ''}`).join(',');
        const rows = ['service_get_visual_resource', 'service_get_visual_resource_dependencies',
          'service_list_visual_blog_candidates', 'service_list_published_visual_infographics'].includes(name);
        const result = await db.query(rows ? `select * from public.${name}(${placeholders})` :
          `select public.${name}(${placeholders}) as result`, values);
        return { data: rows ? result.rows : result.rows[0].result, error: null };
      } catch (error) { return { data: null, error }; }
    },
  };
}

describe('circuito editorial de infografias en PostgreSQL efimero', () => {
  it('conserva la revision editorial y conecta la composicion con las redes sin enviar contenido', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create schema auth;
        create function auth.uid() returns uuid language sql stable as $$
          select nullif(current_setting('test.uid',true),'')::uuid
        $$;
        create table public.admin_users(user_id uuid primary key);
        insert into public.admin_users values ('${actor}');
        create table public.blog_posts(id uuid primary key, status text, editorial_metadata jsonb, title text,
          content text, slug text, image_url text, meta_description text, source_name text,
          estimated_reading_time integer, generation_run_id uuid);
        create table public.blog_vet_review_grandfathered(post_id uuid, content_md5 text, title_md5 text, meta_md5 text);
        create table public.social_posts(id uuid primary key default gen_random_uuid(), status text, media_url text,
          source text, media_type text, caption text, scheduled_at timestamptz, created_by uuid);
        create table public.social_post_targets(post_id uuid references public.social_posts, platform text,
          unique(post_id,platform));
      `);
      await db.exec(await sql('063_blog_editorial_revisions.sql'));
      await db.exec('create trigger generated_blog_publication_guard before update on public.blog_posts for each row execute function public.guard_generated_blog_publication()');
      await db.exec(await sql('064_blog_revision_snapshot_fence.sql'));
      const vetMigration = await sql('076_blog_candidate_pipeline.sql');
      await db.exec(vetMigration.slice(vetMigration.indexOf('create function public.guard_blog_generated_post_vet_review_update()'),
        vetMigration.indexOf('create function public.admin_blog_generation_run_detail(')));
      await db.exec(await sql('077_visual_master_publication_guard.sql'));
      const article = {
        title: HOLIDAY_TITLE, content: HOLIDAY_CONTENT, slug: 'fixture', editorial_version: 'editorial-v2',
        visual_plan: structuredClone(HOLIDAY_VISUAL_PLAN), cover_url: 'https://example.test/cover.png',
        cover_alt: 'Portada original', meta_description: 'Organizá las vacaciones con instrucciones claras.',
        source_name: 'Fuente', tags: ['gatos'], quality: { ready: true, veterinaryReviewRequired: false },
        sources: [{ id: 'source', url: 'https://example.test/source', text_sha256: 'fixture' }],
        infographic_url: 'https://example.test/old.png', revision_key: 'original',
      };
      article.infographic_validation = { valid: true, content_hash: infographicContentHash(article) };
      article.validation_snapshot = validationSnapshotOf(article);
      article.vet_review = await reviewArticleSemantically(article, async () => ({
        requires_veterinary_validation: false, contains_clinical_advice: false, everyday_non_clinical: true, confidence: 0.95, issues: [],
      }));
      await db.query(`insert into public.blog_posts(id,status,editorial_metadata,title,content,slug,image_url,meta_description,source_name,generation_run_id)
        values ($1,'draft',$2::jsonb,$3,$4,$5,$6,$7,$8,$9)`, [postId, JSON.stringify(article),
        article.title, article.content, article.slug, article.cover_url, article.meta_description, article.source_name, actor]);
      const objects = new Map();
      const client = adapter(db, objects);
      const png = async (width, height) => sharp({ create: { width, height, channels: 3, background: '#abcdef' } }).png().toBuffer();
      const original = await png(8, 8), horizontal = await png(20, 10), vertical = await png(10, 20);
      await db.exec(`set role authenticated; select set_config('test.uid','${actor}',false)`);
      await db.query('select public.admin_register_visual_master_version($1,$2,$3,$4,$5,$6,$7::jsonb)',
        ['graphic-test', '1.0.0', 'Prueba', 'familia', sha256(original), fingerprint, '{}']);
      await db.exec('reset role; set role service_role');
      const upload = (bytes) => uploadInfographicOriginal(client, actor, { base64: bytes.toString('base64') });
      await expect(uploadInfographicOriginal(client, '72000000-0000-4000-8000-000000000002',
        { base64: original.toString('base64') })).rejects.toThrow('No autorizado');
      await expect(db.query('select * from public.visual_private_objects')).rejects.toThrow('permission denied');
      const originalFile = await upload(original), h = await upload(horizontal), v = await upload(vertical);
      expect(await upload(original)).toEqual(originalFile);
      await bindInfographicResourceOriginal(client, actor,
        { id: 'graphic-test', version: '1.0.0', ...originalFile });
      const composition = {
        id: 'infographic-test', version: '1.0.0', name: 'Prueba', artDirection,
        origin: { blogPostId: postId, contentHash: infographicContentHash((await client.rpc('blog_editorial_revision_token', { p_id: postId })).data.post.editorial_metadata) },
        resources: [{ id: 'graphic-test', version: '1.0.0', fingerprint, role: 'personaje' }],
        files: [{ ...h, format: 'horizontal' }, { ...v, format: 'vertical' }],
      };
      await expect(registerRemoteInfographic(client, actor, composition)).rejects.toThrow('no elegible');
      await db.exec(`reset role; set role authenticated; select set_config('test.uid','${actor}',false)`);
      for (const [kind, state] of [['visual', 'approved'], ['license', 'verified']]) {
        await db.query('select public.admin_review_visual_master_version($1,$2,$3,$4,$5,$6)',
          ['graphic-test', '1.0.0', fingerprint, kind, state, 'Evidencia de prueba']);
      }
      await db.exec('reset role; set role service_role');
      await registerRemoteInfographic(client, actor, composition);
      const selection = { blogPostId: postId, id: composition.id, version: composition.version };
      expect(await listBlogInfographics(client, actor, selection)).toEqual([]);
      await expect(previewBlogInfographic(client, actor, selection)).rejects.toThrow('no esta aprobada');
      await reviewRemoteInfographic(client, actor, { ...selection, state: 'approved', evidence: 'Revision visual', artDirectionChecks });
      expect(await listBlogInfographics(client, actor, selection)).toHaveLength(1);
      expect(Buffer.from(await previewBlogInfographic(client, actor, selection), 'base64')).toEqual(horizontal);
      await expect(attachBlogInfographic(client, actor, selection)).rejects.toThrow('requiere revisar');
      objects.set(h.path, vertical);
      await expect(attachBlogInfographic(client, actor, { ...selection, confirmEditorialReview: true })).rejects.toThrow('SHA-256');
      objects.delete(h.path);
      await attachBlogInfographic(client, actor, { ...selection, confirmEditorialReview: true });
      await db.exec('reset role');
      expect((await db.query('select count(*)::int as count from public.visual_private_objects')).rows[0].count).toBe(3);
      const draft = (await db.query('select * from public.blog_posts where id=$1', [postId])).rows[0];
      expect(draft.editorial_metadata.vet_review).toEqual(article.vet_review);
      expect(draft.image_url).toBe(article.cover_url);
      expect(draft.editorial_metadata.validation_snapshot.infographic_url).toBe(draft.editorial_metadata.infographic_url);
      expect((await db.query('select count(*)::int as count from public.blog_editorial_revisions')).rows[0].count).toBe(1);
      await expect(db.query("update public.blog_posts set status='published' where id=$1", [postId])).rejects.toThrow('comprobacion del servidor');
      await db.exec('set role service_role');
      await publishBlogInfographic(client, actor, selection);
      expect(await listPublishedInfographics(client, actor)).toHaveLength(1);
      for (const [format, bytes] of [['horizontal', horizontal], ['vertical', vertical]]) {
        expect((await readPublishedInfographic(client, { ...selection, format })).bytes).toEqual(bytes);
        const id = await scheduleInfographicSocialPost(client, actor,
          { ...selection, format, caption: null, scheduledAt: '2099-01-01T00:00:00Z', platforms: ['instagram'] });
        await verifyScheduledInfographic(client, { id, source: 'visual_infographic' });
        objects.set(format === 'horizontal' ? h.path : v.path, original);
        await expect(verifyScheduledInfographic(client, { id, source: 'visual_infographic' })).rejects.toThrow('SHA-256');
        objects.delete(format === 'horizontal' ? h.path : v.path);
      }
      await db.exec('reset role');
      await expect(db.query('update public.visual_private_objects set bytes = $1 where path = $2', [vertical, h.path])).rejects.toThrow('inmutables');
      await expect(db.query('delete from public.visual_private_objects where path = $1', [h.path])).rejects.toThrow('inmutables');
      expect((await db.query('select count(*)::int as count from public.visual_infographic_reviews')).rows[0].count).toBe(1);
      expect((await db.query('select format, channels from public.visual_infographic_social_uses order by format')).rows)
        .toEqual([{ format: 'horizontal', channels: ['instagram'] }, { format: 'vertical', channels: ['instagram'] }]);
      await db.query("update public.blog_posts set status='draft' where id=$1", [postId]);
      await db.exec('set role service_role');
      const next = { ...composition, version: '2.0.0' };
      await registerRemoteInfographic(client, actor, next);
      const nextSelection = { ...selection, version: next.version };
      await expect(previewBlogInfographic(client, actor, nextSelection)).rejects.toThrow('no esta aprobada');
      await reviewRemoteInfographic(client, actor, { ...nextSelection, state: 'approved', evidence: 'Revision nueva', artDirectionChecks });
      await attachBlogInfographic(client, actor, { ...nextSelection, confirmEditorialReview: true });
      await publishBlogInfographic(client, actor, nextSelection);
      expect((await readPublishedInfographic(client, { ...selection, format: 'horizontal' })).bytes).toEqual(horizontal);
      await db.exec('reset role');
      expect((await db.query('select infographic_version, is_current from public.visual_infographic_publications order by infographic_version')).rows)
        .toEqual([{ infographic_version: '1.0.0', is_current: false }, { infographic_version: '2.0.0', is_current: true }]);
    } finally { await db.close(); }
  }, 120000);
});
