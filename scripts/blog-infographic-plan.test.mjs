import { describe, expect, it } from 'vitest';
import { buildInfographicPlan, planElements, validateInfographicDraft } from '../api/cron/_blog-infographic-plan.js';

const draft = (overrides = {}) => ({
  title: 'Elegí y usá el transportador', subtitle: 'Que tu gato lo sienta como un lugar seguro.', footer: 'Viajamos tranquilos',
  steps: [
    { heading: 'Elegí el tipo', detail: 'Rígido o blando, según tu gato.', scene: { key: 'tipos', action: 'Dos transportadores, uno rígido y otro blando, apoyados en el suelo del living con el gato sentado delante.', setting: 'home', needs_person: false, objects: ['transportador rígido', 'transportador blando'] } },
    { heading: 'Acostumbralo de a poco', detail: 'Puerta abierta, manta y premios.', scene: { key: 'acostumbrar', action: 'La cuidadora deja un premio dentro del transportador abierto mientras el gato se asoma con curiosidad.', setting: 'home', needs_person: true, objects: ['premio', 'manta'] } },
    { heading: 'Viajá con seguridad', detail: 'Cerrado y sujeto con el cinturón.', scene: { key: 'viaje', action: 'El transportador cerrado viaja asegurado con el cinturón en el asiento trasero del auto, con el gato tranquilo dentro.', setting: 'vehicle', needs_person: false, objects: ['cinturón'] } },
  ],
  ...overrides,
});
const article = { title: 'Cómo elegir y usar un transportador para tu gato', species: 'cat', content: 'Texto del artículo.', visual_plan: { sections: [{ heading: 'Tipos' }] } };

describe('plan visual de la infografia', () => {
  it('arma el plan con tres pasos, una escena por paso en ambos formatos y sin generar nada', async () => {
    const calls = [];
    const plan = await buildInfographicPlan(article, { requestJson: async (prompt) => { calls.push(prompt); return draft(); }, now: () => new Date('2026-12-14T15:00:00Z') });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('Cómo elegir y usar un transportador para tu gato');
    expect(plan).toMatchObject({ version: 1, status: 'proposed', layout: 'steps-with-scenes', species: 'cat', estimated_generations: 6, created_at: '2026-12-14T15:00:00.000Z' });
    expect(plan.steps).toHaveLength(3);
    for (const step of plan.steps) expect(step.scene).toMatchObject({ status: 'to-generate', formats: ['horizontal', 'vertical'] });
    expect(plan.elements.missing).toEqual([]);
  });

  it('reutiliza personaje, cuidadora, escenario base y objetos de la biblioteca segun cada escena', () => {
    const { steps, reused } = planElements(validateInfographicDraft(draft()).draft, 'cat');
    expect(steps[0].scene.references.map((ref) => ref.id)).toEqual(['char-cat-tabby-adult', 'scene-living-room-default']);
    expect(steps[1].scene.references.map((ref) => ref.id)).toEqual(['char-cat-tabby-adult', 'char-human-trainer-young-adult', 'scene-living-room-default', 'obj-treats-default']);
    expect(steps[1].scene.described_objects).toEqual(['manta']);
    expect(steps[0].scene.described_objects).toEqual(['transportador rígido', 'transportador blando']);
    expect(reused.map((ref) => ref.id)).toEqual(expect.arrayContaining(['char-cat-tabby-adult', 'char-human-trainer-young-adult', 'obj-treats-default', 'scene-living-room-default']));
    expect(new Set(reused.map((ref) => `${ref.id}@${ref.version}`)).size).toBe(reused.length);
  });

  it('marca como faltante el personaje de una especie que la biblioteca no tiene', () => {
    const { missing, steps } = planElements(validateInfographicDraft(draft()).draft, 'rabbit');
    expect(missing).toEqual([{ kind: 'character', description: expect.stringContaining('rabbit') }]);
    expect(steps[0].scene.references.some((ref) => ref.id.startsWith('char-'))).toBe(false);
  });

  it('reintenta una vez devolviéndole al modelo los problemas y acepta la corrección', async () => {
    const prompts = [];
    const tooLong = draft({ steps: [draft().steps[0], { ...draft().steps[1], heading: 'Un título demasiado largo para el paso', detail: 'x'.repeat(70) }, draft().steps[2]] });
    const plan = await buildInfographicPlan(article, { requestJson: async (prompt) => { prompts.push(prompt); return prompts.length === 1 ? tooLong : draft(); } });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('paso 2: titulo no entra en la tarjeta');
    expect(prompts[1]).toContain('maximo 2 lineas');
    expect(prompts[1]).toContain('frases más cortas');
    expect(plan.status).toBe('proposed');
  });

  it('si el reintento también falla, no inventa un plan y lo informa', async () => {
    const calls = [];
    await expect(buildInfographicPlan(article, { requestJson: async () => { calls.push(1); return draft({ title: 'Corto' }); } })).rejects.toThrow('Plan visual invalido');
    expect(calls).toHaveLength(2);
  });

  it('rechaza planes con otra cantidad de pasos, textos fuera de rango o escenas repetidas', async () => {
    const bad = [draft({ steps: draft().steps.slice(0, 2) }), draft({ title: 'Corto' }),
      draft({ steps: draft().steps.map((step) => ({ ...step, scene: { ...step.scene, key: 'igual' } })) }),
      draft({ steps: [{ ...draft().steps[0], detail: 'x'.repeat(80) }, ...draft().steps.slice(1)] })];
    for (const value of bad) await expect(buildInfographicPlan(article, { requestJson: async () => value })).rejects.toThrow('Plan visual invalido');
  });
});
