import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { sha256 } from './catalog.mjs';

export const OFFICIAL_STANDARD = Object.freeze({ id: 'aipf-editorial-portrait', version: '1.0.0' });
export const MASTER_DIRECTORY = fileURLToPath(new URL('./master-catalog/', import.meta.url));
export const VISUAL_STATES = ['pending', 'approved', 'adjustments', 'rejected'];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const matchesStandard = (value) => value?.id === OFFICIAL_STANDARD.id && value.version === OFFICIAL_STANDARD.version;
const nonempty = (value) => typeof value === 'string' && Boolean(value.trim());
const stringList = (value) => Array.isArray(value) && value.every(nonempty);

export function validateNewSource(source) {
  assert(source && nonempty(source.generatedAt) && Number.isFinite(Date.parse(source.generatedAt))
    && nonempty(source.tool) && nonempty(source.model) && nonempty(source.generationRecord)
    && stringList(source.referenceInputs) && stringList(source.referenceSourceIds)
    && stringList(source.intendedUses) && source.intendedUses.length > 0
    && stringList(source.ownerDeclarations) && stringList(source.technicalEvidence)
    && (source.licenseDocument === null || nonempty(source.licenseDocument)), 'Procedencia nueva incompleta');
}

export function validateMasterInventory(standard, inventory, sources) {
  assert(matchesStandard(standard) && standard.status === 'approved' && matchesStandard(inventory.standard), 'Estandar incompatible: requiere una decision de diseño explicita');
  assert(inventory.schemaVersion === 1 && Array.isArray(inventory.families) && Array.isArray(sources), 'Inventario maestro invalido');
  const sourceIds = new Set();
  for (const source of sources) {
    assert(source.id && !sourceIds.has(source.id), 'Origen duplicado o sin ID');
    sourceIds.add(source.id);
    const extension = { png: 'png', jpeg: 'jpg', webp: 'webp' }[source.format];
    assert(extension && new RegExp(`^originals/[a-z0-9.-]+\\.${extension}$`).test(source.file) && /^[a-f0-9]{64}$/.test(source.sha256)
      && source.origin && source.tool && source.consent
      && Number.isInteger(source.dimensions?.width) && source.dimensions.width > 0
      && Number.isInteger(source.dimensions?.height) && source.dimensions.height > 0
      && ['pending-verification', 'verified'].includes(source.license?.status)
      && Array.isArray(source.referenceSourceIds), `Procedencia incompleta: ${source.id}`);
    if (source.license.status === 'verified') assert(source.license.identifier && source.license.evidence, 'Licencia verificada sin condiciones documentadas');
  }
  assert(sourceIds.has(standard.referenceSourceId), 'Falta referencia del estandar');
  for (const source of sources) assert(source.referenceSourceIds.every((id) => sourceIds.has(id) && id !== source.id), 'Referencia de origen inexistente');
  const ids = new Set();
  for (const family of inventory.families) {
    assert(/^(char|obj|scene|graphic|comp)-[a-z0-9-]+$/.test(family.id) && !ids.has(family.id), 'Familia duplicada o invalida');
    ids.add(family.id);
    assert(['character', 'object', 'scenario', 'graphic', 'composition'].includes(family.category) && family.name && family.species
      && family.characteristics?.length && Array.isArray(family.variants) && family.variants.length
      && Number.isInteger(family.batch) && family.batch >= 1 && family.batch <= 5, `Familia incompleta: ${family.id}`);
    if (family.standard) assert(matchesStandard(family.standard), 'Familia de estilo incompatible');
    if (family.masterVariantId) assert(family.variants.some((v) => v.id === family.masterVariantId), 'Maestro inexistente en la familia');
    if (['dog', 'cat'].includes(family.species) && family.category === 'character') assert(family.morphology?.type && typeof family.morphology.representsSpecificBreed === 'boolean', 'Falta morfologia de mascota');
    for (const variant of family.variants) {
      assert(variant.id.startsWith(family.id + '-') && !ids.has(variant.id), 'Variante duplicada o ajena a su familia');
      ids.add(variant.id);
      assert(variant.name && ['planned', 'pending', 'approved', 'rejected', 'archived'].includes(variant.status), 'Estado de variante invalido');
      if (family.category === 'character') assert(variant.stage, 'Falta etapa de personaje');
      if (variant.standard) assert(matchesStandard(variant.standard), 'Variante de estilo incompatible');
      if (variant.status === 'planned') {
        assert(!variant.sourceId && !variant.approval && !variant.crop, 'Un recurso planificado no puede aparentar estar generado o aprobado');
        continue;
      }
      const source = sources.find((s) => s.id === variant.sourceId);
      assert(source && /^\d+\.\d+\.\d+$/.test(variant.version) && variant.pose && variant.expression
        && variant.perspective && variant.lighting && Array.isArray(variant.warnings), 'Metadatos de recurso generado incompletos');
      const crop = variant.crop;
      assert(crop && ['left', 'top', 'width', 'height'].every((key) => Number.isInteger(crop[key]))
        && crop.left >= 0 && crop.top >= 0 && crop.width > 0 && crop.height > 0
        && crop.left + crop.width <= source.dimensions.width && crop.top + crop.height <= source.dimensions.height, 'Recorte fuera del original');
      assert(VISUAL_STATES.includes(variant.approval?.visual) && Array.isArray(variant.approval.history), 'Falta historial de revision');
      if (variant.approval.visual === 'approved') assert(variant.approval.history.some((h) => h.state === 'approved' && h.date && h.evidence), 'Aprobacion visual sin evidencia');
      if (variant.status === 'approved') assert(variant.approval.visual === 'approved'
        && source.license.status === 'verified', 'Recurso no habilitado: falta revision visual o licencia verificada');
    }
  }
}

