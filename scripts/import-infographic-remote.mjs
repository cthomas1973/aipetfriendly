// Importa a produccion una infografia aprobada localmente: recursos (con dependencias), originales, decisiones,
// composicion y su aprobacion. NO la asocia al articulo ni publica nada.
// Uso: SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-infographic-remote.mjs <plan|import> <modulo-del-lote> <infographicId> <version>
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { loadMasterCatalog, MASTER_DIRECTORY } from '../visual-engine/master-catalog.mjs';
import { readInfographic } from '../visual-engine/infographic-library.mjs';
import { sha256 } from '../visual-engine/catalog.mjs';
import { createPublicationDerivative } from '../visual-engine/publication-derivatives.mjs';
import { uploadInfographicOriginal, bindInfographicResourceOriginal, registerRemoteInfographic,
  reviewRemoteInfographic } from '../api/admin/_infographic-service.js';

const [mode, batchModule, infographicId, version] = process.argv.slice(2);
// Modo --resources: importa solo recursos base (id@version) y sus dependencias, sin composicion.
const resourceList = infographicId === '--resources' ? process.argv.slice(5) : null;
if (!['plan', 'import'].includes(mode) || !batchModule || !infographicId || !version) {
  throw new Error('Uso: node scripts/import-infographic-remote.mjs <plan|import> <modulo-del-lote> <infographicId> <version> | <plan|import> <modulo> --resources <id@version>...');
}
const LIMIT = 3_225_000;
const URL_ = 'https://apejkczbthvbxoksmlye.supabase.co';
const client = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const log = (...values) => console.log(...values);

const { data: admins, error: adminError } = await client.from('admin_users').select('user_id');
if (adminError) throw new Error('admin_users: ' + adminError.message);
if (admins.length !== 1) throw new Error(`Se esperaba un unico administrador y hay ${admins.length}`);
const actor = admins[0].user_id;

const batch = (await import(pathToFileURL(path.resolve(batchModule)).href)).batch;
const record = resourceList
  ? { resources: resourceList.map((entry) => { const [id, resourceVersion] = entry.split('@'); return { id, version: resourceVersion }; }) }
  : await readInfographic(infographicId, version);
if (!resourceList && record.approval !== 'approved') throw new Error('La composicion no tiene aprobacion completa local');
const catalog = await loadMasterCatalog();
const versionOf = (ref) => {
  const r = catalog.resources.find((x) => x.id === ref.id);
  return r && [r, ...r.previousVersions].find((x) => x.version === ref.version);
};
const ordered = []; const seen = new Set();
const visit = (ref) => {
  const key = `${ref.id}@${ref.version}`;
  if (seen.has(key)) return; seen.add(key);
  const r = versionOf(ref);
  if (!r?.source) throw new Error('Sin original local: ' + key);
  for (const rel of r.relations || []) visit(rel);
  ordered.push(r);
};
for (const ref of record.resources) visit(ref);

const problems = [];
const nodes = [];
for (const r of ordered) {
  const bytes = readFileSync(path.join(MASTER_DIRECTORY, r.source.file));
  const visual = [...r.approval.history].reverse().find((e) => e.type === 'visual' && e.fingerprint === r.fingerprint);
  const license = [...r.approval.history].reverse().find((e) => e.type === 'license' && e.fingerprint === r.fingerprint);
  if (sha256(bytes) !== r.source.sha256) problems.push(`SHA distinto: ${r.id}`);
  // Un original que no cabe en el limite de carga se importa como PNG sin perdida con los mismos pixeles; el original local no se toca.
  let upload = bytes;
  let derivative = null;
  if (bytes.length > LIMIT) {
    const dimensions = await sharp(bytes).metadata();
    const created = await createPublicationDerivative(bytes, { format: dimensions.width > dimensions.height ? 'horizontal' : 'vertical', delivery: 'import' });
    upload = created.bytes;
    derivative = created.evidence;
  }
  if (upload.length > LIMIT) problems.push(`Excede ${LIMIT} bytes: ${r.id}@${r.version} (${upload.length})`);
  if (visual?.state !== 'approved') problems.push(`Visual no aprobada: ${r.id}`);
  if (license?.state !== 'verified') problems.push(`Licencia no verificada: ${r.id}`);
  nodes.push({ r, bytes: upload, remoteSha: sha256(upload), derivative, visual, license });
}
const files = {};
for (const format of resourceList ? [] : ['horizontal', 'vertical']) {
  const original = readFileSync(path.join(MASTER_DIRECTORY, 'infographics', record.id, record.version, record.formats[format].file));
  if (sha256(original) !== record.formats[format].sha256) problems.push(`SHA de composicion distinto: ${format}`);
  // Si el original no cabe en el limite de carga, se importa un PNG con los mismos pixeles.
  files[format] = original.length <= LIMIT ? original
    : (await createPublicationDerivative(original, { format, delivery: 'import' })).bytes;
  if (files[format].length > LIMIT) problems.push(`Excede el limite: ${format}`);
}

if (mode === 'plan') {
  log('Actor:', actor, '| lote:', batch.id);
  for (const n of nodes) log(`${n.r.id}@${n.r.version}`, n.bytes.length, `visual=${n.visual?.state}`, `licencia=${n.license?.state}`);
  for (const format of resourceList ? [] : ['horizontal', 'vertical']) log(record.id, record.version, format, files[format].length);
  log('Problemas:', problems.length ? problems : 'ninguno');
  process.exit(problems.length ? 1 : 0);
}
if (problems.length) { log('ABORTA:', problems); process.exit(1); }

