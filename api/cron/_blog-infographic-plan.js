import { BASE_SCENES, LIBRARY_VERSION, OBJECTS, PERSON, characterFor } from '../../visual-engine/library-index.mjs';
import { layoutText } from '../../visual-engine/typography.mjs';

export const INFOGRAPHIC_PLAN_VERSION = 1;
const LIMITS = { title: [12, 60], subtitle: [12, 70], footer: [6, 40], heading: [4, 40], detail: [12, 60], action: [40, 420] };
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
    'Respondé SOLO un JSON con: title (hasta 40 caracteres), subtitle (hasta 48), footer (hasta 22, una frase breve de cierre), y steps: arreglo de 3 objetos con heading (máximo 3 palabras y 22 caracteres, ninguna palabra de más de 12 letras, voseo rioplatense), detail (máximo 5 palabras y 30 caracteres, voseo), y scene: {key (slug en minúsculas con guiones), action (40-420 caracteres: qué se ve exactamente, quién hace qué, sin texto ni logos en la imagen), setting (home|office|outdoors|vehicle|clinic|other), needs_person (true si aparece una persona), pet_visible (true solo si la mascota protagonista aparece en la escena; false si el paso ocurre sin ella, por ejemplo cuando está perdida o ausente), objects (arreglo de hasta 4 objetos que aparecen)}.',
    'Reglas: ideas fieles al artículo y a sus fuentes, nada clínico ni de diagnóstico, escenas cotidianas y seguras, sin marcas comerciales. No inventes datos que el artículo no diga.',
  ].filter(Boolean).join('\n');
}

function within(value, [min, max]) { return typeof value === 'string' && value.length >= min && value.length <= max; }

// Los textos se validan contra el diseno real (fuente y tamanos de scene-infographic.mjs): si entran en la
// tarjeta en ambos formatos, son validos; contar caracteres a ojo no es confiable.
const TEXT_FIT = {
  title: [{ size: 90, maxWidth: 1670, maxLines: 1 }, { size: 80, maxWidth: 930, maxLines: 2 }],
  subtitle: [{ size: 56, maxWidth: 1670, maxLines: 1 }, { size: 44, maxWidth: 930, maxLines: 1 }],
  footer: [{ size: 38, maxWidth: 480, maxLines: 1 }, { size: 34, maxWidth: 470, maxLines: 1 }],
  heading: [{ size: 66, maxWidth: 420, maxLines: 2 }, { size: 60, maxWidth: 505, maxLines: 2 }],
  detail: [{ size: 65, maxWidth: 480, maxLines: 2 }, { size: 52, maxWidth: 560, maxLines: 3 }],
};
function fits(field, value) {
  try {
    for (const spec of TEXT_FIT[field]) layoutText(value, { ...spec, minSize: spec.size, maxHeight: spec.size * spec.maxLines * 1.3 });
    return true;
  } catch { return false; }
}
const textOk = (field, value) => within(value, LIMITS[field]) && fits(field, value);

export function validateInfographicDraft(raw) {
  const issues = [];
  const draft = { title: clean(raw?.title), subtitle: clean(raw?.subtitle), footer: clean(raw?.footer), steps: [] };
  for (const field of ['title', 'subtitle', 'footer']) if (!textOk(field, draft[field])) issues.push(`${field} no entra en el diseño`);
  if (!Array.isArray(raw?.steps) || raw.steps.length !== 3) issues.push('Se requieren exactamente 3 pasos');
  for (const [index, step] of (Array.isArray(raw?.steps) ? raw.steps : []).entries()) {
    const heading = clean(step?.heading);
    const detail = clean(step?.detail);
    const scene = step?.scene || {};
    const key = clean(scene.key).toLowerCase();
    const action = clean(scene.action);
    const setting = SETTINGS.includes(scene.setting) ? scene.setting : 'other';
    if (!textOk('heading', heading)) issues.push(`paso ${index + 1}: titulo no entra en la tarjeta («${heading}»: maximo 2 lineas de unos 13 caracteres)`);
    if (!textOk('detail', detail)) issues.push(`paso ${index + 1}: detalle no entra en la tarjeta («${detail}»: maximo 2 lineas de unos 15 caracteres)`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,4}$/.test(key)) issues.push(`paso ${index + 1}: clave de escena invalida`);
    if (!within(action, LIMITS.action)) issues.push(`paso ${index + 1}: accion de escena fuera de rango`);
    draft.steps.push({ heading, detail, scene: { key, action, setting, needs_person: scene.needs_person === true, pet_visible: scene.pet_visible !== false,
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
  if (!character && draft.steps.some((step) => step.scene.pet_visible)) {
    missing.push({ kind: 'character', description: `Personaje de la especie «${species || 'mascota'}» aprobado en la biblioteca` });
  }
  const steps = draft.steps.map((step) => {
    const references = [];
    if (character && step.scene.pet_visible) { add(character); references.push({ id: character.id, version: character.version, role: character.role }); }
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
export async function buildInfographicPlan(article, { requestJson, now = () => new Date(), attempts = 2 } = {}) {
  const prompt = infographicPlanPrompt(article);
  let { draft, issues } = validateInfographicDraft(await requestJson(prompt));
  for (let attempt = 1; issues.length && attempt < attempts; attempt += 1) {
    ({ draft, issues } = validateInfographicDraft(await requestJson([prompt,
      `Tu respuesta anterior tuvo estos problemas: ${issues.join('; ')}.`,
      'Corregilos con frases más cortas: heading de máximo 3 palabras y ninguna palabra de más de 12 letras; detail de máximo 5 palabras. Respondé de nuevo el JSON completo.'].join('\n'))));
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
