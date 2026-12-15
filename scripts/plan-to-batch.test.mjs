import { describe, expect, it } from 'vitest';
import { prepareInfographicArtDirection } from '../visual-engine/art-direction.mjs';
import { planToBatch } from '../visual-engine/plan-to-batch.mjs';
import { planElements, validateInfographicDraft } from '../api/cron/_blog-infographic-plan.js';

const raw = (petVisible) => ({
  title: 'Perdiste a tu perro', subtitle: 'Pasos para encontrarlo', footer: 'No pierdas la esperanza',
  steps: [['Actuá rápido', 'Buscalo en tu barrio', 'actua-rapido', 'outdoors'], ['Avisá a otros', 'Informá a tus vecinos', 'avisa-a-otros', 'outdoors'], ['Llamá a refugios', 'Y a veterinarias', 'llama-a-refugios', 'clinic']]
    .map(([heading, detail, key, setting]) => ({ heading, detail, scene: { key, action: `Una persona realiza el paso «${heading}» en un entorno cotidiano y seguro, con calma.`, setting, needs_person: true, pet_visible: petVisible, objects: ['teléfono'] } })),
});
const planOf = (petVisible) => {
  const { draft } = validateInfographicDraft(raw(petVisible));
  const { steps, reused, missing } = planElements(draft, 'dog');
  return { version: 1, status: 'proposed', species: 'dog', title: draft.title, subtitle: draft.subtitle, footer: draft.footer, steps, elements: { reused, missing }, estimated_generations: 6 };
};

describe('plan visual a lote de generacion', () => {
  it('no usa el personaje de la mascota en las escenas donde no aparece', () => {
    const plan = planOf(false);
    for (const step of plan.steps) expect(step.scene.references.map((ref) => ref.id)).toEqual(['char-human-trainer-young-adult', 'scene-living-room-default']);
    expect(plan.elements.reused.map((ref) => ref.id)).not.toContain('char-dog-canelo-adult');
    expect(plan.elements.missing).toEqual([]);
    expect(planOf(true).steps[0].scene.references.map((ref) => ref.id)).toContain('char-dog-canelo-adult');
  });

  it('arma una escena horizontal y otra vertical por paso, con planes de arte válidos y distintos por formato', () => {
    const batch = planToBatch(planOf(false), { articleId: 'post-1', articleName: 'Qué hacer si perdiste a tu perro: pasos a seguir', batchId: 'perdido-20261215', consent: 'Autorización de prueba.' });
    expect(batch.articles[0]).toMatchObject({ articleId: 'post-1', layout: 'steps-with-scenes', title: 'Perdiste a tu perro' });
    expect(batch.articles[0].steps).toHaveLength(3);
    expect(batch.scenes).toHaveLength(6);
    expect(batch.scenes.map((scene) => scene.format)).toEqual(['horizontal', 'vertical', 'horizontal', 'vertical', 'horizontal', 'vertical']);
    expect(new Set(batch.scenes.map((scene) => scene.id)).size).toBe(6);
    expect(batch.scenes[0]).toMatchObject({ id: 'scene-actua-rapido-perdido-20261215-horizontal', familyId: 'scene-actua-rapido' });
    for (const scene of batch.scenes) {
      expect(scene.id.startsWith(`${scene.familyId}-`)).toBe(true);
      const prepared = prepareInfographicArtDirection(batch.brief(0, scene));
      expect(prepared.requests.horizontal.prompt).toContain(scene.kind === 'llama-a-refugios' ? 'veterinaria' : 'exterior cotidiano');
      expect(batch.brief(0, scene).participants).toBe('Aparecen una cuidadora adulta con la identidad de la referencia.');
    }
    expect(batch.batchScenes[0].horizontal).toHaveLength(3);
    expect(batch.batchScenes[0].vertical).toHaveLength(3);
  });

  it('rechaza un plan que no está listo', () => {
    expect(() => planToBatch({ status: 'failed' }, { articleId: 'a', articleName: 'b', batchId: 'c', consent: 'd' })).toThrow('no está listo');
  });
});
