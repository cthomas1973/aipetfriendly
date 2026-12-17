// Producción de infografías desde Admin: genera las escenas del plan de un borrador, las deja para revisión humana
// y compone la infografía con las escenas aprobadas. No aprueba imágenes ni licencias por su cuenta, no modifica
// el artículo ni vincula nada: la aprobación y la vinculación siguen siendo acciones explícitas del administrador.
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { sha256 } from '../../visual-engine/catalog.mjs';
import { ART_DIRECTION_CHECKS, requestInfographicScene } from '../../visual-engine/art-direction.mjs';
import { referenceCrop } from '../../visual-engine/library-index.mjs';
import { planToBatch, slug, SCENE_VERSION } from '../../visual-engine/plan-to-batch.mjs';
import { createPublicationDerivative } from '../../visual-engine/publication-derivatives.mjs';
import { readVerifiedPrivateStorageImage } from '../../visual-engine/private-storage-integrity.mjs';
import { renderSceneInfographic } from '../../visual-engine/scene-infographic.mjs';
import { infographicContentHash, loadOfficialLogo } from '../cron/_blog-infographic.js';
import { buildInfographicPlan } from '../cron/_blog-infographic-plan.js';
import { bindInfographicResourceOriginal, registerRemoteInfographic, serviceOne, serviceResource, serviceRpc,
  uploadInfographicOriginal } from './_infographic-service.js';

const STORAGE_LIMIT = 3_225_000;
const SCENE_SIZES = { horizontal: [1536, 1024], vertical: [1024, 1536] };
const CONSENT = 'Autorización expresa del administrador en Admin: confirmó la cantidad de imágenes y que consumen créditos. Una llamada por escena, sin reintentos ni aprobación automática de imágenes o licencias.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^\d+\.\d+\.\d+$/;

const fail = (message) => { throw new Error(message); };
const compareVersions = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const nextMinor = (version) => { const [major, minor] = version.split('.').map(Number); return `${major}.${minor + 1}.0`; };

async function loadPost(client, blogPostId) {
  if (typeof blogPostId !== 'string' || !UUID.test(blogPostId)) fail('Artículo inválido');
  const { post } = serviceOne(await serviceRpc(client, 'blog_editorial_revision_token', { p_id: blogPostId }), 'Borrador');
  if (!post || post.status !== 'draft') fail('La infografía solo se produce para borradores');
  return { post, article: post.editorial_metadata ?? {} };
}

async function loadDraft(client, blogPostId) {
  const { post, article } = await loadPost(client, blogPostId);
  const plan = article.infographic_plan;
  if (plan?.status !== 'proposed' || !Array.isArray(plan.steps)) fail('El borrador no tiene un plan visual listo');
  return { post, plan, article };
}

function buildBatch(post, plan) {
  return planToBatch(plan, { articleId: post.id, articleName: post.title, batchId: post.id.slice(0, 8), consent: CONSENT });
}

async function listScenes(client, actor, blogPostId) {
  const rows = await serviceRpc(client, 'service_list_visual_scenes', { p_actor: actor, p_blog_post_id: blogPostId });
  return Array.isArray(rows) ? rows : [];
}

function latestBySceneId(rows) {
  const latest = new Map();
  for (const row of rows) {
    const current = latest.get(row.scene_id);
    if (!current || compareVersions(row.version, current.version) > 0) latest.set(row.scene_id, row);
  }
  return latest;
}

async function referenceStatus(client, actor, references) {
  const missing = [];
  for (const reference of references) {
    try {
      const row = serviceOne(await serviceRpc(client, 'service_get_visual_resource',
        { p_actor: actor, p_id: reference.id, p_version: reference.version }), 'Recurso');
      if (row.visual_status !== 'approved' || row.license_status !== 'verified' || !row.original_storage_path) missing.push(reference.id);
    } catch { missing.push(reference.id); }
  }
  return missing;
}

function uniqueReferences(batch) {
  const map = new Map();
  for (const scene of batch.scenes) for (const reference of scene.references) map.set(`${reference.id}@${reference.version}`, reference);
  return [...map.values()];
}

