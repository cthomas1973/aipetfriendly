export const ART_DIRECTION_VERSION = '1.1.0';
export const LEGACY_INFOGRAPHIC_WARNING = 'La plantilla de montaje no verifica la integración de escenas ni cumple automáticamente la dirección de arte; requiere revisión visual y una composición nueva compatible.';

export const ART_DIRECTION_CHECKS = Object.freeze([
  ['scene', 'La escena se entiende y representa el contenido.'],
  ['interaction', 'Las posturas y la interacción son naturales.'],
  ['gaze', 'Las miradas apuntan a la persona, el objeto o el estímulo correcto.'],
  ['objects', 'Los objetos están sostenidos o apoyados, sin elementos flotantes.'],
  ['anatomy', 'La anatomía, las distancias y las proporciones son coherentes.'],
  ['perspective', 'Los elementos comparten perspectiva y posición espacial.'],
  ['lighting', 'La iluminación y las sombras de contacto son coherentes.'],
  ['depth', 'La escena tiene profundidad y continuidad espacial.'],
  ['framing', 'El encuadre responde al contenido y se diferencia cuando corresponde.'],
  ['identity', 'Los personajes y la identidad visual conservan sus rasgos y estilo.'],
  ['text', 'Los textos son legibles y no están cortados ni superpuestos.'],
  ['formats', 'Ambos formatos tienen diseño propio y el mismo contenido editorial.'],
].map(([id, label]) => Object.freeze({ id, label })));

const RULES = Object.freeze([
  'Concebir cada ilustración como una escena completa, no como recortes pegados: personajes, animales, objetos y entorno comparten escala, perspectiva, posición, luz, sombras de contacto, profundidad y contexto.',
  'Representar la acción y relaciones del contenido: orientar cuerpos, cabezas y miradas hacia el participante o estímulo correcto; respetar anatomía, distancias y proporciones.',
  'Los premios, juguetes, correas, marcadores, recipientes y demás objetos deben estar sostenidos o apoyados de forma natural, a escala y altura coherentes; sin elementos flotantes ni atravesados.',
  'Variar intencionalmente planos, perspectivas, distribución y distancias según el contenido; no repetir una escena principal cambiando solo los textos.',
  'Respetar identidad, rasgos, colores, proporciones y accesorios de personajes registrados; usar variantes disponibles sin regenerar ni alterar originales aprobados.',
  'Diseñar horizontal y vertical por separado, con encuadre, escala, distribución y espacio de texto propios. Conservar contenido editorial y versión compartidos; no estirar, recortar ni reubicar automáticamente una misma composición.',
  'Mantener estética editorial cálida, paleta institucional, logo correcto y tipografía legible en español, con jerarquía clara, sin cortes ni superposiciones.',
  'No sustituir recursos faltantes con imágenes genéricas. Usar solo recursos elegibles y conservar instrucciones editoriales específicas que no contradigan estas reglas.',
]);

const fields = ['action', 'participants', 'relationship', 'gaze', 'handsAndObjects', 'objects',
  'identity', 'focus', 'proportions', 'lighting', 'depth', 'variation'];
const formatFields = ['framing', 'perspective', 'layout', 'textSpace'];
const validText = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 4000;

export function prepareInfographicArtDirection(brief) {
  if (!brief || !validText(brief.editorialContent) || fields.some((key) => !validText(brief[key]))
    || (brief.specificInstructions !== undefined && (typeof brief.specificInstructions !== 'string' || brief.specificInstructions.length > 4000))
    || !brief.formats || ['horizontal', 'vertical'].some((format) =>
      !brief.formats[format] || formatFields.some((key) => !validText(brief.formats[format][key]))
      || (brief.formats[format].specificInstructions !== undefined
        && (typeof brief.formats[format].specificInstructions !== 'string' || brief.formats[format].specificInstructions.length > 4000)))) {
    throw new Error('Falta el plan editorial o de escena para ambos formatos');
  }
  const plan = {
    editorialContent: brief.editorialContent.trim(),
    ...Object.fromEntries(fields.map((key) => [key, brief[key].trim()])),
    specificInstructions: (brief.specificInstructions || '').trim(),
    formats: Object.fromEntries(['horizontal', 'vertical'].map((format) =>
      [format, { ...Object.fromEntries(formatFields.map((key) => [key, brief.formats[format][key].trim()])),
        specificInstructions: (brief.formats[format].specificInstructions || '').trim() }])),
  };
  if (formatFields.every((key) => plan.formats.horizontal[key] === plan.formats.vertical[key])) {
    throw new Error('Cada formato requiere un plan de encuadre y distribución propio');
  }
  const priority = 'El estándar general es obligatorio y prevalece sobre las indicaciones particulares. Si hay una contradicción, detené la solicitud y pedí una corrección; no produzcas una imagen.';
  const common = [
    `Dirección de arte AiPetFriendly para infografías v${ART_DIRECTION_VERSION}:`,
    ...RULES.map((rule, index) => `${index + 1}. ${rule}`),
    priority,
  ];
  const requests = Object.fromEntries(['horizontal', 'vertical'].map((format) => {
    const scene = Object.freeze({
      editorialContent: plan.editorialContent,
      ...Object.fromEntries(fields.map((key) => [key, plan[key]])),
      specificInstructions: plan.specificInstructions,
      ...Object.fromEntries(formatFields.map((key) => [key, plan.formats[format][key]])),
      formatInstructions: plan.formats[format].specificInstructions,
    });
    const prompt = [...common, `Datos específicos de la escena y del formato ${format}:`,
      JSON.stringify(scene), priority].join('\n');
    return [format, Object.freeze({ schemaVersion: 1, piece: 'infographic', format,
      standardVersion: ART_DIRECTION_VERSION, rules: RULES, conflictPolicy: 'stop-and-correct', scene, prompt })];
  }));
  const prompts = Object.fromEntries(Object.entries(requests).map(([format, request]) => [format, request.prompt]));
  return { version: ART_DIRECTION_VERSION, plan, prompts, requests };
}

export async function requestInfographicScene(brief, format, options = {}) {
  const { reviewRequest, generateScene } = options || {};
  if (!['horizontal', 'vertical'].includes(format) || typeof reviewRequest !== 'function' || typeof generateScene !== 'function') {
    throw new Error('Se requieren formato, revisión del plan y proveedor de escena');
  }
  const request = prepareInfographicArtDirection(brief).requests[format];
  const review = await reviewRequest(request);
  if (review?.approved !== true || !validText(review.evidence)) {
    throw new Error('La solicitud requiere revisión del plan y resolución de contradicciones antes de generar');
  }
  const result = await generateScene(request);
  if (result === null || result === undefined) throw new Error('El proveedor no devolvió un resultado para la escena');
  return result;
}

export function validateArtDirectionReview(checks) {
  if (!checks || typeof checks !== 'object' || Array.isArray(checks)
    || ART_DIRECTION_CHECKS.some(({ id }) => checks[id] !== true)
    || Object.keys(checks).some((id) => !ART_DIRECTION_CHECKS.some((check) => check.id === id))) {
    throw new Error('La aprobación requiere revisar todos los criterios de dirección de arte en ambos formatos');
  }
}
