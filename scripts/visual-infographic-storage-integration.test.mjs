import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../visual-engine/catalog.mjs';
import { bindInfographicResourceOriginal, listPublishedInfographics, readPublishedInfographic, registerRemoteInfographic,
  reviewRemoteInfographic, scheduleInfographicSocialPost, uploadInfographicOriginal } from '../api/admin/_infographic-service.js';
import { verifyScheduledInfographic } from '../supabase/functions/_shared/visualInfographicSocial.mjs';
import { ART_DIRECTION_CHECKS } from '../visual-engine/art-direction.mjs';

const migration = await readFile(new URL('../supabase/migrations/077_visual_master_publication_guard.sql', import.meta.url), 'utf8');
const draftMigration = await readFile(new URL('../supabase/migrations/078_visual_infographic_inactive_drafts.sql', import.meta.url), 'utf8');
const admin = '72000000-0000-4000-8000-000000000001';
const other = '72000000-0000-4000-8000-000000000002';
const fingerprint = 'b'.repeat(64);
const artDirection = { editorialContent: 'Contenido', action: 'Acción', participants: 'Participantes', relationship: 'Relación',
  objects: 'Objetos', identity: 'Identidad', focus: 'Foco', gaze: 'Miradas', handsAndObjects: 'Manos',
  proportions: 'Proporciones', lighting: 'Luz', depth: 'Profundidad', variation: 'Variación', formats: {
    horizontal: { framing: 'General', perspective: 'Lateral', layout: 'Texto al lado', textSpace: 'Izquierda' },
    vertical: { framing: 'Medio', perspective: 'Tres cuartos', layout: 'Texto abajo', textSpace: 'Abajo' },
  } };
const artDirectionChecks = Object.fromEntries(ART_DIRECTION_CHECKS.map(({ id }) => [id, true]));

function service(db, objects) {
  const methods = {
    service_get_visual_resource: ['p_actor', 'p_id', 'p_version'],
    service_get_visual_resource_dependencies: ['p_actor', 'p_id', 'p_version'],
    service_bind_visual_original: ['p_actor', 'p_id', 'p_version', 'p_path', 'p_sha256', 'p_format', 'p_width', 'p_height'],
    service_register_visual_infographic: ['p_actor', 'p_id', 'p_version', 'p_name', 'p_origin', 'p_resources', 'p_files'],
    service_get_visual_infographic: ['p_actor', 'p_id', 'p_version'],
    service_get_published_visual_file: ['p_id', 'p_version', 'p_format'],
    service_list_published_visual_infographics: ['p_actor'],
    service_create_visual_social_post: ['p_actor', 'p_id', 'p_version', 'p_format', 'p_caption', 'p_scheduled_at', 'p_platforms', 'p_draft'],
    service_get_visual_social_file: ['p_post_id'],
    service_review_visual_infographic: ['p_actor', 'p_id', 'p_version', 'p_state', 'p_evidence'],
    service_store_visual_object: ['p_actor', 'p_base64'],
    service_read_visual_object: ['p_path'],
  };
  return {
    rpc: async (name, args) => {
      try {
        if (name === 'service_read_visual_object' && objects.has(args.p_path)) {
          return { data: objects.get(args.p_path).toString('base64'), error: null };
        }
        const keys = methods[name];
        if (!keys) throw new Error('RPC desconocida');
        const values = keys.map((key) => ['p_origin', 'p_resources', 'p_files'].includes(key) ? JSON.stringify(args[key]) : args[key]);
        const placeholders = keys.map((key, index) => `$${index + 1}${['p_origin', 'p_resources', 'p_files'].includes(key) ? '::jsonb' : ''}`).join(',');
        const returnsRows = ['service_get_visual_resource', 'service_get_visual_resource_dependencies',
          'service_list_published_visual_infographics'].includes(name);
        const sql = returnsRows ? `select * from public.${name}(${placeholders})` : `select public.${name}(${placeholders}) as result`;
        const result = await db.query(sql, values);
        return { data: returnsRows ? result.rows : result.rows[0].result, error: null };
      } catch (error) { return { data: null, error }; }
    },
  };
}

