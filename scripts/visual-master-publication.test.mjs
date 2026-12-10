import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const migration = await readFile(new URL('../supabase/migrations/077_visual_master_publication_guard.sql', import.meta.url), 'utf8');
const admin = '72000000-0000-4000-8000-000000000001';
const other = '72000000-0000-4000-8000-000000000002';
const hash = 'a'.repeat(64);
const fingerprint = 'b'.repeat(64);
const url = 'https://example.test/asset.png';
const legacyBlog = '72000000-0000-4000-8000-000000000003';
const draftBlog = '72000000-0000-4000-8000-000000000004';
const social = '72000000-0000-4000-8000-000000000005';

describe('esquema de infografias y compatibilidad', () => {
  it('protege las decisiones y no bloquea portadas ni publicaciones sociales habituales', async () => {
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
        create table public.blog_posts(id uuid primary key, status text, image_url text, editorial_metadata jsonb);
        create table public.social_posts(id uuid primary key, status text, media_url text, source text, media_type text);
        create table public.social_post_targets(post_id uuid references public.social_posts, platform text);
        insert into public.blog_posts values
          ('${legacyBlog}', 'published', 'https://example.test/legado.png', '{}'),
          ('${draftBlog}', 'draft', '${url}', '{}');
        insert into public.social_posts values ('${social}', 'scheduled', '${url}', null, 'image');
      `);
      await db.exec(migration);
      const register = (id, version) => db.query(
        'select public.admin_register_visual_master_version($1,$2,$3,$4,$5,$6,$7::jsonb)',
        [id, version, 'Prueba', 'familia', hash, fingerprint, '{}']);
      const review = (id, version, kind, state, evidence = 'Evidencia de prueba') => db.query(
        'select public.admin_review_visual_master_version($1,$2,$3,$4,$5,$6)',
        [id, version, fingerprint, kind, state, evidence]);
      await db.exec(`set role authenticated; select set_config('test.uid','${other}',false)`);
      await expect(register('graphic-test', '1.0.0')).rejects.toThrow('No autorizado');
      await expect(review('graphic-test', '1.0.0', 'license', 'verified')).rejects.toThrow('No autorizado');
      await expect(db.query('select * from public.visual_master_versions')).rejects.toThrow('permission denied');
      await expect(db.query('select * from public.visual_infographic_versions')).rejects.toThrow('permission denied');
      await db.exec('reset role; set role anon');
      await expect(register('graphic-test', '1.0.0')).rejects.toThrow('permission denied');
      await db.exec('reset role; set role authenticated');
      await db.exec(`select set_config('test.uid','${admin}',false)`);
      await register('graphic-test', '1.0.0');
      await register('graphic-test', '2.0.0');
      await register('graphic-dependency', '1.0.0');
      await db.query('select public.admin_link_visual_master_dependency($1,$2,$3,$4,$5)',
        ['graphic-test', '1.0.0', 'graphic-dependency', '1.0.0', 'personaje']);
      await expect(db.query('select public.admin_link_visual_master_dependency($1,$2,$3,$4,$5)',
        ['graphic-dependency', '1.0.0', 'graphic-test', '1.0.0', 'ciclo'])).rejects.toThrow('circular');
      await expect(review('graphic-test', '1.0.0', 'license', 'verified', '')).rejects.toThrow('evidencia');
      await db.exec('reset role');
      const eligible = async (version = '1.0.0') => (await db.query(
        'select public.visual_master_is_eligible($1,$2) as eligible', ['graphic-test', version])).rows[0].eligible;
      expect(await eligible()).toBe(false);
      await db.exec(`update public.blog_posts set editorial_metadata = '{}' where id = '${legacyBlog}'`);
      await db.exec(`update public.blog_posts set status = 'published' where id = '${draftBlog}'`);
      await db.exec(`update public.social_posts set status = 'processing' where id = '${social}'`);
      await db.exec(`set role authenticated; select set_config('test.uid','${admin}',false)`);
      await review('graphic-test', '1.0.0', 'visual', 'approved');
      await db.exec('reset role');
      expect(await eligible()).toBe(false);
      await db.exec(`set role authenticated; select set_config('test.uid','${admin}',false)`);
      await review('graphic-test', '1.0.0', 'license', 'verified');
      await db.exec('reset role');
      expect(await eligible()).toBe(false);
      await db.exec(`set role authenticated; select set_config('test.uid','${admin}',false)`);
      await review('graphic-dependency', '1.0.0', 'visual', 'approved');
      await review('graphic-dependency', '1.0.0', 'license', 'verified');
      await db.exec('reset role');
      expect(await eligible()).toBe(true);
      expect(await eligible('2.0.0')).toBe(false);
      await db.query(`insert into public.visual_infographic_versions
        (infographic_id, version, name, created_by) values ($1,$2,$3,$4)`,
        ['infographic-test', '1.0.0', 'Prueba', admin]);
      await db.query(`insert into public.visual_infographic_resources
        (infographic_id, infographic_version, resource_id, resource_version, fingerprint, role)
        values ($1,$2,$3,$4,$5,$6)`, ['infographic-test', '1.0.0', 'graphic-test', '1.0.0', fingerprint, 'personaje']);
      const vault = await db.query(`insert into public.visual_private_objects(path, sha256, bytes, created_by)
        select 'sha256/' || encode(sha256(convert_to(value, 'UTF8')), 'hex'),
          encode(sha256(convert_to(value, 'UTF8')), 'hex'), convert_to(value, 'UTF8'), $1
        from (values ('horizontal'), ('vertical')) files(value) returning path, sha256`, [admin]);
      for (const [index, format] of ['horizontal', 'vertical'].entries()) {
        await db.query(`insert into public.visual_infographic_files
          (infographic_id, infographic_version, format, storage_path, sha256, width, height)
          values ($1,$2,$3,$4,$5,$6,$7)`,
        ['infographic-test', '1.0.0', format, vault.rows[index].path, vault.rows[index].sha256,
          format === 'horizontal' ? 20 : 10, format === 'horizontal' ? 10 : 20]);
      }
      expect((await db.query('select infographic_id, infographic_version, format from public.visual_infographic_files order by format')).rows)
        .toEqual([{ infographic_id: 'infographic-test', infographic_version: '1.0.0', format: 'horizontal' },
          { infographic_id: 'infographic-test', infographic_version: '1.0.0', format: 'vertical' }]);
      await db.exec(`set role authenticated; select set_config('test.uid','${admin}',false)`);
      await review('graphic-test', '1.0.0', 'license', 'rejected');
      await db.exec('reset role');
      expect(await eligible()).toBe(false);
      await db.exec(`update public.social_posts set status = 'scheduled' where id = '${social}'`);
      expect((await db.query(`select status, image_url from public.blog_posts where id = '${legacyBlog}'`)).rows[0]).toEqual({
        status: 'published', image_url: 'https://example.test/legado.png',
      });
    } finally { await db.close(); }
  }, 120000);
});
