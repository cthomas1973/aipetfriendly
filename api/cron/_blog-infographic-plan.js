import { BASE_SCENES, LIBRARY_VERSION, OBJECTS, PERSON, characterFor } from '../../visual-engine/library-index.mjs';

export const INFOGRAPHIC_PLAN_VERSION = 1;
const LIMITS = { title: [12, 42], subtitle: [12, 52], footer: [6, 24], heading: [4, 26], detail: [12, 34], action: [40, 420] };
const SETTINGS = ['home', 'office', 'outdoors', 'vehicle', 'clinic', 'other'];
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function infographicPlanPrompt(article) {
  const sections = (article.visual_plan?.sections || []).map((section) => section.heading).filter(Boolean);
  return [
    'Sos el director de arte de AiPetFriendly (Argentina). Diseñá el RESUMEN VISUAL de este artículo como una infografía de exactamente 3 pasos, cada uno ilustrado con su propia escena.',
    `Artículo: ${article.title}.`,
    `Especie protagonista: ${article.species || 'mascota doméstica'}.`,
    sections.length ? `Secciones del artículo: ${sections.join(' | ')}.` : '',
    `Texto del artículo (resumido): ${clean(article.content).slice(0, 2500)}`,
    'Respondé SOLO un JSON con: title (12-42 caracteres), subtitle (12-52), footer (6-24, una frase breve de cierre), y steps: arreglo de 3 objetos con heading (4-26 caracteres, voseo rioplatense), detail (12-34 caracteres, voseo), y scene: {key (slug en minúsculas con guiones), action (40-420 caracteres: qué se ve exactamente, quién hace qué, sin texto ni logos en la imagen), setting (home|office|outdoors|vehicle|clinic|other), needs_person (true si aparece una persona), objects (arreglo de hasta 4 objetos que aparecen)}.',
    'Reglas: ideas fieles al artículo y a sus fuentes, nada clínico ni de diagnóstico, escenas cotidianas y seguras, sin marcas comerciales. No inventes datos que el artículo no diga.',
  ].filter(Boolean).join('\n');
}

function within(value, [min, max]) { return typeof value === 'string' && value.length >= min && value.length <= max; }

export function validateInfographicDraft(raw) {
  const issues = [];
  const draft = { title: clean(raw?.title), subtitle: clean(raw?.subtitle), footer: clean(raw?.footer), steps: [] };
  for (const field of ['title', 'subtitle', 'footer']) if (!within(draft[field], LIMITS[field])) issues.push(`${field} fuera de rango`);
  if (!Array.isArray(raw?.steps) || raw.steps.length !== 3) issues.push('Se requieren exactamente 3 pasos');
  for (const [index, step] of (Array.isArray(raw?.steps) ? raw.steps : []).entries()) {
    const heading = clean(step?.heading);
    const detail = clean(step?.detail);
    const scene = step?.scene || {};
    const key = clean(scene.key).toLowerCase();
    const action = clean(scene.action);
    const setting = SETTINGS.includes(scene.setting) ? scene.setting : 'other';
    if (!within(heading, LIMITS.heading)) issues.push(`paso ${index + 1}: titulo fuera de rango`);
    if (!within(detail, LIMITS.detail)) issues.push(`paso ${index + 1}: detalle fuera de rango`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,4}$/.test(key)) issues.push(`paso ${index + 1}: clave de escena invalida`);
    if (!within(action, LIMITS.action)) issues.push(`paso ${index + 1}: accion de escena fuera de rango`);
    draft.steps.push({ heading, detail, scene: { key, action, setting, needs_person: scene.needs_person === true,
      objects: (Array.isArray(scene.objects) ? scene.objects : []).map(clean).filter(Boolean).slice(0, 4) } });
  }
  if (new Set(draft.steps.map((step) => step.scene.key)).size !== draft.steps.length) issues.push('Las escenas deben ser distintas');
  return { draft, issues };
}

// Cruza el borrador con la biblioteca: que se reutiliza, que falta y cuantas generaciones haria falta pedir.
export function planElements(draft, species) {
  const character = characterFor(species);
  const reused = new Map();
  const missing = [];
  const add = (entry) => { if (entry) reused.set(`${entry.id}@${entry.version}`, { id: entry.id, version: entry.version, role: entry.role }); };
  if (character) add(character);
  else missing.push({ kind: 'character', description: `Personaje de la especie «${species || 'mascota'}» aprobado en la biblioteca` });
  const steps = draft.steps.map((step) => {
    const references = [];
    if (character) references.push({ id: character.id, version: character.version, role: character.role });
    if (step.scene.needs_person) { add(PERSON); references.push({ id: PERSON.id, version: PERSON.version, role: PERSON.role }); }
    const base = BASE_SCENES.find((entry) => entry.setting === step.scene.setting) || BASE_SCENES[0];
    add(base); references.push({ id: base.id, version: base.version, role: base.role });
    const described = [];
    for (const name of step.scene.objects) {
      const object = OBJECTS.find((entry) => entry.keywords.some((word) => name.toLowerCase().includes(word)));
      if (object) { add(object); if (!references.some((ref) => ref.id === object.id)) references.push({ id: object.id, version: object.version, role: object.role }); }
      else described.push(name);
    }
    return { heading: step.heading, detail: step.detail,
      scene: { ...step.scene, references, described_objects: described, status: 'to-generate', formats: ['horizontal', 'vertical'] } };
  });
  return { steps, reused: [...reused.values()], missing };
}

// Plan visual propuesto para un articulo: no genera imagenes ni consume creditos de imagen.
// Si el modelo se pasa de los largos que admite el diseno, se le devuelven los problemas concretos y se reintenta una vez.
export async function buildInfographicPlan(article, { requestJson, now = () => new Date() } = {}) {
  const prompt = infographicPlanPrompt(article);
  let { draft, issues } = validateInfographicDraft(await requestJson(prompt));
  if (issues.length) {
    ({ draft, issues } = validateInfographicDraft(await requestJson([prompt,
      `Tu respuesta anterior tuvo estos problemas: ${issues.join('; ')}.`,
      'Corregilos respetando estrictamente los largos máximos (heading hasta 26 caracteres y detail hasta 34, contando espacios): usá frases más cortas. Respondé de nuevo el JSON completo.'].join('\n'))));
  }
  if (issues.length) throw new Error(`Plan visual invalido: ${issues.join('; ')}`);
  const { steps, reused, missing } = planElements(draft, article.species);
  return {
    version: INFOGRAPHIC_PLAN_VERSION, status: 'proposed', layout: 'steps-with-scenes', library_version: LIBRARY_VERSION,
    created_at: now().toISOString(), species: article.species || null,
    title: draft.title, subtitle: draft.subtitle, footer: draft.footer, steps,
    elements: { reused, missing },
    estimated_generations: steps.length * 2,
  };
}