export async function getProductionState(client, actor, input) {
  const { post, article } = await loadPost(client, input?.blogPostId);
  const base = { blogPostId: post.id, checks: ART_DIRECTION_CHECKS.map((check) => (Array.isArray(check) ? { id: check[0], label: check[1] } : { id: check.id, label: check.label })),
    hasPreviousInfographic: article.infographic_validation?.valid === true && Boolean(article.infographic_url) && !article.visual_infographic };
  const stored = article.infographic_plan;
  if (stored?.status !== 'proposed' || !Array.isArray(stored.steps)) {
    return { ...base, needsPlan: true, planError: stored?.status === 'failed' ? String(stored.error ?? '').slice(0, 300) : null, plan: null,
      scenes: [], missingReferences: [], pendingImages: 0, canGenerate: false, canCompose: false, compositions: [] };
  }
  const plan = stored;
  const batch = buildBatch(post, plan);
  const rows = await listScenes(client, actor, post.id);
  const latest = latestBySceneId(rows);
  const scenes = batch.scenes.map((scene) => {
    const row = latest.get(scene.id);
    return { id: scene.id, key: scene.kind, format: scene.format, step: scene.step, version: row?.version ?? null,
      attempt: row?.attempt_status ?? null, attemptedAt: row?.attempted_at ?? null, error: row?.error ?? null, visual: row?.visual_status ?? null,
      license: row?.license_status ?? null, eligible: row?.eligible === true, hasOriginal: Boolean(row?.original_storage_path) };
  });
  const missingReferences = await referenceStatus(client, actor, uniqueReferences(batch));
  const compositions = await serviceRpc(client, 'service_list_visual_article_compositions', { p_actor: actor, p_blog_post_id: post.id });
  return {
    ...base, needsPlan: false, planError: null,
    plan: { title: plan.title, subtitle: plan.subtitle ?? null, steps: plan.steps.map((step) => ({
      key: step.scene.key, heading: step.heading, detail: step.detail, action: step.scene.action })) },
    scenes, missingReferences,
    pendingImages: scenes.filter((scene) => !scene.attempt).length,
    canGenerate: missingReferences.length === 0,
    canCompose: scenes.length > 0 && scenes.every((scene) => scene.eligible),
    compositions: (Array.isArray(compositions) ? compositions : []).map((row) => ({
      id: row.infographic_id, version: row.version, name: row.name, approval: row.approval, eligible: row.eligible })),
    canReplacePlan: rows.length === 0,
  };
}

// Prepara (o rehace, mientras no haya escenas generadas) el plan visual de un borrador. Usa el modelo de texto:
// no genera imágenes ni consume créditos de imagen, y no toca el texto ni la infografía vigente del artículo.
export async function preparePlan(client, actor, input, { requestJson } = {}) {
  const { post, article } = await loadPost(client, input?.blogPostId);
  if (article.visual_infographic) fail('El borrador ya tiene una infografía asociada');
  if (article.editorial_version !== 'editorial-v2') fail('Solo se prepara el plan de borradores editoriales');
  if ((await listScenes(client, actor, post.id)).length > 0) fail('Ya hay escenas generadas para este borrador: el plan no se reemplaza');
  const send = requestJson ?? (await import('../cron/_blog-editorial-pipeline.js')).requestEditorialJson;
  const startedAt = Date.now();
  // La función tiene 60 s: no se inicia otro intento si ya pasó la mayor parte del tiempo.
  const request = (prompt) => {
    if (Date.now() - startedAt > 30_000) throw new Error('Se agotó el tiempo preparando el plan; volvé a intentarlo');
    return send(prompt, { timeout: 20_000 });
  };
  const plan = await buildInfographicPlan({ ...article, title: post.title, content: post.content }, { requestJson: request, attempts: 3 });
  await serviceRpc(client, 'service_set_blog_infographic_plan', { p_actor: actor, p_blog_post_id: post.id, p_plan: plan });
  return { steps: plan.steps.length, missingElements: plan.elements.missing.length };
}

function providerConfig(env) {
  if (!env.AI_API_KEY?.trim()) fail('Falta AI_API_KEY para el proveedor de imágenes');
  const model = (env.BLOG_IMAGE_MODEL || env.AI_IMAGE_MODEL || 'gpt-image-2.6-sunburst').trim();
  if (!/^gpt-image-[a-z0-9.-]+$/.test(model) || /^gpt-image-1(?:$|[.-])/.test(model)) {
    fail('El modelo de imágenes configurado no es válido o fue retirado; actualizá BLOG_IMAGE_MODEL');
  }
  return { key: env.AI_API_KEY.trim(), model };
}

