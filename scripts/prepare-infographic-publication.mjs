import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256 } from '../visual-engine/catalog.mjs';
import { loadMasterCatalog, MASTER_DIRECTORY } from '../visual-engine/master-catalog.mjs';
import { readInfographic } from '../visual-engine/infographic-library.mjs';
import { articles } from '../visual-engine/infographic-batch.mjs';
import { createPublicationDerivative } from '../visual-engine/publication-derivatives.mjs';
import { EDITORIAL_REVISIONS, prepareEditorialRevision } from '../visual-engine/editorial-revisions.mjs';
import { infographicContentHash } from '../api/cron/_blog-infographic.js';
import { validateEditorialArticle } from '../api/cron/_blog-editorial-pipeline.js';
import { verifySource } from '../api/cron/_blog-source-verifier.js';

const githubTerms = 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#j-ai-features-training-and-your-data';
const openaiTerms = 'https://openai.com/policies/services-agreement/';
const metaSpecs = 'https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media/';
const reviewedCopilotScenes = new Set([
  'scene-training-interaction-default', 'scene-stay-interaction-default',
  'scene-marker-interaction-default', 'scene-reward-interaction-default',
]);
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2), { flag: 'wx' });
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function prepareInfographicPublication(snapshotDirectory, outputDirectory) {
  const inventory = JSON.parse(await readFile(path.join(snapshotDirectory, 'inventory.json'), 'utf8'));
  const catalog = await loadMasterCatalog();
  const records = await Promise.all(articles.map((item, index) => readInfographic(item.id, index === 2 ? '1.1.1' : '1.1.0')));
  assert(records.every((record) => record.visualApproval === 'approved'), 'Falta una aprobacion visual humana');
  await mkdir(outputDirectory);
  const at = new Date().toISOString();
  const references = [...new Map(records.flatMap((record) => record.resources).map((ref) => [ref.id, ref])).values()];
  assert.equal(references.length, 11);
  const rights = [];
  for (const ref of references) {
    const resource = catalog.resources.find((entry) => entry.id === ref.id && entry.version === ref.version);
    assert(resource && resource.fingerprint === ref.fingerprint);
    const source = resource.source;
    const inputs = (resource.relations || []).map((relation) => {
      const input = catalog.resources.find((entry) => entry.id === relation.id && entry.version === relation.version);
      assert(input?.source, `Referencia no documentada: ${relation.id}`);
      return { id: input.id, version: input.version, sourceId: input.source.id,
        sha256: input.source.sha256, license: input.license, visual: input.approval.visual };
    });
    const copilot = reviewedCopilotScenes.has(resource.id);
    const verified = copilot || resource.license.status === 'verified';
    if (copilot) {
      assert.equal(source.tool, 'Herramienta image_generation de Copilot');
      assert(inputs.length >= 3 && inputs.every((input) => input.license.status === 'verified'));
    }
    const catalogLicense = [...resource.approval.history].reverse().find((event) => event.type === 'license');
    if (verified && !copilot) {
      assert.match(source.tool, /OpenAI Images API/);
      assert(catalogLicense?.state === 'verified' && catalogLicense.evidence && inputs.length >= 3 && inputs.every((input) => input.license.status === 'verified'));
    }
    const decision = {
      id: resource.id, version: resource.version, at, original: source.file, sha256: source.sha256,
      provider: source.tool, modelRecorded: source.model, generatedAt: source.generatedAt,
      generationRecord: source.generationRecord, technicalEvidence: source.technicalEvidence,
      consent: source.consent, catalogDecision: catalogLicense,
      inputs, result: verified ? 'verified' : 'pending-verification',
      terms: copilot ? githubTerms : openaiTerms,
      evidence: copilot
        ? `Escena individual generada por encargo del administrador con image_generation de Copilot; original y referencias identificados por SHA-256. Todas las referencias tienen licencia verificada en el historial local; la decisión c2cfe331-de6d-407c-8ea3-6be9d54b28d0 documenta la cuenta personal y autoriza el input Canelo para AiPetFriendly. Los derechos de salida se evaluaron separadamente según la sección J de GitHub: GitHub no reclama el output. La aprobación visual no se usó como evidencia legal. No se afirma exclusividad ni garantía de ausencia de derechos de terceros.`
        : verified ? catalogLicense.evidence
        : 'Hay registro técnico de OpenAI Images API y referencias con derechos documentados. El acuerdo de servicios, apartados 4.1 y 4.3, atribuye outputs al cliente y exige derechos sobre inputs; no prueba por sí solo quién puede autorizar los outputs de esta cuenta para AiPetFriendly.',
      missing: verified ? [] : ['Constancia del cliente/titular o autorización de uso de los outputs de la cuenta API para AiPetFriendly, con alcance comercial web/blog/redes. No se aportó documentación adicional en el formulario de cierre.'],
    };
    const file = `${resource.id}-rights.json`;
    await json(path.join(outputDirectory, file), decision);
    // Preparar formatos nunca concede permisos ni cambia decisiones del catalogo.
    assert.equal(resource.license.status, decision.result, `Registrar primero la evaluacion documental de ${resource.id}`);
    rights.push({ id: resource.id, version: resource.version, state: decision.result, missing: decision.missing, file });
  }

  const prepared = [];
  for (const [index, record] of records.entries()) {
    const item = articles[index];
    const sourceEntry = inventory.articles.find((entry) => entry.id === item.articleId);
    assert(sourceEntry, `Falta instantanea: ${item.articleId}`);
    const originalBytes = await readFile(path.join(snapshotDirectory, sourceEntry.original));
    assert.equal(sha256(originalBytes), sourceEntry.originalHash);
    const post = JSON.parse(originalBytes);
    assert.equal(sha256(post.content), record.origin.contentSha256);
    const folder = path.join(outputDirectory, record.id);
    await mkdir(folder);
    const derivatives = [];
    for (const format of ['horizontal', 'vertical']) {
      const original = await readFile(path.join(MASTER_DIRECTORY, 'infographics', record.id, record.version, `${format}.png`));
      assert.equal(sha256(original), record.formats[format].sha256);
      for (const delivery of format === 'horizontal' ? ['import', 'blog', 'instagram'] : ['import', 'instagram']) {
        const result = await createPublicationDerivative(original, { format, delivery });
        const file = `${record.id}/${format}-${delivery}.${result.extension}`;
        await writeFile(path.join(outputDirectory, file), result.bytes, { flag: 'wx' });
        derivatives.push({ ...result.evidence, contentType: result.contentType, file });
      }
    }
    let editorial = { changed: false, contentHash: record.origin.contentHash, requiresFreshReview: false };
    const plan = EDITORIAL_REVISIONS[post.id];
    if (plan) {
      const proposed = prepareEditorialRevision(post);
      const sources = await Promise.all(post.editorial_metadata.sources.map(async (source) => {
        try { return { state: 'verified', source: await verifySource({ url: source.url, sourceId: source.id }) }; }
        catch (error) { return { state: 'failed', url: source.url, code: error.code || error.name, error: error.message }; }
      }));
      const verified = sources.filter((source) => source.state === 'verified').map((entry) => entry.source);
      proposed.sources = verified;
      const validation = validateEditorialArticle(proposed, verified);
      editorial = { changed: true, status: 'draft', active: false, resolved: plan.resolved,
        originalContentSha256: sha256(post.content), proposedContentSha256: sha256(proposed.content),
        originalContentHash: record.origin.contentHash, proposedContentHash: infographicContentHash(proposed),
        requiresFreshReview: true, staticValidation: validation, sources,
        pending: ['Revision humana de las correcciones', 'Revalidacion semantica y sello vet para el nuevo texto', 'Nueva vinculacion editorial por hash; la aprobacion de los PNG no se transfiere a un articulo cambiado'],
        proposedArticle: proposed };
      await json(path.join(folder, 'editorial-revision.json'), editorial);
      await writeFile(path.join(folder, 'articulo-propuesto.md'), `# ${proposed.title}\n\n${proposed.content}\n`, { flag: 'wx' });
    }
    const articleUrl = `https://www.aipetfriendly.ar/blog/${post.slug}`;
    const text = [
      '¿Tu perro te acompaña al trabajo? Prepará el viaje y un espacio tranquilo para compartir la jornada.',
      'Entrenar también es aprender juntos. Elegí una señal sencilla, premiá el logro y practicá con paciencia.',
      'Aprender a quedarse quieto, paso a paso: primero acostarse, después esperar y sumar distancia de a poco.',
      'Una señal clara y un premio a tiempo. Conocé cómo introducir un marcador sin confundirlo con una orden.',
      'Cada perro tiene sus preferencias. Observá qué disfruta y premiá lo que aprende en sesiones amables.',
    ][index];
    const caption = `${text}\n\nLeé la nota completa en AiPetFriendly:\n${articleUrl}\nEn Instagram, también desde el link de la bio.\n\n#AiPetFriendly #EducacionCanina`;
    prepared.push({ id: item.id, version: record.version, articleId: item.articleId, articleTitle: post.title,
      articleUrl, visual: record.visualApproval, resources: record.resources, derivatives,
      localSourceManifestSha256: sha256(await readFile(path.join(MASTER_DIRECTORY, 'infographics', record.id, record.version, 'manifest.json'))),
      editorial: { ...editorial, proposedArticle: undefined, sources: undefined },
      draft: { id: `${record.id}@${record.version}`, status: 'draft', active: false, scheduled_at: null,
        timezone: 'America/Argentina/Buenos_Aires', articleUrlProvisional: true, caption,
        storyNote: 'Stories entrega solo la infografia; no se envia caption ni sticker de enlace. El link de la bio debe apuntar al articulo publicado.',
        proposedFeedAt: `2026-12-${[14, 16, 18, 21, 23][index]}T18:00:00-03:00`,
        proposedStoryAt: `2026-12-${[14, 16, 18, 21, 23][index]}T18:15:00-03:00`,
        deliveries: [{ id: record.id, version: record.version, format: 'horizontal', caption, platforms: ['facebook', 'instagram'], saveAsDraft: true },
          { id: record.id, version: record.version, format: 'vertical', caption: null, platforms: ['instagram'], saveAsDraft: true }],
      },
    });
  }
  const current = await loadMasterCatalog();
  const manifest = { schemaVersion: 1, id: 'lote5-20261209', at, productionModified: false, active: false,
    humanVisualApproval: 'Cinco versiones H/V aprobadas expresamente; no se aprobaron escenas por derivacion',
    references: { githubTerms, openaiTerms, metaSpecs },
    rights, items: prepared,
    pendingSceneVisuals: references.filter((ref) => current.resources.find((r) => r.id === ref.id).approval.visual !== 'approved').map((ref) => ref.id),
    calendar: { location: 'local-only', campaigns: 5, deliveries: 10, remoteWrites: 0, proposedOnly: true },
  };
  await json(path.join(outputDirectory, 'publication-manifest.json'), manifest);
  await json(path.join(outputDirectory, 'publication-drafts.json'), prepared.map((item) => item.draft));
  const relative = path.relative(outputDirectory, MASTER_DIRECTORY).split(path.sep).join('/');
  const cards = prepared.map((item) => `<article><h2>${escape(item.articleTitle)}</h2><p>Versión ${item.version}. Visual H/V aprobada. Sin publicación habilitada.</p>
<div class="formats">${['horizontal','vertical'].map((format) => `<figure><h3>${format}</h3><a href="${relative}/infographics/${item.id}/${item.version}/${format}.png"><img src="${relative}/infographics/${item.id}/${item.version}/${format}.png" alt="${escape(item.articleTitle)} ${format}"></a></figure>`).join('')}</div>
<ul>${item.derivatives.map((derivative) => `<li><a href="${derivative.file}">${derivative.format} · ${derivative.delivery}</a>: ${derivative.width} × ${derivative.height}, ${derivative.byteLength} bytes${derivative.pixelIdentical ? ', pixeles identicos' : ''}</li>`).join('')}</ul>
<p>Licencias: ${item.resources.map((ref) => `${escape(ref.id)}: ${rights.find((r) => r.id === ref.id).state}`).join('; ')}.</p>
${item.editorial.changed ? `<p><a href="${item.id}/articulo-propuesto.md">Artículo corregido</a> · <a href="${item.id}/editorial-revision.json">Evidencias y validaciones pendientes</a></p>` : ''}
<p>Borrador inactivo. Propuesta: ${item.draft.proposedFeedAt}, Stories ${item.draft.proposedStoryAt}.</p></article>`).join('');
  const pendingScenes = manifest.pendingSceneVisuals.map((id) => {
    const resource = current.resources.find((entry) => entry.id === id);
    return `<li><a href="${relative}/${resource.source.file}">${escape(id)}@${resource.version}</a>: pendiente visual individual, sin trasladar la aprobación de la composición.</li>`;
  }).join('');
  await writeFile(path.join(outputDirectory, 'index.html'), `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AiPetFriendly · Preparación de publicación</title>
<style>*{box-sizing:border-box}body{margin:0;background:#FAF7EF;color:#144D40;font:17px/1.5 system-ui}main{max-width:1450px;margin:auto;padding:20px}article{background:white;border:1px solid #CDE5D5;border-radius:16px;padding:24px;margin:24px 0}.formats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}figure{margin:0}img{width:100%;height:auto}li,p{overflow-wrap:anywhere}a{color:#196B56}@media(max-width:800px){main,article{padding:12px}.formats{grid-template-columns:1fr}}</style>
<main><h1>Cinco infografías · paquete local de publicación</h1><p>Solo lectura. Cinco borradores locales, diez entregas previstas; ninguna está programada ni cargada en producción. Las imágenes terminadas no se regeneraron. Las autorizaciones visuales, los derechos y las revisiones editoriales siguen siendo controles separados.</p><p><a href="publication-manifest.json">Manifiesto y bloqueos</a> · <a href="publication-drafts.json">Borradores y propuesta de calendario</a></p>${pendingScenes ? `<h2>Escenas que aún requieren decisión individual</h2><ul>${pendingScenes}</ul>` : '<h2>Decisiones visuales de las 11 escenas completas</h2><p>Los derechos siguen siendo un control separado.</p>'}${cards}</main></html>`, { flag: 'wx' });
  console.log(JSON.stringify({ outputDirectory, images: 10, derivatives: prepared.flatMap((item) => item.derivatives).length,
    rightsVerified: rights.filter((r) => r.state === 'verified').length, rightsPending: rights.filter((r) => r.state !== 'verified').length,
    drafts: 5, inactive: true, pendingSceneVisuals: manifest.pendingSceneVisuals,
    editorial: prepared.filter((item) => item.editorial.changed).map((item) => ({ id: item.id, criteria: item.editorial.staticValidation.criteria, pending: item.editorial.pending })) }, null, 2));
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!process.argv[2] || !process.argv[3]) throw new Error('Uso: node scripts\\prepare-infographic-publication.mjs <instantanea> <directorio-nuevo>');
  await prepareInfographicPublication(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
}
