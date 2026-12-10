import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { loadMasterCatalog, resolveMasterResource, validateMasterInventory, OFFICIAL_STANDARD } from './master-catalog.mjs';

async function fixture() {
  const [standard, inventory, sources] = await Promise.all(['standard.json', 'inventory.json', 'sources.json']
    .map(async (f) => JSON.parse(await readFile(new URL('./master-catalog/' + f, import.meta.url)))));
  return { standard, inventory, sources: sources.sources };
}
describe('catalogo maestro de retrato editorial', () => {
  it('conserva originales verificables y distingue referencia, propuesta y plan', async () => {
    const catalog = await loadMasterCatalog();
    expect(catalog.standard).toMatchObject({ ...OFFICIAL_STANDARD, status: 'approved' });
    expect(catalog.inventory.families).toHaveLength(45);
    expect(catalog.resources).toHaveLength(catalog.inventory.families.reduce((total, family) => total + family.variants.length, 0));
    expect(catalog.resources.filter((r) => r.source).map((r) => r.id)).toEqual(expect.arrayContaining([
      'char-dog-canelo-puppy', 'char-dog-canelo-adult', 'char-dog-canelo-senior',
      'char-dog-canelo-adult-resting', 'char-dog-canelo-adult-walking', 'char-dog-canelo-adult-looking-up',
      'char-cat-tabby-kitten', 'char-cat-tabby-adult', 'char-cat-tabby-senior',
      'char-human-trainer-young-adult', 'obj-treats-default', 'scene-living-room-default',
      'scene-office-default', 'obj-clicker-default',
      'scene-training-interaction-default', 'scene-stay-interaction-default',
      'scene-marker-interaction-default', 'scene-reward-interaction-default',
      'scene-training-interaction-vertical-20261209',
    ]));
    for (const id of ['char-dog-canelo-adult-resting', 'char-dog-canelo-adult-walking',
      'char-dog-canelo-adult-looking-up', 'char-human-trainer-young-adult', 'obj-treats-default',
      'scene-living-room-default', 'scene-office-default', 'obj-clicker-default',
      'scene-training-interaction-default', 'scene-stay-interaction-default',
      'scene-marker-interaction-default', 'scene-reward-interaction-default']) {
      const proposal = JSON.parse(await readFile(new URL(`./master-catalog/proposals/${id}-1.0.0.json`, import.meta.url)));
      expect(proposal).toMatchObject({ variant: { version: '1.0.0', approval: { visual: 'pending' } },
        source: { license: { status: 'pending-verification' } } });
      const resource = catalog.resources.find((r) => r.id === id);
      if (resource.eligible) expect(resolveMasterResource(catalog, id, '1.0.0').id).toBe(id);
      else expect(() => resolveMasterResource(catalog, id, '1.0.0')).toThrow('no elegible');
    }
    expect(catalog.approvedResources.map((r) => r.id)).toContain('char-dog-canelo-adult');
    expect(catalog.resources.find((r) => r.id === 'char-dog-canelo-adult').dimensions).toEqual({ width: 627, height: 627 });
  });
  it('no admite otro estilo ni otra version de estandar aunque aparezca como aprobado', async () => {
    for (const alter of [
      (f) => { f.standard.id = 'other-style'; },
      (f) => { f.inventory.standard.version = '2.0.0'; },
      (f) => { f.inventory.families[0].standard = { id: 'aipf-soft-editorial-v1', version: '1.0.0' }; },
      (f) => { f.inventory.families[0].variants[0].standard = { id: 'other', version: '1.0.0' }; },
    ]) {
      const f = await fixture(); alter(f);
      expect(() => validateMasterInventory(f.standard, f.inventory, f.sources)).toThrow(/[Ee]standar|estilo/);
    }
  });
  it('impide promover propuestas sin revision visual y sin licencia verificada', async () => {
    const f = await fixture();
    const adult = f.inventory.families[0].variants[1];
    adult.status = 'approved';
    expect(() => validateMasterInventory(f.standard, f.inventory, f.sources)).toThrow('licencia');
    const source = f.sources.find((s) => s.id === adult.sourceId);
    source.license = { status: 'verified', identifier: 'test-only', evidence: 'Condiciones verificadas en fixture sintetico' };
    expect(() => validateMasterInventory(f.standard, f.inventory, f.sources)).not.toThrow();
    adult.approval.visual = 'pending';
    expect(() => validateMasterInventory(f.standard, f.inventory, f.sources)).toThrow('revision visual');
  });
  it('rechaza duplicados, recortes fuera del original y falsos recursos planificados', async () => {
    for (const alter of [
      (f) => { f.inventory.families.push(structuredClone(f.inventory.families[0])); },
      (f) => { f.inventory.families[0].variants[0].crop.width = 9999; },
      (f) => { f.inventory.families[1].variants[0].sourceId = f.sources[0].id; },
      (f) => { f.sources[0].file = '../secret.png'; },
    ]) {
      const f = await fixture(); alter(f);
      expect(() => validateMasterInventory(f.standard, f.inventory, f.sources)).toThrow();
    }
  });
  it('no confunde referencias y planificaciones con ilustraciones disponibles', async () => {
    const catalog = await loadMasterCatalog();
    expect(catalog.resources.filter((r) => r.familyId === 'obj-cat-carrier')).toHaveLength(1);
    for (const resource of catalog.resources.filter((r) => r.status === 'planned')) {
      expect(resource.source).toBeNull(); expect(resource.dimensions).toBeNull(); expect(resource.format).toBeNull();
    }
    expect(catalog.resources.filter((r) => r.familyId === 'char-dog-canelo').every((r) => r.masterVariantId === 'char-dog-canelo-adult')).toBe(true);
    expect(catalog.resources.some((r) => r.compatibleWith.includes('soft-editorial'))).toBe(false);
  });
});
