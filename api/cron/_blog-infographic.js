import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { analyzeEditorialInfographic, renderEditorialComposition } from './_blog-infographic-editorial.js';
export { layoutText as layoutInfographicText } from '../../visual-engine/typography.mjs';
import { layoutText as layoutInfographicText } from '../../visual-engine/typography.mjs';
export { BRAND } from '../../visual-engine/brand.mjs';
import { LOGO_SHA256 } from '../../visual-engine/brand.mjs';

export const INFOGRAPHIC_VERSION = 'visual-editorial-v3.1-mobile-scenes';
export const OFFICIAL_LOGO_SHA256 = LOGO_SHA256;
const ICONS = new Set(['home', 'caregiver', 'residence', 'food', 'water', 'rest', 'carrier', 'litter', 'record',
  'routine', 'medicine', 'contact', 'message', 'phone', 'history', 'agenda', 'safety', 'wellbeing', 'cat', 'info']);
const LAYOUTS = ['comparison', 'scene', 'record', 'conversation', 'timeline', 'relationship'];
const normalized = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function infographicContentHash(article) {
  return crypto.createHash('sha256').update(JSON.stringify({ title: article.title, content: article.content, sources: article.sources?.map((source) => ({ url: source.url, hash: source.text_sha256 })), plan: article.visual_plan, version: INFOGRAPHIC_VERSION })).digest('hex');
}

export function validateVisualPlan(article) {
  const plan = article.visual_plan;
  const issues = [];
  if (!plan || !['process', 'comparison', 'scene', 'relationships'].includes(plan.kind)) return { valid: false, issues: ['Falta un plan visual editorial'] };
  if (typeof plan.title !== 'string' || plan.title.length < 15 || plan.title.length > 72) issues.push('Titulo visual fuera de rango');
  if (!Array.isArray(plan.sections) || plan.sections.length < 3 || plan.sections.length > 5) issues.push('Se requieren de tres a cinco bloques visuales');
  let textLength = 0;
  const layouts = new Set();
  for (const section of plan.sections || []) {
    if (!LAYOUTS.includes(section.layout)) issues.push('Composicion visual desconocida');
    layouts.add(section.layout);
    if (!section.heading || section.heading.length > 42) issues.push('Encabezado visual demasiado extenso');
    if (!Array.isArray(section.items) || section.items.length < 1 || section.items.length > 5) issues.push('Cantidad de objetos visuales fuera de rango');
    for (const item of section.items || []) {
      textLength += (item.label || '').length;
      if (!ICONS.has(item.icon)) issues.push('Icono no disponible');
      if (typeof item.label !== 'string' || item.label.length < 3 || item.label.length > 28) issues.push('Etiqueta visual demasiado extensa');
      if (typeof item.anchor !== 'string' || item.anchor.length < 12 || !article.content.includes(item.anchor)) issues.push('Objeto visual sin respaldo literal en el articulo');
      const words = normalized(item.label).split(/\W+/).filter((word) => word.length > 3);
      if (!words.every((word) => normalized(item.anchor).includes(word))) issues.push('Etiqueta no respaldada por su fragmento');
    }
  }
  if (layouts.size < 2) issues.push('La composicion no debe ser una plantilla uniforme de tarjetas');
  if (textLength > 460) issues.push('Exceso de texto dentro del grafico');
  if (typeof plan.closing !== 'string' || plan.closing.length > 100 || !article.content.includes(plan.closing)) issues.push('Cierre visual sin respaldo literal');
  return { valid: issues.length === 0, issues: [...new Set(issues)], renderer: INFOGRAPHIC_VERSION };
}

export async function loadOfficialLogo() {
  let buffer;
  try {
    buffer = await readFile(new URL('../../public/logo-aipetfriendly.png', import.meta.url));
  } catch {
    const response = await fetch('https://www.aipetfriendly.ar/logo-aipetfriendly.png', { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Logo oficial no disponible: no se genera una imitacion');
    buffer = Buffer.from(await response.arrayBuffer());
  }
  if (crypto.createHash('sha256').update(buffer).digest('hex') !== OFFICIAL_LOGO_SHA256) throw new Error('El recurso no coincide con el logo oficial verificado');
  return buffer;
}

export async function renderVisualInfographic(article, options) {
  return (await renderEditorialInfographic(article, options)).png;
}

export async function renderEditorialInfographic(article, { logoLoader = loadOfficialLogo } = {}) {
  if (!article.quality?.ready) throw new Error('Grafico pendiente: el articulo no tiene validacion editorial');
  const plan = analyzeEditorialInfographic(article);
  const logo = await logoLoader();
  if (crypto.createHash('sha256').update(logo).digest('hex') !== OFFICIAL_LOGO_SHA256) throw new Error('Logo no autorizado');
  return renderEditorialComposition(plan, { layoutText: layoutInfographicText, logo });
}