async function referenceImages(client, actor, references) {
  const images = [];
  for (const reference of references) {
    const row = serviceOne(await serviceRpc(client, 'service_get_visual_resource',
      { p_actor: actor, p_id: reference.id, p_version: reference.version }), 'Recurso');
    if (row.visual_status !== 'approved' || row.license_status !== 'verified' || !row.original_storage_path) {
      fail(`La referencia ${reference.id} no está aprobada con licencia verificada`);
    }
    const stored = await readVerifiedPrivateStorageImage(client, { path: row.original_storage_path, sha256: row.original_sha256,
      format: row.original_format, width: row.original_width, height: row.original_height });
    const crop = referenceCrop(reference.id, reference.version);
    const pipeline = sharp(stored.bytes);
    const bytes = await (crop ? pipeline.extract(crop) : pipeline).png().toBuffer();
    images.push({ ...reference, fingerprint: row.fingerprint, bytes, sha256: sha256(bytes) });
  }
  return images;
}

// Si el PNG excede el límite de carga se guarda sin pérdida (PNG optimizado o WebP lossless) con los mismos píxeles.
async function fitForStorage(bytes, format) {
  if (bytes.length <= STORAGE_LIMIT) return { bytes, evidence: null };
  try {
    const derivative = await createPublicationDerivative(bytes, { format, delivery: 'import' });
    if (derivative.bytes.length <= STORAGE_LIMIT) return { bytes: derivative.bytes, evidence: derivative.evidence };
  } catch { /* se prueba WebP sin pérdida */ }
  const webp = await sharp(bytes).webp({ lossless: true, effort: 6 }).toBuffer();
  const original = await sharp(bytes).ensureAlpha().raw().toBuffer();
  const copy = await sharp(webp).ensureAlpha().raw().toBuffer();
  if (webp.length > STORAGE_LIMIT || !original.equals(copy)) fail('La imagen generada no cabe en el límite de almacenamiento sin perder calidad');
  return { bytes: webp, evidence: { encoding: 'webp-lossless', sourceSha256: sha256(bytes), sha256: sha256(webp), byteLength: webp.length, pixelIdentical: true } };
}

async function requestOpenAiScene({ key, model, prompt, format, images, fetcher }) {
  const body = new FormData();
  body.set('model', model);
  body.set('prompt', prompt);
  body.set('n', '1');
  body.set('size', format === 'horizontal' ? '1536x1024' : '1024x1536');
  body.set('quality', 'low');
  body.set('output_format', 'png');
  images.forEach((image, index) => body.append('image[]', new Blob([image.bytes], { type: 'image/png' }), `referencia-${index + 1}.png`));
  let response;
  try {
    response = await fetcher('https://api.openai.com/v1/images/edits', {
      method: 'POST', headers: { Authorization: `Bearer ${key}` }, body, redirect: 'error', signal: AbortSignal.timeout(52_000),
    });
  } catch {
    fail('No se pudo completar la solicitud al proveedor; podría haber consumido créditos. No se reintentó.');
  }
  const requestId = response.headers.get('x-request-id');
  if (!response.ok) {
    let detail = '';
    try { detail = String((await response.json())?.error?.message ?? '').split(key).join('[redactado]').slice(0, 300); } catch { /* sin detalle */ }
    fail(`Proveedor de imagen HTTP ${response.status}${detail ? `: ${detail}` : ''}; no se reintentó`);
  }
  const data = await response.json();
  const encoded = data?.data?.[0]?.b64_json;
  if (data?.data?.length !== 1 || typeof encoded !== 'string' || encoded.length > 60_000_000) fail('El proveedor no devolvió una imagen válida; no se reintentó');
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length) fail('El proveedor devolvió una imagen vacía; no se reintentó');
  return { bytes, requestId: requestId && /^[a-z0-9_.-]{1,160}$/i.test(requestId) ? requestId : null };
}