const b64 = (value) => `convert_from(decode('${Buffer.from(String(value), 'utf8').toString('base64')}','base64'),'UTF8')`;
function adminSql(statements) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'visual-import-'));
  const file = path.join(dir, 'step.sql');
  const claims = JSON.stringify({ sub: actor, role: 'authenticated' });
  writeFileSync(file, `begin;\nselect set_config('request.jwt.claim.sub','${actor}',true), set_config('request.jwt.claims','${claims}',true);\n${statements.join('\n')}\ncommit;\n`);
  try {
    return execFileSync('cmd.exe', ['/c', 'npx', '--yes', 'supabase', 'db', 'query', '--remote', '--yes', '-f', file],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const remoteResource = async (r) => {
  const { data, error } = await client.rpc('service_get_visual_resource', { p_actor: actor, p_id: r.id, p_version: r.version });
  if (error) return null;
  return Array.isArray(data) ? data[0] : data;
};
const trim = (value) => String(value || '').slice(0, 3600);

const register = [];
for (const n of nodes) {
  if (await remoteResource(n.r)) continue;
  const { generationRecord, ...source } = n.r.source;
  const provenance = { importedFrom: 'local-master-catalog', importedAt: new Date().toISOString(), source, standard: n.r.standard ?? null,
    ...(n.derivative ? { importDerivative: n.derivative, localOriginalSha256: n.r.source.sha256 } : {}) };
  register.push(`select public.admin_register_visual_master_version(${b64(n.r.id)}, ${b64(n.r.version)}, ${b64(n.r.name)}, ${b64(n.r.familyId)}, '${n.remoteSha}', '${n.r.fingerprint}', ${b64(JSON.stringify(provenance))}::jsonb);`);
}
if (register.length) { adminSql(register); log('Versiones registradas:', register.length); }

for (const n of nodes) {
  const current = await remoteResource(n.r);
  if (!current) throw new Error('No se registro ' + n.r.id);
  if (current.original_storage_path) continue;
  const file = await uploadInfographicOriginal(client, actor, { base64: n.bytes.toString('base64') });
  await bindInfographicResourceOriginal(client, actor, { id: n.r.id, version: n.r.version, ...file });
  log('Original vinculado:', n.r.id);
}

const statements = [];
const pending = [];
for (const n of nodes) {
  const current = await remoteResource(n.r);
  if (current.visual_status === 'pending' && current.license_status === 'pending-verification') pending.push(n);
}
for (const n of pending) for (const rel of n.r.relations || []) {
  statements.push(`do $$ begin perform public.admin_link_visual_master_dependency(${b64(n.r.id)}, ${b64(n.r.version)}, ${b64(rel.id)}, ${b64(rel.version)}, ${b64(rel.role)}); exception when unique_violation then null; end $$;`);
}
for (const n of pending) {
  const when = (event) => `${event.id} (${event.at})`;
  statements.push(`select public.admin_review_visual_master_version(${b64(n.r.id)}, ${b64(n.r.version)}, '${n.r.fingerprint}', 'visual', 'approved', ${b64(trim(`Importado del catalogo local. Aprobacion visual humana del administrador, evento ${when(n.visual)}. ${n.visual.note}`))});`);
  statements.push(`select public.admin_review_visual_master_version(${b64(n.r.id)}, ${b64(n.r.version)}, '${n.r.fingerprint}', 'license', 'verified', ${b64(trim(`Importado del catalogo local, evento ${when(n.license)}. ${n.license.identifier ?? ''}. ${n.license.evidence ?? n.license.note}`))});`);
}
if (statements.length) { adminSql(statements); log('Relaciones y decisiones registradas para', pending.length, 'recursos'); }
if (resourceList) { log('IMPORTACION DE RECURSOS BASE COMPLETA (sin composicion)'); process.exit(0); }

const { data: existing } = await client.rpc('service_get_visual_infographic', { p_actor: actor, p_id: record.id, p_version: record.version });
let remote = Array.isArray(existing) ? existing[0] : existing;
if (!remote) {
  const uploaded = {};
  for (const format of ['horizontal', 'vertical']) uploaded[format] = await uploadInfographicOriginal(client, actor, { base64: files[format].toString('base64') });
  await registerRemoteInfographic(client, actor, {
    id: record.id, version: record.version, name: record.name, artDirection: record.artDirection.plan, origin: record.origin,
    resources: record.resources.map(({ id, version: resourceVersion, fingerprint, role }) => ({ id, version: resourceVersion, fingerprint, role })),
    files: ['horizontal', 'vertical'].map((format) => ({ ...uploaded[format], format })),
  });
  log('Composicion registrada:', record.id, record.version);
}
const { data: current } = await client.rpc('service_get_visual_infographic', { p_actor: actor, p_id: record.id, p_version: record.version });
remote = Array.isArray(current) ? current[0] : current;
if (remote.approval !== 'approved') {
  const review = [...record.reviews].reverse().find((event) => event.state === 'approved' && event.scope !== 'visual');
  if (!review) throw new Error('Sin aprobacion completa local vigente');
  await reviewRemoteInfographic(client, actor, { id: record.id, version: record.version, state: 'approved',
    evidence: `Importado del catalogo local: aprobacion completa humana del administrador, evento ${review.id} (${review.at}), manifiesto ${review.manifestSha256}. Recursos con aprobacion visual y licencia verificada.`,
    artDirectionChecks: review.artDirectionChecks });
  log('Composicion aprobada en remoto.');
}
log('IMPORTACION COMPLETA (sin asociar al articulo, sin publicar)');
