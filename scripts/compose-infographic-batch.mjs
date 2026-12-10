import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadMasterCatalog, MASTER_DIRECTORY } from '../visual-engine/master-catalog.mjs';
import { readInfographic, registerInfographicProposal, resolveInfographicDraftResource } from '../visual-engine/infographic-library.mjs';
import { renderSceneInfographic } from '../visual-engine/scene-infographic.mjs';
import { articles, batchBrief, batchScenes, BATCH_VERSION, SCENE_VERSION } from '../visual-engine/infographic-batch.mjs';
import { infographicContentHash } from '../api/cron/_blog-infographic.js';
import { sha256 } from '../visual-engine/catalog.mjs';

export async function composeInfographicBatch(snapshotDirectory, outputDirectory) {
  const inventory = JSON.parse(await readFile(path.join(snapshotDirectory, 'inventory.json'), 'utf8'));
  const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
  const results = [];
  for (const [index, item] of articles.entries()) {
    const source = inventory.articles.find((entry) => entry.id === item.articleId && entry.title === item.name);
    if (!source) throw new Error(`Articulo no encontrado en la instantanea: ${item.articleId}`);
    const originalBytes = await readFile(path.join(snapshotDirectory, source.original));
    if (sha256(originalBytes) !== source.originalHash) throw new Error(`Instantanea alterada: ${item.articleId}`);
    const original = JSON.parse(originalBytes);
    const editorial = original.editorial_metadata;
    if (original.id !== item.articleId || original.title !== item.name || original.status !== 'draft'
      || editorial?.content !== original.content || editorial.title !== original.title) {
      throw new Error(`El borrador editorial no coincide: ${item.articleId}`);
    }
    const target = path.join(MASTER_DIRECTORY, 'infographics', item.id, BATCH_VERSION);
    try {
      await stat(target);
      results.push({ id: item.id, state: 'existing', record: await readInfographic(item.id, BATCH_VERSION) });
      continue;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const catalog = await loadMasterCatalog();
    const ids = [...new Set(Object.values(batchScenes[index]).flat())];
    const resources = ids.map((id) => {
      const selected = resolveInfographicDraftResource(catalog, id, SCENE_VERSION);
      return { id, version: SCENE_VERSION, fingerprint: selected.fingerprint,
        role: id.includes('distance-step') ? 'etapa de mayor distancia, horizontal' : `escena integrada ${batchScenes[index].vertical.includes(id) ? 'vertical' : 'horizontal'}` };
    });
    await mkdir(outputDirectory, { recursive: true });
    const formats = {};
    const layouts = {};
    for (const format of ['horizontal', 'vertical']) {
      const scenes = await Promise.all(batchScenes[index][format].map(async (id) => {
        const resource = resolveInfographicDraftResource(catalog, id, SCENE_VERSION);
        const bytes = await readFile(path.join(MASTER_DIRECTORY, resource.source.file));
        if (sha256(bytes) !== resource.source.sha256) throw new Error(`Original modificado: ${id}`);
        return bytes;
      }));
      const image = await renderSceneInfographic(item, format, { scenes, logo });
      const file = path.join(outputDirectory, `${item.id}-${BATCH_VERSION}-${format}.png`);
      await writeFile(file, image.bytes, { flag: 'wx' });
      formats[format] = file;
      layouts[format] = image.evidence;
    }
    const record = await registerInfographicProposal({
      id: item.id, version: BATCH_VERSION, name: item.name, reviewOnly: true, formats, resources,
      artDirection: batchBrief(index),
      origin: { type: 'blog-article', articleId: item.articleId, blogPostId: item.articleId, articleTitle: item.name,
        contentSha256: sha256(original.content), contentHash: infographicContentHash(editorial),
        snapshotSha256: source.originalHash, snapshot: 'Borrador editorial local, sin comprobacion remota actual',
        editorialWarnings: source.warnings,
        intendedUses: ['Blog: horizontal', 'Redes: horizontal', 'Redes: vertical'],
        formats: { horizontal: ['blog', 'facebook', 'instagram'], vertical: ['facebook', 'instagram'] },
        layouts, automaticQualityApproval: false },
    });
    results.push({ id: item.id, state: 'created', version: record.version, formats: record.formats });
    console.log(JSON.stringify(results.at(-1)));
  }
  const records = await Promise.all(articles.map((item) => readInfographic(item.id, BATCH_VERSION)));
  const catalog = await loadMasterCatalog();
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const cards = records.map((record) => `<article id="${record.id}">
<h2>${escape(record.name)}</h2><p><code>${record.id}@${record.version}</code></p>
<p>Artículo: <code>${record.origin.articleId}</code>. Revisión: ${escape(record.approval)}.</p>
<p>Horizontal: blog y redes. Vertical: redes. Instagram sigue bloqueado por entrega PNG y falta de soporte Stories en el publicador actual.</p>
<div class="formats">${['horizontal', 'vertical'].map((format) => `<figure><h3>${format === 'horizontal' ? 'Horizontal' : 'Vertical'} · ${record.formats[format].width} × ${record.formats[format].height}</h3>
<a href="infographics/${record.id}/${record.version}/${format}.png">Abrir imagen completa<img src="infographics/${record.id}/${record.version}/${format}.png" alt="${escape(record.name)} · ${format}"></a></figure>`).join('')}</div>
<details><summary>Recursos, aprobación visual y licencia</summary><ul>${record.resources.map((ref) => {
    const resource = resolveInfographicDraftResource(catalog, ref.id, ref.version);
    return `<li><a href="${resource.source.file}">${ref.id}@${ref.version}</a>: visual ${escape(resource.approval.visual)}, licencia ${escape(resource.license.status)}.</li>`;
  }).join('')}</ul></details>
${record.origin.editorialWarnings.length ? `<p class="warning">${record.origin.editorialWarnings.map(escape).join(' ')}</p>` : ''}
</article>`).join('');
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AiPetFriendly · Cinco infografías · v${BATCH_VERSION}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#FAF7EF;color:#144D40;font:17px/1.5 system-ui,sans-serif}
main{max-width:1500px;margin:auto;padding:20px}article{padding:24px;margin:24px 0;background:white;border:1px solid #CDE5D5;border-radius:16px}
.formats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;align-items:start}figure{margin:0}img{display:block;width:100%;height:auto;margin-top:12px}
a{color:#196B56}code,li,.warning{overflow-wrap:anywhere}.warning{color:#963d19}
@media(max-width:800px){main,article{padding:12px}.formats{grid-template-columns:1fr}}</style>
<main><h1>Cinco infografías · versión ${BATCH_VERSION}</h1>
<p>Catálogo de revisión de solo lectura. Diez PNG originales de composición, con encuadres propios y textos trazados. Abrí las imágenes completas para revisar detalles.</p>
<p>Instantánea del ${escape(new Date().toISOString())}. No registra aprobaciones ni publica. Las seis escenas nuevas y las cinco composiciones requieren revisión humana; las once escenas tienen licencia pendiente.</p>
<p>Para guardar decisiones con el código actual: <code>node scripts\\serve-master-review.mjs 4348</code> y abrir <a href="http://127.0.0.1:4348/infographics">el catálogo local interactivo</a>.</p>
${cards}</main></html>`;
  const reviewFile = path.join(MASTER_DIRECTORY, `revision-lote5-${BATCH_VERSION}.html`);
  await writeFile(reviewFile, html, { flag: 'wx' });
  console.log(JSON.stringify({ reviewFile, readOnly: true, compositions: records.length }));
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!process.argv[2] || !process.argv[3]) throw new Error('Uso: node scripts\\compose-infographic-batch.mjs <instantanea> <salida-nueva>');
  await composeInfographicBatch(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
}
