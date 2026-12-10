import { STYLE_ID } from './brand.mjs';
import { LEARNING_RESOURCES } from './compose.mjs';

export class VisualValidationError extends Error {
  constructor(code, message) { super(message); this.name = 'VisualValidationError'; this.code = code; }
}
const fail = (code, message) => { throw new VisualValidationError(code, message); };
export function validateRequest(request) {
  if (request?.schemaVersion !== 1 || request.styleId !== STYLE_ID) fail('invalid-request', 'Version de contrato o estilo no admitida');
  if (!['infographic', 'social-post'].includes(request.piece)) fail('unsupported-format', 'Primera version: infografia vertical y publicacion cuadrada');
  const expected = request.piece === 'infographic' ? [1080, 2280] : [1080, 1080];
  if (request.output?.width !== expected[0] || request.output?.height !== expected[1]
    || !['png', 'webp', 'svg'].includes(request.output.format)) fail('unsupported-format', 'Dimensiones o formato no implementados; no se deforma la composicion');
  if (request.constraints?.preserveText !== true || !Array.isArray(request.constraints.forbiddenTags)
    || !Number.isFinite(request.constraints.targetDisplayWidth) || request.constraints.targetDisplayWidth < 100
    || request.constraints.targetDisplayWidth > request.output.width
    || !Number.isFinite(request.constraints.minBodyTextPx) || request.constraints.minBodyTextPx < 12) fail('invalid-request', 'Restricciones de texto invalidas');
  if (!Array.isArray(request.species) || !request.species.length || request.species.some((s) => !['dog', 'cat', 'other'].includes(s))) fail('invalid-request', 'Especie invalida');
  if (typeof request.title !== 'string' || !request.title.trim() || typeof request.topic !== 'string' || !request.topic.trim()
    || typeof request.content !== 'string' || !request.content.trim() || !request.footer?.label || !request.footer.sourceLabel) fail('invalid-request', 'Faltan textos de la solicitud');
  const count = request.piece === 'infographic' ? 5 : 1;
  if (!Array.isArray(request.ideas) || request.ideas.length !== count) fail('invalid-request', `Esta composicion requiere ${count} ideas`);
  const ids = new Set();
  for (const idea of request.ideas) {
    if (!idea.id || ids.has(idea.id) || typeof idea.heading !== 'string' || !idea.heading.trim()
      || typeof idea.text !== 'string' || !idea.text.trim()) fail('invalid-request', 'Idea vacia o ID duplicado');
    ids.add(idea.id);
    if (!request.content.includes(idea.text)) fail('unsupported-content', 'El texto visual no coincide con el contenido proporcionado');
    if (idea.evidence && (!request.content.includes(idea.evidence.quote) || !idea.evidence.quote.includes(idea.text)
      || !Array.isArray(idea.evidence.sourceIds) || !idea.evidence.sourceIds.length)) fail('unsupported-content', 'Respaldo de idea invalido');
  }
  if (!Array.isArray(request.resources) || request.resources.length !== LEARNING_RESOURCES.length) fail('invalid-request', 'Faltan roles visuales de esta composicion');
  for (const need of LEARNING_RESOURCES) {
    const actual = request.resources.filter((r) => r.role === need.role);
    if (actual.length !== 1 || !Array.isArray(actual[0].tags) || !need.tags.every((t) => actual[0].tags.includes(t))) fail('invalid-request', `Rol visual incompatible: ${need.role}`);
    const character = actual[0].character;
    if (character && (!/^aipf\.character\.[a-z0-9-]+$/.test(character.id) || !/^\d+\.\d+\.\d+$/.test(character.version)
      || ['pose', 'expression', 'perspective'].some((key) => character[key] !== undefined && (typeof character[key] !== 'string' || !character[key].trim()))
      || (character.accessories !== undefined && (!Array.isArray(character.accessories) || character.accessories.some((a) => typeof a !== 'string' || !a.trim()))))) fail('invalid-request', 'Seleccion de personaje invalida');
  }
  const dog = request.resources.find((r) => r.role === 'dog').character;
  const rest = request.resources.find((r) => r.role === 'rest').character;
  if ((dog || rest) && (!dog || !rest || dog.id !== rest.id || dog.version !== rest.version)) fail('invalid-request', 'Las poses del perro deben pertenecer al mismo personaje y version');
  if (request.preferredAssets && (!Array.isArray(request.preferredAssets) || request.preferredAssets.some((id) => typeof id !== 'string'))) fail('invalid-request', 'Recursos preferidos invalidos');
}
const intersect = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1
  && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
const luminance = (hex) => {
  const values = hex.slice(1).match(/../g).map((v) => parseInt(v, 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
};
export const contrastRatio = (a, b) => {
  const pair = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (pair[0] + .05) / (pair[1] + .05);
};
export function validateComposition(composition, boxes, assetBoxes, request) {
  for (const box of [...boxes, ...assetBoxes]) {
    if (box.left < 0 || box.top < 0 || box.right > composition.width || box.bottom > composition.height) fail('overflow', `Elemento fuera del lienzo: ${box.id}`);
  }
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (boxes.slice(i + 1).some((other) => intersect(box, other)) || assetBoxes.some((other) => intersect(box, other))) fail('overlap', `Texto superpuesto: ${box.id}`);
  }
  for (let i = 0; i < assetBoxes.length; i++) {
    if (assetBoxes.slice(i + 1).some((b) => intersect(assetBoxes[i], b)
      && (!assetBoxes[i].overlapGroup || assetBoxes[i].overlapGroup !== b.overlapGroup))) fail('overlap', 'Ilustraciones de escenas diferentes superpuestas');
  }
  const body = boxes.filter((b) => b.role === 'body');
  const mobileBodyPx = Math.min(...body.map((b) => b.size * request.constraints.targetDisplayWidth / composition.width));
  if (mobileBodyPx < request.constraints.minBodyTextPx) fail('illegible', 'El cuerpo no cumple el minimo legible en la vista solicitada');
  return { mobileBodyPx, visualApproval: 'pending', warnings: [], textBoxes: boxes };
}
