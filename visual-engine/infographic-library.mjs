import { mkdir, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { sha256 } from './catalog.mjs';
import { loadMasterCatalog, MASTER_DIRECTORY, resolveMasterResource } from './master-catalog.mjs';
import { prepareInfographicArtDirection, validateArtDirectionReview } from './art-direction.mjs';

const ID = /^infographic-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const fail = (message) => { throw new Error(message); };

function versionDirectory(directory, id, version) {
  if (!ID.test(id) || !VERSION.test(version)) fail('ID o version de infografia invalidos');
  return path.join(directory, 'infographics', id, version);
}

async function validateFiles(directory, record) {
  for (const format of ['horizontal', 'vertical']) {
    const file = record.formats[format];
    if (!file || file.file !== `${format}.png` || !/^[a-f0-9]{64}$/.test(file.sha256)) fail('Archivo de infografia invalido');
    const bytes = await readFile(path.join(directory, file.file));
    const metadata = await sharp(bytes).metadata();
    if (sha256(bytes) !== file.sha256 || metadata.format !== 'png'
      || metadata.width !== file.width || metadata.height !== file.height
      || (format === 'horizontal' ? metadata.width <= metadata.height : metadata.height <= metadata.width)) {
      fail(`Archivo ${format} modificado o incompatible`);
    }
  }
}

async function readManifest(target, id, version) {
  const manifestBytes = await readFile(path.join(target, 'manifest.json'));
  const record = JSON.parse(manifestBytes);
  const receipt = JSON.parse(await readFile(path.join(target, 'registration.json'), 'utf8'));
  if (record.id !== id || record.version !== version || receipt.manifestSha256 !== sha256(manifestBytes)) {
    fail('La composicion cambio: registre una version nueva');
  }
  await validateFiles(target, record);
  return { record, manifestBytes };
}

export function resolveInfographicDraftResource(catalog, id, version) {
  const resource = catalog.resources.find((entry) => entry.id === id);
  const selected = resource?.version === version ? resource : resource?.previousVersions.find((entry) => entry.version === version);
  if (!selected?.source || selected.approval.visual === 'rejected' || selected.license.status === 'rejected') {
    fail('El borrador requiere una version generada y no rechazada');
  }
  return selected;
}

async function validateResources(catalog, references, { reviewOnly = false } = {}) {
  if (!Array.isArray(references) || !references.length) fail('La infografia requiere recursos versionados');
  const seen = new Set();
  return references.map((reference) => {
    if (!reference || !text(reference.id) || !VERSION.test(reference.version) || !text(reference.role)) fail('Referencia de recurso invalida');
    const key = `${reference.id}@${reference.version}`;
    if (seen.has(key)) fail('Recurso duplicado en la composicion');
    seen.add(key);
    const resource = reviewOnly ? resolveInfographicDraftResource(catalog, reference.id, reference.version)
      : resolveMasterResource(catalog, reference.id, reference.version);
    return { id: resource.id, version: resource.version, fingerprint: resource.fingerprint, role: reference.role };
  });
}

export async function registerInfographicProposal(input, { directory = MASTER_DIRECTORY } = {}) {
  if (!input || !text(input.name) || !input.formats || !text(input.formats.horizontal) || !text(input.formats.vertical)) {
    fail('Faltan datos de la infografia');
  }
  if (input.reviewOnly !== undefined && typeof input.reviewOnly !== 'boolean') fail('Modo de revision invalido');
  const target = versionDirectory(directory, input.id, input.version);
  const artDirection = prepareInfographicArtDirection(input.artDirection);
  const catalog = await loadMasterCatalog({ directory });
  const resources = await validateResources(catalog, input.resources, { reviewOnly: input.reviewOnly === true });
  const formats = {};
  const buffers = {};
  for (const format of ['horizontal', 'vertical']) {
    const bytes = await readFile(input.formats[format]);
    const metadata = await sharp(bytes).metadata();
    if (metadata.format !== 'png' || !metadata.width || !metadata.height
      || (format === 'horizontal' ? metadata.width <= metadata.height : metadata.height <= metadata.width)) {
      fail(`Se requiere un PNG ${format} con proporcion correcta`);
    }
    formats[format] = { file: `${format}.png`, sha256: sha256(bytes), width: metadata.width, height: metadata.height };
    buffers[format] = bytes;
  }
  const record = {
    schemaVersion: 1, id: input.id, version: input.version, name: input.name.trim(),
    origin: input.origin ?? null, resources, formats, artDirection, createdAt: new Date().toISOString(),
    ...(input.reviewOnly === true ? { reviewOnly: true } : {}),
  };
  await mkdir(path.dirname(target), { recursive: true });
  await mkdir(target);
  const created = [];
  try {
    for (const format of ['horizontal', 'vertical']) {
      const file = path.join(target, formats[format].file);
      await writeFile(file, buffers[format], { flag: 'wx' });
      created.push(file);
    }
    const manifest = path.join(target, 'manifest.json');
    const manifestBytes = Buffer.from(JSON.stringify(record, null, 2));
    await writeFile(manifest, manifestBytes, { flag: 'wx' });
    created.push(manifest);
    const receipt = path.join(target, 'registration.json');
    await writeFile(receipt, JSON.stringify({ manifestSha256: sha256(manifestBytes) }, null, 2), { flag: 'wx' });
    created.push(receipt);
    return record;
  } catch (error) {
    for (const file of created.reverse()) await unlink(file);
    await rmdir(target);
    throw error;
  }
}

export async function reviewInfographic({ id, version, state, observation, expectedReviewSequence, artDirectionChecks, scope = 'complete' }, { directory = MASTER_DIRECTORY } = {}) {
  if (!['approved', 'adjustments', 'rejected'].includes(state) || !text(observation)
    || !['complete', 'visual'].includes(scope)
    || (expectedReviewSequence !== undefined && (!Number.isInteger(expectedReviewSequence) || expectedReviewSequence < 0))) fail('Revision u observacion invalida');
  if (state === 'approved') validateArtDirectionReview(artDirectionChecks);
  const target = versionDirectory(directory, id, version);
  const lock = path.join(target, '.review-lock');
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const conflict = new Error('La infografía está siendo revisada; volvé a intentarlo.');
    conflict.status = 409;
    throw conflict;
  }
  try {
    const { record, manifestBytes } = await readManifest(target, id, version);
    const catalog = await loadMasterCatalog({ directory });
    const actual = await validateResources(catalog, record.resources, {
      reviewOnly: scope === 'visual' || (record.reviewOnly === true && state !== 'approved'),
    });
    if (actual.some((resource, index) => resource.fingerprint !== record.resources[index].fingerprint)) {
      fail('La huella de un recurso cambio');
    }
    const reviews = path.join(target, 'reviews');
    await mkdir(reviews, { recursive: true });
    const names = await readdir(reviews);
    const sequence = names.reduce((highest, name) => {
      const match = /^(\d{12})-[a-f0-9-]+\.json$/.exec(name);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0) + 1;
    if (expectedReviewSequence !== undefined && sequence - 1 !== expectedReviewSequence) {
      const error = new Error('La revisión cambió; recargá la infografía antes de decidir.');
      error.status = 409;
      throw error;
    }
    const event = { id: crypto.randomUUID(), sequence, state, observation: observation.trim(),
      ...(scope === 'visual' ? { scope, formats: record.formats } : {}),
      ...(state === 'approved' ? { artDirectionChecks } : {}),
      manifestSha256: sha256(manifestBytes), at: new Date().toISOString() };
    await writeFile(path.join(reviews, `${String(sequence).padStart(12, '0')}-${event.id}.json`),
      JSON.stringify(event, null, 2), { flag: 'wx' });
    return event;
  } finally {
    await rmdir(lock);
  }
}

export async function readInfographic(id, version, { directory = MASTER_DIRECTORY } = {}) {
  const target = versionDirectory(directory, id, version);
  const { record, manifestBytes } = await readManifest(target, id, version);
  let names;
  try { names = await readdir(path.join(target, 'reviews')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; names = []; }
  const reviews = await Promise.all(names.filter((name) => /^\d{12}-[a-f0-9-]+\.json$/.test(name))
    .map(async (name) => JSON.parse(await readFile(path.join(target, 'reviews', name), 'utf8'))));
  reviews.sort((a, b) => a.sequence - b.sequence);
  const latest = reviews.at(-1);
  const current = latest?.manifestSha256 === sha256(manifestBytes) ? latest : null;
  return { ...record,
    approval: current?.scope === 'visual' && current.state === 'approved' ? 'pending' : current?.state ?? 'pending',
    visualApproval: current?.state ?? 'pending', reviews };
}
