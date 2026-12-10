import { mkdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { loadMasterCatalog, MASTER_DIRECTORY, readReviewJournal, VISUAL_STATES, validateMasterInventory, validateNewSource } from './master-catalog.mjs';
import { sha256 } from './catalog.mjs';

export class MasterReviewError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new MasterReviewError(status, message); };
async function withLock(directory, action) {
  const lock = path.join(directory, '.review-lock');
  try { await mkdir(lock); }
  catch (error) { if (error.code === 'EEXIST') fail(409, 'El catalogo se esta actualizando; volve a intentarlo.'); throw error; }
  try { return await action(); }
  finally { await rmdir(lock); }
}
async function replaceJson(file, value) {
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  try { await writeFile(temporary, JSON.stringify(value, null, 2), { flag: 'wx' }); await rename(temporary, file); }
  finally { await rm(temporary, { force: true }); }
}
export async function recordMasterDecision(change, { directory = MASTER_DIRECTORY } = {}) {
  if (!change || typeof change !== 'object') fail(400, 'Decision invalida');
  if (!['visual', 'license'].includes(change.type) || !(change.type === 'visual' ? VISUAL_STATES : ['pending-verification', 'verified', 'rejected']).includes(change.state)) fail(400, 'Estado de revision invalido');
  const note = typeof change.note === 'string' ? change.note.trim() : '';
  if (note.length > 2000 || (['adjustments', 'rejected'].includes(change.state) && !note)) fail(400, 'Describi la observacion en hasta 2000 caracteres.');
  if (change.type === 'license' && change.state === 'verified' && (
    typeof change.identifier !== 'string' || !change.identifier.trim() || change.identifier.length > 200
    || typeof change.evidence !== 'string' || !change.evidence.trim() || change.evidence.length > 2000)) fail(400, 'Para verificar una licencia indica sus condiciones y la evidencia.');
  return withLock(directory, async () => {
    const catalog = await loadMasterCatalog({ directory });
    const resource = catalog.resources.find((r) => r.id === change.resourceId);
    if (!resource?.source || resource.version !== change.version || resource.fingerprint !== change.fingerprint
      || resource.revision !== change.revision) fail(409, 'La version o decision cambio; recarga el recurso antes de decidir.');
    const journal = await readReviewJournal(directory);
    journal.events.push({ id: crypto.randomUUID(), resourceId: resource.id, version: resource.version,
      fingerprint: resource.fingerprint, type: change.type, state: change.state, note, at: new Date().toISOString(),
      ...(change.type === 'license' && change.state === 'verified' ? { identifier: change.identifier.trim(), evidence: change.evidence.trim() } : {}) });
    await replaceJson(path.join(directory, 'reviews.json'), journal);
    return loadMasterCatalog({ directory });
  });
}

export async function registerMasterPlan({ familyId, family, variant }, { directory = MASTER_DIRECTORY } = {}) {
  return withLock(directory, async () => {
    const catalog = await loadMasterCatalog({ directory });
    const inventoryFile = path.join(directory, 'inventory.json');
    const inventory = JSON.parse(await readFile(inventoryFile, 'utf8'));
    if (!variant || typeof variant.id !== 'string' || catalog.resources.some((r) => r.id === variant.id)) fail(400, 'Variante duplicada o invalida');
    if (variant.status !== 'planned' || variant.sourceId || variant.approval || variant.crop || variant.version) fail(400, 'La nueva variante debe estar planificada');
    let target = inventory.families.find((f) => f.id === familyId);
    if (target) {
      if (family) fail(400, 'No se reemplazan familias existentes');
      target.variants.push(variant);
    } else {
      if (!family || family.id !== familyId || inventory.families.some((f) => f.id === family.id) || family.variants) fail(400, 'Familia nueva invalida');
      target = { ...family, variants: [variant] };
      inventory.families.push(target);
    }
    validateMasterInventory(catalog.standard, inventory, catalog.sources);
    await replaceJson(inventoryFile, inventory);
    return loadMasterCatalog({ directory });
  });
}

