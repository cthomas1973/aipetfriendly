import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../visual-engine/catalog.mjs';
import { planToBatch } from '../visual-engine/plan-to-batch.mjs';
import { planElements, validateInfographicDraft } from '../api/cron/_blog-infographic-plan.js';
import { uploadInfographicOriginal, bindInfographicResourceOriginal } from '../api/admin/_infographic-service.js';
import { composeInfographic, generateScene, getProductionState, preparePlan, previewComposition, previewScene, reviewScene } from '../api/admin/_infographic-production.js';

const sql = async (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
const admin = '73000000-0000-4000-8000-000000000001';
const outsider = '73000000-0000-4000-8000-000000000002';
const postId = '73000000-0000-4000-8000-000000000003';
const env = { AI_API_KEY: 'sk-test-secret', BLOG_IMAGE_MODEL: 'gpt-image-2.6-sunburst' };

const raw = {
  title: 'Perdiste a tu perro', subtitle: 'Pasos para encontrarlo', footer: 'No pierdas la esperanza',
  steps: [['Actuá rápido', 'Buscalo en tu barrio', 'actua-rapido', 'outdoors'], ['Avisá a otros', 'Informá a tus vecinos', 'avisa-a-otros', 'outdoors'], ['Llamá a refugios', 'Y a veterinarias', 'llama-a-refugios', 'clinic']]
    .map(([heading, detail, key, setting]) => ({ heading, detail, scene: { key, action: `Una persona realiza el paso «${heading}» en un entorno cotidiano y seguro, con calma.`, setting, needs_person: true, pet_visible: false, objects: ['teléfono'] } })),
};
const { draft } = validateInfographicDraft(raw);
const planned = planElements(draft, 'dog');
const plan = { version: 1, status: 'proposed', species: 'dog', title: draft.title, subtitle: draft.subtitle, footer: draft.footer,
  steps: planned.steps, elements: { reused: planned.reused, missing: planned.missing }, estimated_generations: 6 };

function clients(db, uid) {
  const named = (args) => Object.keys(args).map((key, index) => `${key} => $${index + 1}${args[key] !== null && typeof args[key] === 'object' ? '::jsonb' : ''}`).join(', ');
  const call = (role) => async (name, args) => {
    try {
      await db.exec(`reset role; set role ${role}; select set_config('test.uid','${role === 'authenticated' ? uid : ''}',false)`);
      const values = Object.values(args).map((value) => (value !== null && typeof value === 'object' ? JSON.stringify(value) : value));
      if (name === 'blog_editorial_revision_token') {
        await db.exec('reset role');
        const result = await db.query('select jsonb_build_object($1::text, jsonb_build_object(\'post\', to_jsonb(b), \'token\', \'t\')) as result from public.blog_posts b where id = $2', ['x', args.p_id]);
        return { data: result.rows[0]?.result?.x ?? null, error: null };
      }
      const rows = ['service_get_visual_resource', 'service_get_visual_resource_dependencies', 'service_list_visual_scenes',
        'service_list_visual_article_compositions'].includes(name);
      const result = await db.query(rows ? `select * from public.${name}(${named(args)})` : `select public.${name}(${named(args)}) as result`, values);
      return { data: rows ? result.rows : result.rows[0].result, error: null };
    } catch (error) { return { data: null, error }; }
  };
  return { service: { rpc: call('service_role') }, user: { rpc: call('authenticated') } };
}

async function png(width, height, color) {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}

function provider(counter, behavior = 'ok') {
  return async (url, options) => {
    counter.calls += 1;
    if (behavior === 'error') return new Response(JSON.stringify({ error: { message: 'fallo sk-test-secret' } }), { status: 500, headers: { 'x-request-id': 'req_fail' } });
    const format = options.body.get('size') === '1536x1024' ? [1536, 1024] : [1024, 1536];
    const bytes = await png(format[0], format[1], counter.calls % 2 ? '#88aa66' : '#6688aa');
    return new Response(JSON.stringify({ data: [{ b64_json: bytes.toString('base64') }] }), { status: 200, headers: { 'x-request-id': `req_${counter.calls}` } });
  };
}

describe('producción de infografías desde Admin', () => {
  it('genera, revisa y compone sin repetir cobros ni aprobar por su cuenta', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create schema auth;
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
        create table public.admin_users(user_id uuid primary key);
        insert into public.admin_users values ('${admin}');
        create table public.blog_posts(id uuid primary key, status text, editorial_metadata jsonb, title text, content text);
        create table public.social_posts(id uuid primary key default gen_random_uuid(), status text, media_url text,
          source text, media_type text, caption text, scheduled_at timestamptz, created_by uuid, created_at timestamptz default now());
        create table public.social_post_targets(post_id uuid references public.social_posts, platform text, unique(post_id,platform));
      `);
      await db.exec(await sql('077_visual_master_publication_guard.sql'));
      await db.exec(await sql('078_visual_infographic_inactive_drafts.sql'));
      await db.exec(await sql('080_visual_scene_attempts.sql'));
      await db.exec(await sql('081_blog_infographic_plan_on_demand.sql'));
      await db.query('insert into public.blog_posts values ($1,$2,$3::jsonb,$4,$5)',
        [postId, 'draft', JSON.stringify({ editorial_version: 'editorial-v2', infographic_plan: plan, content: 'Texto', title: 'Qué hacer si perdiste a tu perro' }),
          'Qué hacer si perdiste a tu perro', 'Texto del artículo']);
      const { service, user } = clients(db, admin);
      const others = clients(db, outsider);

      // Referencias aprobadas con original privado, como las importadas a producción.
      const refs = [['char-human-trainer-young-adult', '#aa8866'], ['scene-living-room-default', '#ccbb99']];
      for (const [index, [id, color]] of refs.entries()) {
        const bytes = await png(16, 16, color);
        const fingerprint = String(index + 1).repeat(64);
        expect((await user.rpc('admin_register_visual_master_version', { p_id: id, p_version: '1.0.0', p_name: id, p_family: id,
          p_sha256: sha256(bytes), p_fingerprint: fingerprint, p_provenance: {} })).error).toBeNull();
        const file = await uploadInfographicOriginal(service, admin, { base64: bytes.toString('base64') });
        await bindInfographicResourceOriginal(service, admin, { id, version: '1.0.0', ...file });
        for (const kind of [['visual', 'approved'], ['license', 'verified']]) {
          expect((await user.rpc('admin_review_visual_master_version', { p_id: id, p_version: '1.0.0', p_fingerprint: fingerprint,
            p_kind: kind[0], p_state: kind[1], p_evidence: 'Evidencia de prueba' })).error).toBeNull();
        }
      }

      let state = await getProductionState(service, admin, { blogPostId: postId });
      expect(state).toMatchObject({ pendingImages: 6, canGenerate: true, canCompose: false, missingReferences: [] });
      const counter = { calls: 0 };
      const scene = { blogPostId: postId, sceneKey: 'actua-rapido', format: 'horizontal' };
      await expect(generateScene(service, user, admin, scene, { env, fetcher: provider(counter) })).rejects.toThrow('consume créditos');
      await expect(generateScene(service, user, outsiderAsActor(others), { ...scene, confirmCredits: true }, { env, fetcher: provider(counter) })).rejects.toThrow();
      expect(counter.calls).toBe(0);

      const created = await generateScene(service, user, admin, { ...scene, confirmCredits: true }, { env, fetcher: provider(counter) });
      expect(created).toMatchObject({ version: '1.0.0', format: 'horizontal' });
      expect(counter.calls).toBe(1);
      await expect(generateScene(service, user, admin, { ...scene, confirmCredits: true }, { env, fetcher: provider(counter) })).rejects.toThrow('ya fue generada');
      await expect(generateScene(service, user, admin, { ...scene, confirmCredits: true, regenerate: true }, { env, fetcher: provider(counter) })).rejects.toThrow('Solo se regenera');
      expect(counter.calls).toBe(1);

      // Un fallo del proveedor queda registrado, no filtra la clave y no se reintenta solo.
      const failing = { blogPostId: postId, sceneKey: 'actua-rapido', format: 'vertical', confirmCredits: true };
      await expect(generateScene(service, user, admin, failing, { env, fetcher: provider(counter, 'error') })).rejects.toThrow('HTTP 500');
      expect(counter.calls).toBe(2);
      state = await getProductionState(service, admin, { blogPostId: postId });
      const failed = state.scenes.find((item) => item.key === 'actua-rapido' && item.format === 'vertical');
      expect(failed).toMatchObject({ attempt: 'failed', visual: null });
      expect(failed.error).not.toContain('sk-test-secret');
      await expect(generateScene(service, user, admin, failing, { env, fetcher: provider(counter) })).rejects.toThrow('ya fue generada');
      const retried = await generateScene(service, user, admin, { ...failing, regenerate: true }, { env, fetcher: provider(counter) });
      expect(retried.version).toBe('1.1.0');

      for (const key of ['avisa-a-otros', 'llama-a-refugios']) {
        for (const format of ['horizontal', 'vertical']) {
          await generateScene(service, user, admin, { blogPostId: postId, sceneKey: key, format, confirmCredits: true }, { env, fetcher: provider(counter) });
        }
      }
      expect(counter.calls).toBe(7);
      state = await getProductionState(service, admin, { blogPostId: postId });
      expect(state.canCompose).toBe(false);
      expect(state.scenes.every((item) => item.attempt === 'registered' && item.visual === 'pending' && item.license === 'pending-verification')).toBe(true);
      await expect(composeInfographic(service, admin, { blogPostId: postId })).rejects.toThrow('aprobación visual y licencia');

      const preview = await previewScene(service, admin, { blogPostId: postId, id: state.scenes[0].id, version: state.scenes[0].version });
      expect(preview.mime).toBe('image/webp');
      await expect(previewScene(service, admin, { blogPostId: postId, id: 'scene-ajena', version: '1.0.0' })).rejects.toThrow('no pertenece');

      const first = state.scenes[0];
      await expect(reviewScene(service, user, admin, { blogPostId: postId, id: first.id, version: first.version, kind: 'visual', state: 'adjustments' }))
        .rejects.toThrow('Describí');
      await expect(reviewScene(service, user, admin, { blogPostId: postId, id: first.id, version: first.version, kind: 'license', state: 'verified' }))
        .rejects.toThrow('declaración');
      for (const item of state.scenes) {
        const base = { blogPostId: postId, id: item.id, version: item.version };
        await reviewScene(service, user, admin, { ...base, kind: 'visual', state: 'approved' });
        await reviewScene(service, user, admin, { ...base, kind: 'license', state: 'verified', declaration: true });
      }
      state = await getProductionState(service, admin, { blogPostId: postId });
      expect(state.canCompose).toBe(true);
      expect(state.compositions).toEqual([]);

      const composition = await composeInfographic(service, admin, { blogPostId: postId });
      expect(composition.version).toBe('1.0.0');
      state = await getProductionState(service, admin, { blogPostId: postId });
      expect(state.compositions).toMatchObject([{ id: composition.id, version: '1.0.0', approval: 'pending', eligible: true }]);
      for (const format of ['horizontal', 'vertical']) {
        const shown = await previewComposition(service, admin, { blogPostId: postId, ...composition, format });
        expect(shown).toMatchObject({ approval: 'pending' });
      }
      await expect(previewComposition(service, admin, { blogPostId: '73000000-0000-4000-8000-0000000000ff', ...composition, format: 'horizontal' })).rejects.toThrow();
      const again = await composeInfographic(service, admin, { blogPostId: postId });
      expect(again.version).toBe('1.1.0');
      await db.exec('reset role');
      const article = await db.query('select editorial_metadata, status from public.blog_posts where id = $1', [postId]);
      expect(article.rows[0].status).toBe('draft');
      expect(article.rows[0].editorial_metadata.visual_infographic).toBeUndefined();

      // Borrador sin plan (anterior al plan visual o con plan fallido): el plan se prepara a pedido, sin imágenes.
      const bareId = '74000000-0000-4000-8000-000000000004';
      await db.exec('reset role');
      await db.query('insert into public.blog_posts values ($1,$2,$3::jsonb,$4,$5)', [bareId, 'draft',
        JSON.stringify({ editorial_version: 'editorial-v2', infographic_url: 'https://example.test/vieja.png', infographic_validation: { valid: true },
          infographic_plan: { status: 'failed', error: 'Plan visual invalido: paso 2' }, species: 'dog' }), 'Otro artículo', 'Texto del otro artículo']);
      let bare = await getProductionState(service, admin, { blogPostId: bareId });
      expect(bare).toMatchObject({ needsPlan: true, planError: 'Plan visual invalido: paso 2', hasPreviousInfographic: true, plan: null, canGenerate: false, scenes: [] });
      const badRaw = { ...raw, steps: raw.steps.map((step) => ({ ...step, heading: 'Intercambiando olores' })) };
      const calls = [];
      await expect(preparePlan(service, admin, { blogPostId: bareId }, { requestJson: async (prompt) => { calls.push(prompt); return badRaw; } })).rejects.toThrow('Plan visual invalido');
      expect(calls).toHaveLength(3);
      bare = await getProductionState(service, admin, { blogPostId: bareId });
      expect(bare.needsPlan).toBe(true);
      await expect(preparePlan(service, outsider, { blogPostId: bareId }, { requestJson: async () => raw })).rejects.toThrow();
      expect(await preparePlan(service, admin, { blogPostId: bareId }, { requestJson: async () => raw })).toEqual({ steps: 3, missingElements: 0 });
      bare = await getProductionState(service, admin, { blogPostId: bareId });
      expect(bare).toMatchObject({ needsPlan: false, canReplacePlan: true, pendingImages: 6, canGenerate: true });
      await db.exec('reset role');
      const untouched = await db.query('select content, title, editorial_metadata->>\'infographic_url\' as url, editorial_metadata->\'infographic_validation\' as validation from public.blog_posts where id = $1', [bareId]);
      expect(untouched.rows[0]).toMatchObject({ content: 'Texto del otro artículo', title: 'Otro artículo', url: 'https://example.test/vieja.png', validation: { valid: true } });
      // Con una escena ya generada el plan deja de poder reemplazarse.
      await generateScene(service, user, admin, { blogPostId: bareId, sceneKey: 'actua-rapido', format: 'horizontal', confirmCredits: true }, { env, fetcher: provider(counter) });
      await expect(preparePlan(service, admin, { blogPostId: bareId }, { requestJson: async () => raw })).rejects.toThrow('el plan no se reemplaza');
      expect((await getProductionState(service, admin, { blogPostId: bareId })).canReplacePlan).toBe(false);
    } finally { await db.close(); }
  }, 120_000);
});

function outsiderAsActor() { return outsider; }