export async function generateScene(client, userClient, actor, input, { env = process.env, fetcher = fetch } = {}) {
  if (input?.confirmCredits !== true) fail('Confirmá que la generación consume créditos de imagen');
  if (!['horizontal', 'vertical'].includes(input.format)) fail('Formato inválido');
  const provider = providerConfig(env);
  const { post, plan } = await loadDraft(client, input.blogPostId);
  const batch = buildBatch(post, plan);
  const scene = batch.scenes.find((entry) => entry.kind === input.sceneKey && entry.format === input.format);
  if (!scene) fail('La escena no pertenece al plan del borrador');
  const previous = latestBySceneId(await listScenes(client, actor, post.id)).get(scene.id);
  let version = SCENE_VERSION;
  if (previous) {
    if (input.regenerate !== true) fail('Esta escena ya fue generada; para pedir otra versión usá «Regenerar».');
    const staleReservation = previous.attempt_status === 'reserved' && Date.now() - Date.parse(previous.attempted_at) > 10 * 60 * 1000;
    const rejectedImage = previous.attempt_status === 'registered' && ['adjustments', 'rejected'].includes(previous.visual_status);
    if (previous.attempt_status !== 'failed' && !staleReservation && !rejectedImage) {
      fail('Solo se regenera una escena fallida, con ajustes pedidos o rechazada; si hay un intento en curso esperá unos minutos.');
    }
    version = nextMinor(previous.version);
  }
  const missing = await referenceStatus(client, actor, scene.references);
  if (missing.length) fail(`Faltan referencias aprobadas en producción: ${missing.join(', ')}`);

  const reserved = await serviceRpc(client, 'service_reserve_visual_scene_attempt', {
    p_actor: actor, p_blog_post_id: post.id, p_scene_id: scene.id, p_version: version, p_scene_key: scene.kind, p_format: scene.format });
  if (reserved !== true) fail('Esta escena ya tiene un intento de generación: no se repite para no cobrar dos veces.');

  let requestId = null;
  try {
    const images = await referenceImages(client, actor, scene.references);
    const brief = batch.brief(0, scene);
    const list = images.map((image, index) => `${index + 1}. ${image.id}@${image.version}: ${image.role}`).join('\n');
    brief.specificInstructions = [brief.specificInstructions,
      `Imágenes de referencia enviadas en este orden:\n${list}\nConservá la identidad de los personajes; usá las imágenes como referencia, sin reproducir sus fondos como recortes pegados.`].join('\n');
    let reviewedPrompt = '';
    const generated = await requestInfographicScene(brief, scene.format, {
      reviewRequest: async (request) => { reviewedPrompt = request.prompt;
        return { approved: true, evidence: 'Plan revisado automáticamente según el plan visual del borrador; no aprueba la imagen ni su licencia.' }; },
      generateScene: (request) => requestOpenAiScene({ key: provider.key, model: provider.model, prompt: request.prompt, format: scene.format, images, fetcher }),
    });
    requestId = generated.requestId;
    const metadata = await sharp(generated.bytes).metadata();
    const [width, height] = SCENE_SIZES[scene.format];
    if (metadata.format !== 'png' || metadata.width !== width || metadata.height !== height) fail('La imagen generada no tiene el formato esperado');
    const stored = await fitForStorage(generated.bytes, scene.format);
    const file = await uploadInfographicOriginal(client, actor, { base64: stored.bytes.toString('base64') });
    const fingerprint = createHash('sha256').update(`${scene.id}@${version}:${file.sha256}:${sha256(Buffer.from(reviewedPrompt))}`).digest('hex');
    const provenance = { importedFrom: 'admin-web', source: { origin: 'generated-image', tool: 'OpenAI Images API /images/edits', model: provider.model,
      generatedAt: new Date().toISOString(), requestId, consent: CONSENT, articleId: post.id, sceneKey: scene.kind, format: scene.format,
      generationRecord: reviewedPrompt, referenceInputs: images.map((image) => `${image.id}@${image.version}`),
      referenceSha256: images.map((image) => ({ id: image.id, version: image.version, sha256: image.sha256 })),
      ...(stored.evidence ? { storageDerivative: stored.evidence, generatedSha256: sha256(generated.bytes) } : {}) } };
    const registered = await userClient.rpc('admin_register_visual_master_version', { p_id: scene.id, p_version: version,
      p_name: `${plan.title} · ${scene.kind} · ${scene.format}`, p_family: scene.familyId, p_sha256: file.sha256, p_fingerprint: fingerprint, p_provenance: provenance });
    if (registered.error) fail(`No se pudo registrar la escena: ${registered.error.message}`);
    await bindInfographicResourceOriginal(client, actor, { id: scene.id, version, path: file.path, format: file.format, width: file.width, height: file.height });
    for (const image of images) {
      const linked = await userClient.rpc('admin_link_visual_master_dependency', { p_id: scene.id, p_version: version,
        p_dependency_id: image.id, p_dependency_version: image.version, p_role: image.role });
      if (linked.error) fail(`No se pudo vincular la referencia ${image.id}: ${linked.error.message}`);
    }
    await serviceRpc(client, 'service_finish_visual_scene_attempt', { p_actor: actor, p_scene_id: scene.id, p_version: version,
      p_status: 'registered', p_request_id: requestId, p_error: null });
    return { id: scene.id, version, format: scene.format };
  } catch (error) {
    const message = String(error?.message ?? error).split(provider.key).join('[redactado]').slice(0, 900);
    await serviceRpc(client, 'service_finish_visual_scene_attempt', { p_actor: actor, p_scene_id: scene.id, p_version: version,
      p_status: 'failed', p_request_id: requestId, p_error: message }).catch(() => {});
    throw new Error(message);
  }
}

