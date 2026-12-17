import { readVerifiedPrivateStorageImage, verifyPrivateStorageImage } from '../../visual-engine/private-storage-integrity.mjs';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { sha256 } from '../../visual-engine/catalog.mjs';
import { infographicContentHash, validateVisualPlan } from '../cron/_blog-infographic.js';
import { vetReviewIsValid } from '../cron/_blog-vet-review.js';
import { prepareInfographicArtDirection, validateArtDirectionReview } from '../../visual-engine/art-direction.mjs';

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

function one(data, label) {
  const value = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
  if (!value || typeof value !== 'object') throw new Error(`${label} no encontrado`);
  return value;
}

async function resource(client, actor, id, version) {
  return one(await rpc(client, 'service_get_visual_resource',
    { p_actor: actor, p_id: id, p_version: version }), 'Recurso');
}

async function verifyResources(client, actor, references) {
  if (!Array.isArray(references) || references.length === 0) throw new Error('Faltan recursos');
  for (const reference of references) {
    const dependencies = await rpc(client, 'service_get_visual_resource_dependencies',
      { p_actor: actor, p_id: reference.id, p_version: reference.version });
    if (!Array.isArray(dependencies) || dependencies.length === 0) throw new Error('Recurso inexistente');
    const selected = dependencies.find((item) => item.resource_id === reference.id && item.version === reference.version);
    if (!selected || selected.fingerprint !== reference.fingerprint) throw new Error('Fingerprint del recurso diferente');
    for (const item of dependencies) {
      if (item.visual_status !== 'approved' || item.license_status !== 'verified' || !item.original_storage_path) {
        throw new Error('Recurso o dependencia no elegible');
      }
      await verifyPrivateStorageImage(client, {
        path: item.original_storage_path, sha256: item.original_sha256, format: item.original_format,
        width: item.original_width, height: item.original_height,
      });
    }
  }
}

async function verifyFormats(client, files) {
  if (!Array.isArray(files) || files.length !== 2
    || files.filter((file) => file.format === 'horizontal').length !== 1
    || files.filter((file) => file.format === 'vertical').length !== 1) {
    throw new Error('Se requieren los formatos horizontal y vertical');
  }
  for (const file of files) {
    if (!Number.isInteger(file.width) || !Number.isInteger(file.height)
      || (file.format === 'horizontal' ? file.width <= file.height : file.height <= file.width)) {
      throw new Error('Dimensiones de infografia invalidas');
    }
    await verifyPrivateStorageImage(client, { ...file, format: 'png' });
  }
}

export async function uploadInfographicOriginal(client, actor, input) {
  if (typeof input.base64 !== 'string' || input.base64.length > 4_300_000
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.base64)) {
    throw new Error('Archivo invalido o demasiado grande');
  }
  const bytes = Buffer.from(input.base64, 'base64');
  if (!bytes.length || bytes.toString('base64') !== input.base64) throw new Error('Archivo invalido');
  const metadata = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
  if (!['png', 'jpeg', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.pages > 1) {
    throw new Error('Formato o dimensiones invalidos');
  }
  const hash = sha256(bytes);
  const path = `sha256/${hash}`;
  const stored = one(await rpc(client, 'service_store_visual_object', { p_actor: actor, p_base64: input.base64 }), 'Original');
  if (stored.path !== path || stored.sha256 !== hash) throw new Error('El original guardado no coincide');
  const expected = { path, sha256: hash, format: metadata.format, width: metadata.width, height: metadata.height };
  await verifyPrivateStorageImage(client, expected);
  return expected;
}

// El caller debe autenticar al actor y ejecutar esto exclusivamente en servidor.
export async function bindInfographicResourceOriginal(client, actor, input) {
  const current = await resource(client, actor, input.id, input.version);
  if (current.original_storage_path) throw new Error('El original ya esta vinculado');
  const verified = await verifyPrivateStorageImage(client, {
    path: input.path, sha256: current.original_sha256, format: input.format,
    width: input.width, height: input.height,
  });
  await rpc(client, 'service_bind_visual_original', {
    p_actor: actor, p_id: input.id, p_version: input.version, p_path: input.path,
    p_sha256: verified.sha256, p_format: verified.format, p_width: verified.width, p_height: verified.height,
  });
}

export async function registerRemoteInfographic(client, actor, input) {
  const artDirection = prepareInfographicArtDirection(input.artDirection);
  await verifyResources(client, actor, input.resources);
  await verifyFormats(client, input.files);
  await rpc(client, 'service_register_visual_infographic', {
    p_actor: actor, p_id: input.id, p_version: input.version, p_name: input.name,
    p_origin: { ...(input.origin ?? {}), artDirection }, p_resources: input.resources, p_files: input.files,
  });
}

