// Compone y registra (sin aprobar ni publicar) la infografía de un borrador a partir de su plan y sus escenas aprobadas.
// Uso: SUPABASE_SERVICE_ROLE_KEY=... node scripts/compose-from-plan.mjs <plan.json> <articleId> <batchId> <infographicId> <version> <salida-nueva>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { loadMasterCatalog, MASTER_DIRECTORY } from '../visual-engine/master-catalog.mjs';
import { registerInfographicProposal, resolveInfographicDraftResource } from '../visual-engine/infographic-library.mjs';
import { renderSceneInfographic } from '../visual-engine/scene-infographic.mjs';
import { planToBatch } from '../visual-engine/plan-to-batch.mjs';
import { infographicContentHash } from '../api/cron/_blog-infographic.js';
import { sha256 } from '../visual-engine/catalog.mjs';

const [planFile, articleId, batchId, infographicId, version, outputArg] = process.argv.slice(2);
if (!planFile || !articleId || !batchId || !infographicId || !version || !outputArg) {
  throw new Error('Uso: node scripts/compose-from-plan.mjs <plan.json> <articleId> <batchId> <infographicId> <version> <salida-nueva>');
}
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY');
const client = createClient(process.env.SUPABASE_URL || 'https://apejkczbthvbxoksmlye.supabase.co', key, { auth: { persistSession: false } });
const { data, error } = await client.rpc('blog_editorial_revision_token', { p_id: articleId });
if (error) throw new Error('No se pudo leer el borrador remoto');
const post = (Array.isArray(data) ? data[0] : data).post;
const editorial = post.editorial_metadata;
if (post.status !== 'draft' || editorial?.content !== post.content) throw new Error('El borrador remoto no es un borrador editorial coherente');

const plan = JSON.parse(await readFile(path.resolve(planFile), 'utf8'));
const batch = planToBatch(plan, { articleId, articleName: post.title, batchId, consent: 'composición' });
const item = { ...batch.articles[0], id: infographicId, name: post.title };
const catalog = await loadMasterCatalog();
const logo = await readFile(new URL('../public/logo-aipetfriendly.png', import.meta.url));
const outputDirectory = path.resolve(outputArg);
await mkdir(outputDirectory, { recursive: true });

const resources = [];
const formats = {};
const layouts = {};
for (const format of ['horizontal', 'vertical']) {
  const scenes = [];
  for (const scene of batch.scenes.filter((entry) => entry.format === format)) {
    const resource = resolveInfographicDraftResource(catalog, scene.id, '1.0.0');
    const bytes = await readFile(path.join(MASTER_DIRECTORY, resource.source.file));
    if (sha256(bytes) !== resource.source.sha256) throw new Error(`Original modificado: ${scene.id}`);
    scenes.push(bytes);
    resources.push({ id: scene.id, version: '1.0.0', fingerprint: resource.fingerprint, role: `escena integrada ${format}: ${scene.family.name}` });
  }
  const image = await renderSceneInfographic(item, format, { scenes, logo });
  const file = path.join(outputDirectory, `${infographicId}-${version}-${format}.png`);
  await writeFile(file, image.bytes, { flag: 'wx' });
  formats[format] = file;
  layouts[format] = image.evidence;
}
const record = await registerInfographicProposal({
  id: infographicId, version, name: post.title, formats, resources,
  artDirection: batch.brief(0, batch.scenes[0]),
  origin: { type: 'blog-article', articleId, blogPostId: articleId, articleTitle: post.title,
    contentSha256: sha256(post.content), contentHash: infographicContentHash(editorial),
    snapshot: `Borrador remoto leido el ${new Date().toISOString()}`, editorialWarnings: [],
    intendedUses: ['Blog: horizontal', 'Redes: horizontal', 'Redes: vertical'],
    formats: { horizontal: ['blog', 'facebook', 'instagram'], vertical: ['facebook', 'instagram'] },
    layouts, automaticQualityApproval: false },
});
console.log(JSON.stringify({ id: record.id, version: record.version, formats: record.formats, hash: infographicContentHash(editorial).slice(0, 12) }));