async function articleScene(client, actor, input) {
  if (typeof input?.id !== 'string' || !VERSION.test(input?.version ?? '')) fail('Escena inválida');
  const rows = await listScenes(client, actor, input.blogPostId);
  const row = rows.find((item) => item.scene_id === input.id && item.version === input.version);
  if (!row) fail('La escena no pertenece a este artículo');
  return row;
}

async function privateImage(client, row) {
  const stored = await readVerifiedPrivateStorageImage(client, { path: row.original_storage_path ?? row.path, sha256: row.original_sha256 ?? row.sha256,
    format: row.original_format ?? row.format ?? 'png', width: row.original_width ?? row.width, height: row.original_height ?? row.height });
  return stored.bytes;
}

export async function previewScene(client, actor, input) {
  const row = await articleScene(client, actor, input);
  if (!row.original_storage_path) fail('La escena no tiene imagen registrada');
  const resource = await serviceResource(client, actor, input.id, input.version);
  const bytes = await privateImage(client, { ...row, original_sha256: resource.original_sha256, original_format: resource.original_format });
  const preview = await sharp(bytes).resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  return { image: preview.toString('base64'), mime: 'image/webp', width: row.original_width, height: row.original_height };
}

export async function reviewScene(client, userClient, actor, input, { now = () => new Date() } = {}) {
  const row = await articleScene(client, actor, input);
  if (!['visual', 'license'].includes(input.kind)) fail('Tipo de revisión inválido');
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 1500) : '';
  const stamp = now().toISOString();
  let state;
  let evidence;
  if (input.kind === 'visual') {
    state = input.state;
    if (!['approved', 'adjustments', 'rejected'].includes(state)) fail('Decisión visual inválida');
    if (state !== 'approved' && !note) fail('Describí qué hay que ajustar o por qué se rechaza');
    evidence = `Revisión visual humana del administrador en Admin (${stamp}).${note ? ` ${note}` : ''}`;
  } else {
    state = input.state;
    if (!['verified', 'rejected'].includes(state)) fail('Decisión de licencia inválida');
    if (!row.original_storage_path) fail('La escena no tiene imagen registrada');
    if (state === 'verified') {
      if (input.declaration !== true) fail('Confirmá la declaración de titularidad y uso comercial');
      const resource = await serviceResource(client, actor, input.id, input.version);
      const source = resource.provenance?.source ?? {};
      evidence = `Verificada en Admin el ${stamp} por el administrador (${actor}). OpenAI Services Agreement (sec. 4.1: el Customer posee el Output; sec. 4.3: responde por Input y uso). Método: ${source.tool ?? 'OpenAI Images API'}, modelo ${source.model ?? 'desconocido'}, generado ${source.generatedAt ?? 'sin fecha'}, solicitud ${source.requestId ?? 'sin id'}, un único intento; SHA-256 del original ${resource.original_sha256}. Inputs (propios de AiPetFriendly, con licencia verificada): ${(source.referenceInputs ?? []).join(', ') || 'ninguno'}. Declaración expresa del administrador: la cuenta/organización de la API key es suya o representa a AiPetFriendly, aceptó el Services Agreement y está autorizado al uso comercial en web, blog y redes. No se afirma exclusividad ni ausencia de derechos de terceros. Independiente de la aprobación visual.`;
    } else {
      if (!note) fail('Describí por qué se rechaza la licencia');
      evidence = `Licencia rechazada por el administrador en Admin (${stamp}). ${note}`;
    }
  }
  const resource = await serviceResource(client, actor, input.id, input.version);
  const result = await userClient.rpc('admin_review_visual_master_version', { p_id: input.id, p_version: input.version,
    p_fingerprint: resource.fingerprint, p_kind: input.kind, p_state: state, p_evidence: evidence });
  if (result.error) fail(`No se pudo registrar la decisión: ${result.error.message}`);
}