describe('registro remoto con verificacion de Storage', () => {
  it('verifica bytes y requisitos antes del registro y de la aprobacion', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create schema auth;
        create function auth.uid() returns uuid language sql stable as $$
          select nullif(current_setting('test.uid',true),'')::uuid
        $$;
        create table public.admin_users(user_id uuid primary key);
        insert into public.admin_users values ('${admin}');
        create table public.blog_posts(id uuid primary key, status text, editorial_metadata jsonb, title text);
        create table public.social_posts(id uuid primary key default gen_random_uuid(), status text, media_url text,
          source text, media_type text, caption text, scheduled_at timestamptz, created_by uuid, created_at timestamptz default now());
        create table public.social_post_targets(post_id uuid references public.social_posts, platform text,
          unique(post_id,platform));
      `);
      await db.exec(migration);
      await db.exec(draftMigration);
      const png = async (width, height) => sharp({ create: { width, height, channels: 3, background: '#abcdef' } }).png().toBuffer();
      const original = await png(8, 8);
      const horizontal = await png(20, 10);
      const vertical = await png(10, 20);
      const objects = new Map();
      const client = service(db, objects);
      await db.exec(`set role authenticated; select set_config('test.uid','${admin}',false)`);
      await db.query('select public.admin_register_visual_master_version($1,$2,$3,$4,$5,$6,$7::jsonb)',
        ['graphic-test', '1.0.0', 'Prueba', 'familia', sha256(original), fingerprint, '{}']);
      const reviewResource = (kind, state) => db.query(
        'select public.admin_review_visual_master_version($1,$2,$3,$4,$5,$6)',
        ['graphic-test', '1.0.0', fingerprint, kind, state, 'Evidencia de prueba']);
      const binding = { id: 'graphic-test', version: '1.0.0', path: `sha256/${sha256(original)}`, format: 'png', width: 8, height: 8 };
      await expect(bindInfographicResourceOriginal(client, admin, binding)).rejects.toThrow('permission denied');
      await db.exec('reset role; set role service_role');
      const upload = (bytes) => uploadInfographicOriginal(client, admin, { base64: bytes.toString('base64') });
      const originalFile = await upload(original), h = await upload(horizontal), v = await upload(vertical);
      await expect(bindInfographicResourceOriginal(client, other, binding)).rejects.toThrow('No autorizado');
      objects.set(originalFile.path, horizontal);
      await expect(bindInfographicResourceOriginal(client, admin, binding)).rejects.toThrow('SHA-256');
      objects.delete(originalFile.path);
      await bindInfographicResourceOriginal(client, admin, binding);
      const input = {
        id: 'infographic-test', version: '1.0.0', name: 'Prueba', origin: { articleId: 'fixture' }, artDirection,
        resources: [{ id: 'graphic-test', version: '1.0.0', fingerprint, role: 'personaje' }],
        files: [
          { ...h, format: 'horizontal' },
          { ...v, format: 'vertical' },
        ],
      };
      await expect(registerRemoteInfographic(client, admin, { ...input, artDirection: undefined })).rejects.toThrow('plan editorial');
      await expect(registerRemoteInfographic(client, admin, input)).rejects.toThrow('no elegible');
      await db.exec(`reset role; set role authenticated; select set_config('test.uid','${admin}',false)`);
      await reviewResource('visual', 'approved');
      await db.exec('reset role; set role service_role');
      await expect(registerRemoteInfographic(client, admin, input)).rejects.toThrow('no elegible');
      await db.exec(`reset role; set role authenticated; select set_config('test.uid','${admin}',false)`);
      await reviewResource('license', 'verified');
      await db.exec('reset role; set role service_role');
      objects.set(v.path, horizontal);
      await expect(registerRemoteInfographic(client, admin, input)).rejects.toThrow('SHA-256');
      objects.delete(v.path);
      await registerRemoteInfographic(client, admin, input);
      const get = () => client.rpc('service_get_visual_infographic', { p_actor: admin, p_id: input.id, p_version: input.version });
      expect((await get()).data).toMatchObject({ id: input.id, version: input.version, approval: 'pending' });
      await db.exec(`reset role;
        insert into public.blog_posts values ('72000000-0000-4000-8000-000000000003', 'published',
          '{"editorial_version":"editorial-v2","infographic_url":"https://www.aipetfriendly.ar/api/infographic?id=infographic-test&version=1.0.0&format=horizontal","validation_snapshot":{"infographic_url":"https://www.aipetfriendly.ar/api/infographic?id=infographic-test&version=1.0.0&format=horizontal"}}', 'Articulo de prueba');
        insert into public.visual_infographic_publications(blog_post_id, infographic_id, infographic_version, format, published_at)
          values ('72000000-0000-4000-8000-000000000003','infographic-test','1.0.0','horizontal',now());
        set role service_role;`);
      const request = { id: input.id, version: input.version, format: 'horizontal' };
      expect(await readPublishedInfographic(client, request)).toBeNull();
      await expect(reviewRemoteInfographic(client, admin,
        { id: input.id, version: input.version, state: 'approved', evidence: 'Revision' })).rejects.toThrow('todos los criterios');
      objects.set(originalFile.path, horizontal);
      await expect(reviewRemoteInfographic(client, admin,
        { id: input.id, version: input.version, state: 'approved', evidence: 'Revision', artDirectionChecks })).rejects.toThrow('SHA-256');
      objects.delete(originalFile.path);
      objects.set(h.path, vertical);
      await expect(reviewRemoteInfographic(client, admin,
        { id: input.id, version: input.version, state: 'approved', evidence: 'Revision', artDirectionChecks })).rejects.toThrow('SHA-256');
      objects.delete(h.path);
      await reviewRemoteInfographic(client, admin,
        { id: input.id, version: input.version, state: 'approved', evidence: 'Revision', artDirectionChecks });
      const saved = (await get()).data;
      expect(saved.approval).toBe('approved');
      expect(saved.origin.artDirection.prompts.horizontal).toContain('sombras de contacto');
      expect(saved.files.map((file) => file.format).sort()).toEqual(['horizontal', 'vertical']);
      expect((await readPublishedInfographic(client, request)).bytes).toEqual(horizontal);
      expect((await readPublishedInfographic(client, { ...request, format: 'vertical' })).bytes).toEqual(vertical);
      expect(await listPublishedInfographics(client, admin)).toMatchObject([{ infographic_id: input.id, version: input.version }]);
      await expect(listPublishedInfographics(client, other)).rejects.toThrow('No autorizado');
      const social = { ...request, caption: 'Prueba', scheduledAt: '2099-01-01T00:00:00Z', platforms: ['instagram'] };
      const horizontalPost = await scheduleInfographicSocialPost(client, admin, social);
      expect(await scheduleInfographicSocialPost(client, admin, social)).toBe(horizontalPost);
      const verticalPost = await scheduleInfographicSocialPost(client, admin, { ...social, format: 'vertical' });
      const draftInput = { ...social, caption: 'Borrador sin activar', scheduledAt: undefined, saveAsDraft: true };
      const draftId = await scheduleInfographicSocialPost(client, admin, draftInput);
      expect(await scheduleInfographicSocialPost(client, admin, draftInput)).toBe(draftId);
      await expect(scheduleInfographicSocialPost(client, admin, { ...social, platforms: ['youtube'] })).rejects.toThrow('redes sociales invalidos');
      await verifyScheduledInfographic(client, { id: horizontalPost, source: 'visual_infographic' });
      await verifyScheduledInfographic(client, { id: verticalPost, source: 'visual_infographic' });
      await verifyScheduledInfographic({}, { source: 'blog_auto' });
      await db.exec('reset role');
      expect((await db.query('select status,scheduled_at from public.social_posts where id=$1', [draftId])).rows)
        .toEqual([{ status: 'draft', scheduled_at: null }]);
      expect((await db.query("select id from public.social_posts where status='scheduled' and scheduled_at<=now()")).rows).toEqual([]);
      await expect(db.query('insert into public.social_post_targets(post_id,platform) values($1,$2)', [draftId,'youtube']))
        .rejects.toThrow('solo admiten Facebook e Instagram');
      await db.query('delete from public.social_post_targets where post_id=$1', [draftId]);
      await db.query('delete from public.social_posts where id=$1', [draftId]);
      expect((await db.query('select social_post_id, format from public.visual_infographic_social_uses where social_post_id is not null order by format')).rows)
        .toEqual([{ social_post_id: horizontalPost, format: 'horizontal' }, { social_post_id: verticalPost, format: 'vertical' }]);
      expect((await db.query('select channels from public.visual_infographic_social_uses where social_post_id = $1', [verticalPost])).rows[0].channels)
        .toEqual(['instagram']);
      expect((await db.query('select post_id, platform from public.social_post_targets order by post_id')).rows)
        .toHaveLength(2);
      await expect(db.query(`insert into public.social_posts(status,media_url,media_type)
        values ('scheduled','https://www.aipetfriendly.ar/api/infographic?id=infographic-test&version=1.0.0&format=horizontal','image')`))
        .rejects.toThrow('sin asociacion');
      await db.exec('set role service_role');
      objects.set(v.path, horizontal);
      await expect(readPublishedInfographic(client, { ...request, format: 'vertical' })).rejects.toThrow('SHA-256');
      await expect(verifyScheduledInfographic(client, { id: verticalPost, source: 'visual_infographic' })).rejects.toThrow('SHA-256');
      await expect(scheduleInfographicSocialPost(client, admin, { ...social, format: 'vertical' })).rejects.toThrow('SHA-256');
      objects.delete(v.path);
      await db.exec('reset role');
      await expect(db.query(`update public.blog_posts set editorial_metadata = jsonb_set(editorial_metadata, '{validation_snapshot,infographic_url}', '"https://example.test/otra.png"')
          where id = '72000000-0000-4000-8000-000000000003'`)).rejects.toThrow('requiere una revision nueva');
      await db.query('delete from public.social_post_targets where post_id = $1', [horizontalPost]);
      await db.query('delete from public.social_posts where id = $1', [horizontalPost]);
      expect((await db.query(`select social_post_id, format, channels from public.visual_infographic_social_uses
        where social_post_id is null`)).rows).toEqual([
          { social_post_id: null, format: 'horizontal', channels: ['instagram'] },
          { social_post_id: null, format: 'horizontal', channels: ['instagram'] },
        ]);
      await db.exec('set role service_role');
      expect((await readPublishedInfographic(client, request)).bytes).toEqual(horizontal);
      await expect(registerRemoteInfographic(client, admin, input)).rejects.toThrow();
    } finally { await db.close(); }
  }, 120000);
});