export async function reviewRemoteInfographic(client, actor, input) {
  if (!['approved', 'rejected'].includes(input.state) || typeof input.evidence !== 'string' || !input.evidence.trim()) {
    throw new Error('Revision o evidencia invalida');
  }
  const record = one(await rpc(client, 'service_get_visual_infographic',
    { p_actor: actor, p_id: input.id, p_version: input.version }), 'Infografia');
  if (input.state === 'approved') {
    validateArtDirectionReview(input.artDirectionChecks);
    await verifyResources(client, actor, record.resources);
    await verifyFormats(client, record.files);
  }
  await rpc(client, 'service_review_visual_infographic', {
    p_actor: actor, p_id: input.id, p_version: input.version, p_state: input.state,
    p_evidence: input.state === 'approved' ? `${input.evidence.trim()}\nCriterios revisados: ${JSON.stringify(input.artDirectionChecks)}` : input.evidence,
  });
}

export async function readPublishedInfographic(client, { id, version, format }) {
  if (!/^infographic-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
    || !/^\d+\.\d+\.\d+$/.test(version) || !['horizontal', 'vertical'].includes(format)) {
    throw new Error('Identidad o formato de infografia invalido');
  }
  const data = await rpc(client, 'service_get_published_visual_file', {
    p_id: id, p_version: version, p_format: format,
  });
  if (data === null || (Array.isArray(data) && data.length === 0)) return null;
  const expected = one(data, 'Infografia publicada');
  return readVerifiedPrivateStorageImage(client, expected);
}

export async function listPublishedInfographics(client, actor) {
  const result = await rpc(client, 'service_list_published_visual_infographics', { p_actor: actor });
  if (!Array.isArray(result)) throw new Error('Listado de infografias invalido');
  return result;
}

async function reviewedBlogDraft(client, blogPostId) {
  const result = one(await rpc(client, 'blog_editorial_revision_token', { p_id: blogPostId }), 'Borrador');
  const post = result.post;
  const article = post?.editorial_metadata;
  const snapshot = article?.validation_snapshot;
  if (!post || post.status !== 'draft' || !article || typeof result.token !== 'string'
    || article.editorial_version !== 'editorial-v2' || article.title !== post.title
    || article.content !== post.content || article.cover_url !== post.image_url
    || article.meta_description !== post.meta_description || article.source_name !== post.source_name
    || article.slug !== post.slug || article.quality?.ready !== true
    || article.quality?.veterinaryReviewRequired === true || !vetReviewIsValid(article)
    || !validateVisualPlan(article).valid
    || (article.infographic_validation?.valid !== true && article.infographic_validation?.pending !== true)
    || !snapshot || snapshot.content !== post.content || snapshot.title !== post.title
    || snapshot.cover_url !== post.image_url || snapshot.source_name !== post.source_name
    || snapshot.infographic_url !== article.infographic_url
    || JSON.stringify(snapshot.sources) !== JSON.stringify(article.sources)
    || JSON.stringify(snapshot.visual_plan) !== JSON.stringify(article.visual_plan)) {
    throw new Error('El borrador requiere una revision editorial y veterinaria vigente');
  }
  return { post, article, token: result.token };
}

async function checkedBlogInfographic(client, actor, input, article) {
  const record = one(await rpc(client, 'service_get_visual_infographic',
    { p_actor: actor, p_id: input.id, p_version: input.version }), 'Infografia');
  if (record.approval !== 'approved' || record.origin?.blogPostId !== input.blogPostId
    || record.origin?.contentHash !== infographicContentHash(article)) {
    throw new Error('La composicion no esta aprobada para esta revision del articulo');
  }
  await verifyResources(client, actor, record.resources);
  await verifyFormats(client, record.files);
  return record;
}

export async function listBlogInfographics(client, actor, input) {
  const { article } = await reviewedBlogDraft(client, input.blogPostId);
  const candidates = await rpc(client, 'service_list_visual_blog_candidates',
    { p_actor: actor, p_blog_post_id: input.blogPostId });
  if (!Array.isArray(candidates)) throw new Error('Listado de infografias invalido');
  return candidates.filter((candidate) => candidate.origin?.contentHash === infographicContentHash(article))
    .map(({ infographic_id, version, name }) => ({ infographic_id, version, name }));
}

export async function getBlogInfographicContext(client, actor, input) {
  const { article } = await reviewedBlogDraft(client, input.blogPostId);
  await rpc(client, 'service_list_visual_blog_candidates', { p_actor: actor, p_blog_post_id: input.blogPostId });
  return { blogPostId: input.blogPostId, contentHash: infographicContentHash(article) };
}

export async function previewBlogInfographic(client, actor, input) {
  const { article } = await reviewedBlogDraft(client, input.blogPostId);
  const record = await checkedBlogInfographic(client, actor, input, article);
  const horizontal = record.files.find((file) => file.format === 'horizontal');
  const image = await readVerifiedPrivateStorageImage(client, { ...horizontal, format: 'png' });
  return image.bytes.toString('base64');
}