export async function composeInfographic(client, actor, input) {
  const { post, plan, article } = await loadDraft(client, input?.blogPostId);
  const batch = buildBatch(post, plan);
  const latest = latestBySceneId(await listScenes(client, actor, post.id));
  const rows = batch.scenes.map((scene) => ({ scene, row: latest.get(scene.id) }));
  if (rows.some(({ row }) => !row || row.eligible !== true)) fail('Todas las escenas deben tener aprobación visual y licencia verificada');
  const existing = await serviceRpc(client, 'service_list_visual_article_compositions', { p_actor: actor, p_blog_post_id: post.id });
  const id = `infographic-${slug(post.title).slice(0, 50)}-${post.id.slice(0, 8)}`;
  const versions = (Array.isArray(existing) ? existing : []).filter((row) => row.infographic_id === id).map((row) => row.version);
  const version = versions.length ? nextMinor([...versions].sort(compareVersions).at(-1)) : '1.0.0';
  const item = { ...batch.articles[0], id, name: post.title };
  const logo = await loadOfficialLogo();
  const formats = {};
  const layouts = {};
  for (const format of ['horizontal', 'vertical']) {
    const scenes = [];
    for (const { scene, row } of rows.filter(({ scene: entry }) => entry.format === format)) {
      const resource = await serviceResource(client, actor, scene.id, row.version);
      scenes.push(await privateImage(client, { ...row, original_sha256: resource.original_sha256, original_format: resource.original_format }));
    }
    const image = await renderSceneInfographic(item, format, { scenes, logo });
    const fitted = await fitForStorage(image.bytes, format);
    const file = await uploadInfographicOriginal(client, actor, { base64: fitted.bytes.toString('base64') });
    formats[format] = { ...file, format };
    layouts[format] = image.evidence;
  }
  const resources = rows.map(({ scene, row }) => ({ id: scene.id, version: row.version, fingerprint: row.fingerprint,
    role: `escena integrada ${scene.format}: ${plan.steps[scene.step].heading}` }));
  await registerRemoteInfographic(client, actor, { id, version, name: post.title, artDirection: batch.brief(0, batch.scenes[0]),
    resources, files: ['horizontal', 'vertical'].map((format) => formats[format]),
    origin: { type: 'blog-article', articleId: post.id, blogPostId: post.id, articleTitle: post.title,
      contentSha256: sha256(Buffer.from(post.content)), contentHash: infographicContentHash(article),
      snapshot: `Borrador leído de producción el ${new Date().toISOString()}`, editorialWarnings: [],
      intendedUses: ['Blog: horizontal', 'Redes: horizontal', 'Redes: vertical'],
      formats: { horizontal: ['blog', 'facebook', 'instagram'], vertical: ['facebook', 'instagram'] },
      layouts, automaticQualityApproval: false, createdFrom: 'admin-web' } });
  return { id, version };
}

export async function previewComposition(client, actor, input) {
  if (!['horizontal', 'vertical'].includes(input?.format)) fail('Formato inválido');
  const record = serviceOne(await serviceRpc(client, 'service_get_visual_infographic',
    { p_actor: actor, p_id: input.id, p_version: input.version }), 'Infografía');
  if (record.origin?.blogPostId !== input.blogPostId) fail('La composición no corresponde a este artículo');
  const file = record.files.find((entry) => entry.format === input.format);
  if (!file) fail('Falta ese formato en la composición');
  const bytes = await privateImage(client, { path: file.path, sha256: file.sha256, format: 'png', width: file.width, height: file.height });
  const preview = await sharp(bytes).resize({ width: 1400, withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  return { image: preview.toString('base64'), mime: 'image/webp', width: file.width, height: file.height, approval: record.approval };
}
