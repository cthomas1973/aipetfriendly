import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const migration = await readFile(new URL('../supabase/migrations/079_blog_draft_infographic_pending.sql', import.meta.url), 'utf8');
const runId = '79000000-0000-4000-8000-000000000001';
const token = '79000000-0000-4000-8000-000000000002';

const payload = (overrides = {}) => ({
  title: 'Cómo elegir un transportador', slug: 'transportador', content: 'Texto del artículo con varias palabras para el borrador.', topic: 'cat-carrier',
  quality: { ready: true }, cover_url: 'https://example.test/cover.png', source_name: 'Fuente', meta_description: 'Meta',
  sources: [{ id: 's1', url: 'https://example.test/s', text: 'texto interno' }], ...overrides,
});

async function setup(article, db = new PGlite()) {
  await db.exec(`
    drop table if exists public.blog_posts, public.blog_generation_state, public.blog_generation_runs cascade;
    create schema if not exists public;
    create table public.blog_posts(id uuid primary key default gen_random_uuid(), title text, slug text, content text, status text, image_url text,
      source_name text, estimated_reading_time integer, meta_description text, topic text, editorial_metadata jsonb, generation_run_id uuid, created_at timestamptz default now());
    create table public.blog_generation_state(singleton boolean primary key default true, active_run_id uuid, last_success_at timestamptz, next_eligible_at timestamptz);
    insert into public.blog_generation_state(singleton) values (true);
    create table public.blog_generation_runs(id uuid primary key, stage text, payload jsonb, lease_token uuid, lease_until timestamptz, completed_at timestamptz, error text);
  `);
  await db.exec(migration);
  await db.query(`insert into public.blog_generation_runs(id, stage, payload, lease_token, lease_until) values ($1,'finalize',$2::jsonb,$3, now() + interval '5 minutes')`,
    [runId, JSON.stringify(article), token]);
  return db;
}
const shared = new PGlite();
const refuses = async (article) => {
  await setup(article, shared);
  await expect(shared.query('select * from public.finish_blog_generation($1,$2)', [runId, token])).rejects.toThrow('Borrador incompleto');
};

describe('migracion 079: borrador con infografia pendiente', () => {
  it('crea el borrador con la infografia pendiente y sin URL', async () => {
    const db = await setup(payload({ infographic_url: '', infographic_validation: { valid: false, pending: true, content_hash: 'abc' } }), shared);
    const { rows } = await db.query('select * from public.finish_blog_generation($1,$2)', [runId, token]);
    expect(rows[0]).toMatchObject({ status: 'draft', slug: 'transportador' });
    expect(rows[0].editorial_metadata.infographic_validation).toMatchObject({ valid: false, pending: true });
    expect(rows[0].editorial_metadata.infographic_url).toBe('');
    expect(rows[0].editorial_metadata.sources[0].text).toBeUndefined();
  });

  it('sigue rechazando un borrador sin URL que no esté marcado como pendiente', async () => {
    for (const infographic_validation of [undefined, { valid: false }, { valid: true }, { valid: false, pending: false }]) {
      await refuses(payload({ infographic_url: '', ...(infographic_validation ? { infographic_validation } : {}) }));
    }
  }, 30000);

  it('mantiene el resto de las exigencias: calidad, portada y fuentes', async () => {
    const pending = { infographic_url: '', infographic_validation: { valid: false, pending: true } };
    for (const broken of [{ quality: { ready: false } }, { cover_url: '' }, { sources: [] }]) await refuses(payload({ ...pending, ...broken }));
  }, 30000);

  it('un borrador con infografia ya generada se crea como antes', async () => {
    const db = await setup(payload({ infographic_url: 'https://example.test/i.png', infographic_validation: { valid: true } }), shared);
    const { rows } = await db.query('select * from public.finish_blog_generation($1,$2)', [runId, token]);
    expect(rows[0]).toMatchObject({ status: 'draft' });
  });
});