// Importa un original ya producido y autorizado; nunca llama a un generador.
export async function registerMasterProposal(resourceId, proposal, originalFile, { directory = MASTER_DIRECTORY } = {}) {
  return withLock(directory, async () => {
    const catalog = await loadMasterCatalog({ directory });
    const current = catalog.resources.find((r) => r.id === resourceId);
    if (!current) fail(400, 'El recurso debe estar registrado en el inventario.');
    if (current.approval.visual === 'approved') fail(409, 'El recurso esta aprobado; no se reemplaza sin una solicitud de ajustes explicita.');
    if (current.source && current.approval.visual !== 'adjustments') fail(409, 'Solicita ajustes antes de importar una nueva propuesta.');
    if (!/^\d+\.\d+\.\d+$/.test(proposal?.version) || proposal.version.localeCompare(current.version || '0.0.0', 'en', { numeric: true }) <= 0) fail(400, 'La nueva propuesta requiere una version mayor.');
    validateNewSource(proposal.source);
    if (!Array.isArray(proposal.relations)) fail(400, 'Indica las relaciones, aunque no existan');
    const keys = new Set();
    for (const relation of proposal.relations) {
      if (!relation || typeof relation.id !== 'string' || typeof relation.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(relation.version) || typeof relation.role !== 'string' || !relation.role.trim()) fail(400, 'Relacion incompleta');
      const key = `${relation.id}@${relation.version}`;
      const related = catalog.resources.find((r) => r.id === relation.id);
      if (keys.has(key) || !related || !(related.version === relation.version || related.previousVersions.some((r) => r.version === relation.version))) fail(400, 'Relacion duplicada o recurso inexistente');
      keys.add(key);
    }
    const bytes = await readFile(originalFile);
    const metadata = await sharp(bytes).metadata();
    const extension = { png: 'png', jpeg: 'jpg', webp: 'webp' }[metadata.format];
    if (!extension) fail(400, 'Esta importacion admite originales PNG, JPG y WebP.');
    const filename = `${resourceId}-${proposal.version}.${extension}`;
    const source = { ...proposal.source, id: `source-${resourceId}-${proposal.version}`, file: `originals/${filename}`,
      sha256: sha256(bytes), format: metadata.format, dimensions: { width: metadata.width, height: metadata.height },
      hasTransparency: Boolean(metadata.hasAlpha), license: { status: 'pending-verification', identifier: null },
      referenceSourceIds: proposal.source.referenceSourceIds };
    const family = catalog.inventory.families.find((f) => f.id === current.familyId);
    const oldVariant = family.variants.find((v) => v.id === resourceId);
    const variant = { ...oldVariant, ...proposal, id: resourceId, status: 'pending',
      sourceId: source.id, approval: { visual: 'pending', history: [] } };
    delete variant.source;
    if (variant.stage !== oldVariant.stage) fail(400, 'Una propuesta no puede cambiar la etapa del recurso.');
    const check = structuredClone(catalog.inventory);
    check.families.find((f) => f.id === family.id).variants.splice(family.variants.findIndex((v) => v.id === resourceId), 1, variant);
    validateMasterInventory(catalog.standard, check, [...catalog.sources, source]);
    const record = { schemaVersion: 2, familyId: family.id, previousFingerprint: current.fingerprint, variant, source };
    await mkdir(path.join(directory, 'proposals'), { recursive: true });
    const target = path.join(directory, 'originals', filename);
    const recordFile = path.join(directory, 'proposals', `${resourceId}-${proposal.version}.json`);
    let copied = false;
    try {
      await writeFile(target, bytes, { flag: 'wx' }); copied = true;
      await writeFile(recordFile, JSON.stringify(record, null, 2), { flag: 'wx' });
    } catch (error) {
      if (copied) await rm(target);
      throw error;
    }
    return loadMasterCatalog({ directory });
  });
}
