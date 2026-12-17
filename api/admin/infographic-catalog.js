import { createClient } from '@supabase/supabase-js';
import { getEnvOrThrow, getSupabaseAdminClient, sendJson } from '../cron/generate-blog-post.js';
import publicInfographicHandler from './_infographic-public.js';
import { bindInfographicResourceOriginal, listPublishedInfographics, registerRemoteInfographic,
  reviewRemoteInfographic, scheduleInfographicSocialPost, listBlogInfographics, previewBlogInfographic,
  previewAssociatedInfographic, attachBlogInfographic, publishBlogInfographic, uploadInfographicOriginal,
  getBlogInfographicContext } from './_infographic-service.js';
import { composeInfographic, generateScene, getProductionState, preparePlan, previewComposition, previewScene,
  reviewScene } from './_infographic-production.js';

// La generación de una escena con IA tarda ~25 s; se pide el máximo del plan Hobby.
export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method === 'GET') return publicInfographicHandler(req, res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Metodo no permitido' });
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return sendJson(res, 401, { error: 'Falta autenticacion' });

  try {
    const auth = createClient(getEnvOrThrow('SUPABASE_URL'), getEnvOrThrow('VITE_SUPABASE_ANON_KEY'));
    const { data: { user }, error: authError } = await auth.auth.getUser(token);
    if (authError || !user) return sendJson(res, 401, { error: 'Sesion invalida' });

    const admin = getSupabaseAdminClient();
    const { data: row, error: adminError } = await admin.from('admin_users')
      .select('user_id').eq('user_id', user.id).maybeSingle();
    if (adminError) throw new Error(`No se pudo verificar el rol administrador: ${adminError.message}`);
    if (!row) return sendJson(res, 403, { error: 'No autorizado' });

    const { action, input } = req.body || {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return sendJson(res, 400, { error: 'Faltan datos de la operacion' });
    }
    if (action === 'list-published') {
      return sendJson(res, 200, { infographics: await listPublishedInfographics(admin, user.id) });
    }
    if (action === 'list-blog') {
      return sendJson(res, 200, { infographics: await listBlogInfographics(admin, user.id, input) });
    }
    if (action === 'blog-context') {
      return sendJson(res, 200, await getBlogInfographicContext(admin, user.id, input));
    }
    if (action === 'preview-blog') {
      return sendJson(res, 200, { image: await previewBlogInfographic(admin, user.id, input) });
    }
    if (action === 'preview-associated') {
      return sendJson(res, 200, await previewAssociatedInfographic(admin, user.id, input));
    }
    if (action === 'upload') {
      return sendJson(res, 200, { file: await uploadInfographicOriginal(admin, user.id, input) });
    }
    if (action === 'schedule-social') {
      const postId = await scheduleInfographicSocialPost(admin, user.id, input);
      return sendJson(res, 200, { success: true, postId });
    }
    if (typeof action === 'string' && action.startsWith('production-')) {
      // Las decisiones de revisión usan la sesión del administrador: la base valida auth.uid().
      const userClient = createClient(getEnvOrThrow('SUPABASE_URL'), getEnvOrThrow('VITE_SUPABASE_ANON_KEY'), {
        auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
      });
      if (action === 'production-state') return sendJson(res, 200, await getProductionState(admin, user.id, input));
      if (action === 'production-prepare-plan') return sendJson(res, 200, await preparePlan(admin, user.id, input));
      if (action === 'production-generate-scene') return sendJson(res, 200, await generateScene(admin, userClient, user.id, input));
      if (action === 'production-preview-scene') return sendJson(res, 200, await previewScene(admin, user.id, input));
      if (action === 'production-review-scene') {
        await reviewScene(admin, userClient, user.id, input);
        return sendJson(res, 200, { success: true });
      }
      if (action === 'production-compose') return sendJson(res, 200, await composeInfographic(admin, user.id, input));
      if (action === 'production-preview-composition') return sendJson(res, 200, await previewComposition(admin, user.id, input));
    }
    const operations = {
      'bind-original': bindInfographicResourceOriginal,
      register: registerRemoteInfographic,
      review: reviewRemoteInfographic,
      'attach-blog': attachBlogInfographic,
      'publish-blog': publishBlogInfographic,
    };
    if (!Object.hasOwn(operations, action)) return sendJson(res, 400, { error: 'Operacion invalida' });
    await operations[action](admin, user.id, input);
    return sendJson(res, 200, { success: true });
  } catch (error) {
    console.error('Error en catalogo de infografias:', error);
    return sendJson(res, 500, { error: error instanceof Error ? error.message : 'Error del catalogo' });
  }
}