export async function readReviewJournal(directory = MASTER_DIRECTORY) {
  let journal;
  try { journal = JSON.parse(await readFile(path.join(directory, 'reviews.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return { schemaVersion: 1, events: [] }; throw error; }
  assert(journal.schemaVersion === 1 && Array.isArray(journal.events), 'Historial de revision invalido');
  const ids = new Set();
  for (const event of journal.events) {
    assert(event.id && !ids.has(event.id) && typeof event.resourceId === 'string'
      && /^\d+\.\d+\.\d+$/.test(event.version) && /^[a-f0-9]{64}$/.test(event.fingerprint)
      && ['visual', 'license'].includes(event.type) && typeof event.note === 'string'
      && event.note.length <= 2000 && typeof event.at === 'string' && Number.isFinite(Date.parse(event.at)), 'Evento de revision invalido');
    assert(event.type === 'visual' ? VISUAL_STATES.includes(event.state)
      : ['pending-verification', 'verified', 'rejected'].includes(event.state), 'Estado de revision invalido');
    if (event.state === 'adjustments' || event.state === 'rejected') assert(event.note.trim(), 'Observacion obligatoria');
    if (event.type === 'license' && event.state === 'verified') assert(event.identifier?.trim() && event.evidence?.trim(), 'Licencia sin evidencia');
    ids.add(event.id);
  }
  return journal;
}

export function masterFingerprint(variant, family, standard, source) {
  return sha256(JSON.stringify({ variant, family: { id: family.id, characteristics: family.characteristics, morphology: family.morphology }, standard, source }));
}

export async function loadMasterCatalog({ directory = MASTER_DIRECTORY } = {}) {
  const [standard, inventory, provenance] = await Promise.all(['standard.json', 'inventory.json', 'sources.json']
    .map(async (file) => JSON.parse(await readFile(path.join(directory, file), 'utf8'))));
  assert(provenance.schemaVersion === 1, 'Version de procedencia incompatible');
  validateMasterInventory(standard, inventory, provenance.sources);
  const previous = new Map();
  let proposals;
  try { proposals = await readdir(path.join(directory, 'proposals')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; proposals = []; }
  const records = await Promise.all(proposals.filter((file) => file.endsWith('.json')).map(async (file) =>
    JSON.parse(await readFile(path.join(directory, 'proposals', file), 'utf8'))));
  records.sort((a, b) => a.variant?.version?.localeCompare(b.variant?.version, 'en', { numeric: true }) || 0);
  for (const proposal of records) {
    const family = inventory.families.find((f) => f.id === proposal.familyId);
    const index = family?.variants.findIndex((v) => v.id === proposal.variant?.id);
    assert(index !== undefined && index >= 0, 'Propuesta sin recurso registrado');
    const old = family.variants[index];
    const oldSource = provenance.sources.find((s) => s.id === old.sourceId);
    assert([1, 2].includes(proposal.schemaVersion) && proposal.previousFingerprint === masterFingerprint(old, family, inventory.standard, oldSource)
      && proposal.variant.version.localeCompare(old.version || '0.0.0', 'en', { numeric: true }) > 0
      && proposal.variant.status === 'pending' && proposal.variant.approval?.visual === 'pending'
      && proposal.variant.approval.history.length === 0, 'Propuesta incompatible con la version anterior');
    if (proposal.schemaVersion === 2) {
      validateNewSource(proposal.source);
      assert(proposal.source.license.status === 'pending-verification', 'Una propuesta nueva debe tener licencia pendiente');
    }
    if (oldSource) previous.set(old.id, [...(previous.get(old.id) || []), { variant: old, source: oldSource }]);
    family.variants[index] = proposal.variant;
    provenance.sources.push(proposal.source);
  }
  // Se valida con todas las propuestas cargadas: una propuesta puede referenciar el origen de otra que se ordena despues por nombre.
  if (records.length) validateMasterInventory(standard, inventory, provenance.sources);
  for (const source of provenance.sources) {
    const bytes = await readFile(path.join(directory, source.file));
    assert(sha256(bytes) === source.sha256, `Original modificado: ${source.id}`);
    const metadata = await sharp(bytes).metadata();
    assert(metadata.format === source.format && metadata.width === source.dimensions.width
      && metadata.height === source.dimensions.height && Boolean(metadata.hasAlpha) === source.hasTransparency, `Formato, dimensiones o transparencia diferentes: ${source.id}`);
  }
  const journal = await readReviewJournal(directory);
  const usedEvents = new Set();
  function reviewVersion(variant, family, source) {
    const fingerprint = masterFingerprint(variant, family, inventory.standard, source);
    const events = journal.events.filter((e) => e.resourceId === variant.id && e.version === variant.version && e.fingerprint === fingerprint);
    events.forEach((e) => usedEvents.add(e.id));
    const visual = events.filter((e) => e.type === 'visual').at(-1)?.state || variant.approval?.visual || 'pending';
    const licenseEvent = events.filter((e) => e.type === 'license').at(-1);
    const license = licenseEvent ? { status: licenseEvent.state, identifier: licenseEvent.identifier || null, evidence: licenseEvent.evidence || null }
      : source?.license || { status: 'pending-verification', identifier: null };
    const generated = Boolean(source);
    return { ...variant, fingerprint, revision: events.length, status: generated ? visual : 'planned',
      approval: { visual, history: [...(variant.approval?.history || []), ...events] }, license,
      source: source || null, format: source?.format || null,
      dimensions: variant.crop ? { width: variant.crop.width, height: variant.crop.height } : null,
      eligible: generated && variant.status !== 'archived' && visual === 'approved' && license.status === 'verified' };
  }
  const resources = inventory.families.flatMap((family) => family.variants.map((variant) => {
    const source = provenance.sources.find((s) => s.id === variant.sourceId);
    return { ...reviewVersion(variant, family, source), familyId: family.id, masterVariantId: family.masterVariantId || family.variants[0].id,
      category: family.category, species: family.species, batch: family.batch,
      characteristics: [...family.characteristics, ...(variant.expectedCharacteristics || [])], morphology: family.morphology || null,
      standard: inventory.standard, version: variant.version || null,
      previousVersions: (previous.get(variant.id) || []).map((old) => reviewVersion(old.variant, family, old.source)),
      compatibleWith: `${inventory.standard.id}@${inventory.standard.version}`,
    };
  }));
  const versions = new Map();
  for (const resource of resources) {
    if (resource.version) versions.set(`${resource.id}@${resource.version}`, resource);
    for (const old of resource.previousVersions) versions.set(`${old.id}@${old.version}`, old);
  }
  const visited = new Set();
  const active = new Set();
  function checkRelations(resource) {
    const key = `${resource.id}@${resource.version}`;
    if (visited.has(key)) return resource.eligible;
    assert(!active.has(key), 'Relacion circular entre recursos');
    active.add(key);
    const relations = resource.relations ?? [];
    assert(Array.isArray(relations), 'Relaciones invalidas');
    let dependenciesEligible = true;
    const seen = new Set();
    for (const relation of relations) {
      assert(relation && nonempty(relation.id) && /^\d+\.\d+\.\d+$/.test(relation.version) && nonempty(relation.role), 'Relacion incompleta');
      const relatedKey = `${relation.id}@${relation.version}`;
      assert(!seen.has(relatedKey) && versions.has(relatedKey), 'Relacion duplicada o recurso inexistente');
      seen.add(relatedKey);
      if (!checkRelations(versions.get(relatedKey))) dependenciesEligible = false;
    }
    resource.eligible = resource.eligible && dependenciesEligible;
    active.delete(key);
    visited.add(key);
    return resource.eligible;
  }
  for (const resource of versions.values()) checkRelations(resource);
  return { standard, inventory, sources: provenance.sources, resources,
    staleDecisions: journal.events.filter((e) => !usedEvents.has(e.id)),
    approvedResources: resources.filter((r) => r.eligible) };
}

export function resolveMasterResource(catalog, id, version) {
  const resource = catalog.resources.find((r) => r.id === id);
  const selected = resource?.version === version ? resource : resource?.previousVersions.find((r) => r.version === version);
  assert(selected?.eligible, 'Recurso o version no elegible para reutilizacion');
  return selected;
}
