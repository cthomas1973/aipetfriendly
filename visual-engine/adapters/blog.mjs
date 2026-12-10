import { STYLE_ID } from '../brand.mjs';
import { LEARNING_RESOURCES } from '../compose.mjs';

/** Adaptador opt-in: no consulta datos, no redacta ni modifica el articulo recibido. */
export function blogVisualRequest(article, selection) {
  if (!article.quality?.ready) throw new Error('El articulo no tiene validacion editorial');
  if (!Array.isArray(article.sources) || !article.sources.length) throw new Error('Faltan las fuentes existentes');
  if (selection.points?.length !== 5) throw new Error('La demostracion requiere las cinco ideas existentes');
  const sourceIds = article.sources.map((s) => s.id);
  if (sourceIds.some((id) => typeof id !== 'string' || !id)) throw new Error('Fuentes sin identificador');
  const ideas = selection.points.map((point, index) => {
    if (!article.content.includes(point.anchor) || point.anchor !== point.text) throw new Error('Extracto visual no respaldado');
    return { id: `idea-${index + 1}`, heading: point.heading, text: point.text, evidence: { quote: point.anchor, sourceIds } };
  });
  return {
    schemaVersion: 1, topic: selection.theme, title: selection.title, intro: selection.intro,
    content: article.content, ideas, species: ['dog'], piece: 'infographic',
    output: { format: 'png', width: 1080, height: 2280 }, styleId: STYLE_ID,
    resources: LEARNING_RESOURCES.map((r) => ({ ...r, tags: [...r.tags] })),
    constraints: { preserveText: true, targetDisplayWidth: 390, minBodyTextPx: 15.8, forbiddenTags: [] },
    footer: { label: 'Resumen visual · Leé el artículo completo.',
      sourceLabel: `Fuentes: ${[...new Set(article.sources.map((s) => s.organization || new URL(s.url).hostname.replace(/^www\./, '')))].join(' · ')}` },
  };
}