// Solo lectura: muestra la composicion ya asociada al borrador. No exige los controles de asociacion,
// no modifica nada y nunca reemplaza una variante faltante por otra.
export async function previewAssociatedInfographic(client, actor, input) {
  if (!['horizontal', 'vertical'].includes(input?.format)) throw new Error('Formato de infografia invalido');
  const { post } = one(await rpc(client, 'blog_editorial_revision_token', { p_id: input.blogPostId }), 'Borrador');
  const association = post?.editorial_metadata?.visual_infographic;
  if (typeof association?.id !== 'string' || typeof association?.version !== 'string') return { associated: false };
  const record = one(await rpc(client, 'service_get_visual_infographic',
    { p_actor: actor, p_id: association.id, p_version: association.version }), 'Infografia');
  if (record.origin?.blogPostId !== input.blogPostId) throw new Error('La composicion asociada no corresponde a este articulo');
  const files = Array.isArray(record.files) ? record.files : [];
  const file = files.find((item) => item.format === input.format);
  const result = {
    associated: true, id: record.id, version: record.version, name: record.name, approval: record.approval,
    format: input.format, available: { horizontal: files.some((item) => item.format === 'horizontal'), vertical: files.some((item) => item.format === 'vertical') },
    image: null, width: null, height: null,
  };
  if (!file) return result;
  const image = await readVerifiedPrivateStorageImage(client, { ...file, format: 'png' });
  return { ...result, image: image.bytes.toString('base64'), width: file.width, height: file.height };
}

export async function attachBlogInfographic(client, actor, input) {
  if (input.confirmEditorialReview !== true) throw new Error('Se requiere revisar la imagen completa junto con el articulo');
  const { article, token } = await reviewedBlogDraft(client, input.blogPostId);
  const record = await checkedBlogInfographic(client, actor, input, article);
  const horizontal = record.files.find((file) => file.format === 'horizontal');
  const hash = infographicContentHash(article);
  const replacement = {
    ...article,
    infographic_url: `https://www.aipetfriendly.ar/api/infographic?id=${input.id}&version=${input.version}&format=horizontal`,
    infographic_validation: { valid: true, content_hash: hash, renderer: 'visual-engine-reviewed' },
    visual_infographic: { id: input.id, version: input.version, editorial_review: 'confirmed', editorial_review_actor: actor,
      editorial_reviewed_at: new Date().toISOString(),
      width: horizontal.width, height: horizontal.height },
    revision_key: randomUUID(),
  };
  await rpc(client, 'service_attach_visual_blog', {
    p_actor: actor, p_blog_post_id: input.blogPostId, p_id: input.id, p_version: input.version,
    p_expected_hash: token, p_article: replacement,
  });
}

export async function publishBlogInfographic(client, actor, input) {
  const { article, token } = await reviewedBlogDraft(client, input.blogPostId);
  if (article.visual_infographic?.id !== input.id || article.visual_infographic?.version !== input.version
    || article.visual_infographic?.editorial_review !== 'confirmed') {
    throw new Error('La infografia no tiene revision editorial confirmada');
  }
  await checkedBlogInfographic(client, actor, input, article);
  await rpc(client, 'service_publish_visual_blog', {
    p_actor: actor, p_blog_post_id: input.blogPostId, p_id: input.id, p_version: input.version, p_expected_hash: token,
  });
}

export async function scheduleInfographicSocialPost(client, actor, input) {
  const image = await readPublishedInfographic(client, input);
  if (!image) throw new Error('Infografia no publicada o no aprobada');
  if ((input.saveAsDraft !== undefined && typeof input.saveAsDraft !== 'boolean')
    || (input.saveAsDraft !== true && (typeof input.scheduledAt !== 'string' || !Number.isFinite(Date.parse(input.scheduledAt))))
    || !Array.isArray(input.platforms) || input.platforms.length === 0
    || !input.platforms.every((platform) => ['facebook', 'instagram'].includes(platform))
    || (input.caption != null && typeof input.caption !== 'string')) {
    throw new Error('Fecha, texto o redes sociales invalidos');
  }
  const postId = await rpc(client, 'service_create_visual_social_post', {
    p_actor: actor, p_id: input.id, p_version: input.version, p_format: input.format,
    p_caption: input.caption ?? null, p_scheduled_at: input.saveAsDraft === true ? null : input.scheduledAt,
    p_platforms: input.platforms, p_draft: input.saveAsDraft === true,
  });
  if (typeof postId !== 'string' || !postId) throw new Error('No se pudo registrar la publicacion social');
  return postId;
}

export { rpc as serviceRpc, one as serviceOne, resource as serviceResource };
