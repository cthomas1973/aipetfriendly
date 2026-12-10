import sharp from 'sharp';
import { EDITORIAL_PALETTE as C } from '../../visual-engine/brand.mjs';

export const EDITORIAL_SIZE = { width: 1080, height: 2280 };
const plain = (value) => String(value).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*#_`]/g, '').trim();
const normalize = (value) => plain(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Los extractos son literales: si el articulo cambia, la regla deja de ser aplicable.
const PROFILES = [
  { match: /perro.*trabajo/, theme: 'Convivencia en la oficina', composition: 'office', title: 'Cómo preparar a tu perro para ir al trabajo',
    intro: 'Preparación, descanso y acuerdos para compartir la oficina.',
    points: [
      ['Su rincón', 'Buscá un lugar tranquilo y alejado del bullicio', 'rest'],
      ['Un espacio seguro', 'Asegurate de que el área esté libre de objetos peligrosos, como cables o elementos que pueda morder.', 'safety'],
      ['La calma se practica', 'Podés simular situaciones de trabajo en casa, donde él deba permanecer en su lugar mientras vos realizás tus tareas.', 'home'],
      ['Acordá la convivencia', 'Hablá con ellos sobre las necesidades y límites de tu mascota.', 'people'],
      ['Organizá las reuniones', 'Si hay alguien que pueda cuidar de tu perro mientras estás en una reunión importante, sería ideal.', 'meeting'],
    ] },
  { match: /quedarse quieto/, theme: 'Educación canina', composition: 'progression',
    intro: 'Practicá la posición, la espera y la distancia de a poco.',
    points: [
      ['Prepará el lugar', 'Elegí un lugar tranquilo y sin distracciones', 'home'],
      ['Posición y señal', "Comenzá pidiéndole a tu perro que se acueste.", 'stay'],
      ['Esperá y recompensá', 'Esperá unos segundos antes de recompensarlo.', 'reward'],
      ['Distancia gradual', 'Podés dar un paso atrás y luego volver a su lado para recompensarlo.', 'distance'],
      ['A su propio ritmo', 'Practicá regularmente, pero en sesiones cortas para que no se aburra ni se frustre.', 'routine'],
    ] },
  { match: /introducir un marcador/, theme: 'Comunicación y aprendizaje', composition: 'signal',
    intro: 'Una señal clara conecta la acción con su recompensa.',
    points: [
      ['Elegí una señal', 'Podés optar por un marcador vocal o uno mecánico.', 'signal'],
      ['En el momento justo', 'Cuando tu perro realice la acción correcta, tenés que marcarlo en ese momento preciso.', 'dog'],
      ['Después, la recompensa', 'Cuando uses el marcador, asegúrate de que la recompensa siga inmediatamente después.', 'reward'],
      ['Mantené la consistencia', 'Lo importante es que elijas uno y te mantengas con él durante el entrenamiento.', 'signal'],
      ['Practicá sin apuro', 'Si notas que se distrae o pierde el interés, es mejor hacer una pausa y volver a intentarlo más tarde.', 'rest'],
    ] },
  { match: /recompensar a tu perro/, theme: 'Entrenamiento positivo', composition: 'rewards',
    intro: 'Descubrí qué lo motiva y acompañá su aprendizaje.',
    points: [
      ['Descubrí qué le gusta', 'Es importante observar qué es lo que más le gusta a tu mascota y utilizarlo como refuerzo.', 'choices'],
      ['Elegí qué enseñar', 'Para comenzar, elegí un comportamiento específico que querés que tu perro aprenda.', 'dog'],
      ['Recompensá el logro', 'Una vez que lo logre, recompensalo de inmediato.', 'reward'],
      ['Dificultad gradual', 'Repetí el proceso varias veces y, a medida que tu perro vaya entendiendo, podés ir aumentando la dificultad.', 'distance'],
      ['Respetá su ritmo', 'La clave es mantener las sesiones cortas y divertidas para que tu perro no se aburra.', 'routine'],
    ] },
  { match: /como entrenar a tu perro/, theme: 'Educación y convivencia', composition: 'learning',
    intro: 'Comandos, recompensas y práctica para aprender juntos.',
    points: [
      ['Una base compartida', "comandos básicos como 'sentado', 'quieto' y 'ven aquí'", 'dog'],
      ['Una recompensa propia', 'Algunos pueden preferir un juguete, mientras que otros se motivan más con la comida.', 'choices'],
      ['Práctica cotidiana', 'Podés dedicar unos minutos cada día a practicar los comandos.', 'routine'],
      ['Sesiones agradables', 'Además, es recomendable mantener las sesiones cortas y divertidas.', 'home'],
      ['Paciencia para aprender', 'Volvé a intentarlo más tarde y asegurate de recompensarlo cuando lo haga bien.', 'reward'],
    ] },
];

export function selectEditorialTheme(article) {
  const title = normalize(article.title);
  const profile = PROFILES.find((item) => item.match.test(title));
  if (profile) return profile;
  if (/gat/.test(title)) return { theme: 'Vida con gatos', composition: /jueg|enriqueci/.test(title) ? 'habitat' : 'care' };
  if (/cachorr/.test(title)) return { theme: 'Cachorros y aprendizaje', composition: 'progression' };
  if (/raza|caracteristic/.test(title)) return { theme: 'Características y convivencia', composition: 'comparison' };
  if (/ensen|entren/.test(title)) return { theme: 'Educación y aprendizaje', composition: 'learning' };
  return { theme: 'Cuidados y organización', composition: 'care' };
}

export function analyzeEditorialInfographic(article) {
  if (!article.content?.trim()) throw new Error('Falta el contenido original del articulo');
  const profile = selectEditorialTheme(article);
  const curated = profile.points?.every(([, quote]) => article.content.includes(quote));
  let points;
  if (curated) {
    points = profile.points.map(([heading, quote, visual]) => {
      if (!article.content.includes(quote)) throw new Error(`Extracto no respaldado: ${heading}`);
      return { heading, text: quote, anchor: quote, visual };
    });
  } else {
    const sections = [...article.content.matchAll(/^#{2,3}\s+(.+)\r?\n([\s\S]*?)(?=^#{2,3}\s|(?![\s\S]))/gm)];
    points = sections.filter(([, heading]) => !/cerrar|conclu|fuentes|referencias/i.test(heading)).slice(0, 6).map(([, heading, body]) => {
      const sentences = body.replace(/\[[^\]]+\]\([^)]+\)/g, '').split(/(?<=[.!?])\s+/u).map((s) => s.trim());
      const quote = sentences.find((s) => s.length >= 24 && s.length <= 135 && article.content.includes(s));
      return quote ? { heading: plain(heading), text: quote, anchor: quote, visual: inferVisual(heading + ' ' + quote, profile.composition) } : null;
    }).filter(Boolean);
    if (points.length < 4) {
      const sections = article.visual_plan?.sections || [];
      points = sections.map((section) => {
        const quote = section.items?.map((item) => item.anchor).find((anchor) => anchor?.length >= 24 && anchor.length <= 135 && !anchor.startsWith('#') && article.content.includes(anchor));
        return quote ? { heading: plain(section.heading), text: quote, anchor: quote, visual: inferVisual(quote, profile.composition) } : null;
      }).filter(Boolean);
    }
    if (points.length < 4 && Array.isArray(article.infographic_points)) {
      points = article.infographic_points.filter((quote) => typeof quote === 'string' && quote.length >= 24 && quote.length <= 135 && article.content.includes(quote))
        .slice(0, 6).map((quote) => ({ heading: '', text: quote, anchor: quote, visual: inferVisual(quote, profile.composition) }));
    }
  }
  points = points.filter((point, index) => points.findIndex((other) => other.anchor === point.anchor) === index);
  if (points.length < 4 || points.length > 6) throw new Error('Pendiente: no hay entre cuatro y seis extractos breves respaldados; no se inventa contenido');
  const title = profile.title || plain(article.visual_plan?.title || article.title);
  const sources = (article.sources || []).filter((s) => /^https:\/\//.test(s.url || ''));
  if (!sources.length) throw new Error('Pendiente: faltan fuentes existentes con URL HTTPS');
  const intro = (curated && profile.intro) || article.content.split(/\r?\n/).find((s) => s.length >= 24 && s.length <= 100 && !s.startsWith('#'));
  return { title, intro: intro ? plain(intro) : null, theme: profile.theme, composition: profile.composition, points, sources,
    warnings: profile.points && !curated ? ['La seleccion especifica no coincide con esta version; se usaron solo extractos literales del contenido actual.'] : [],
    species: /gat/.test(normalize(article.title)) ? 'cat' : 'dog' };
}

function inferVisual(value, composition) {
  const text = normalize(value);
  if (/premi|recompens|golosin/.test(text)) return 'reward';
  if (/jueg|juguet/.test(text)) return 'choices';
  if (/habl|comunic|cuidador/.test(text)) return 'people';
  if (/descans|tranquil|dorm/.test(text)) return 'rest';
  if (/ficha|rutina|horario/.test(text)) return 'routine';
  if (/espacio|casa|ambiente/.test(text)) return 'home';
  if (/distancia|paso/.test(text)) return 'distance';
  return composition === 'habitat' ? 'home' : 'dog';
}

const rect = (x, y, w, h, fill, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const circle = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const line = (d, color = C.ink, w = 4) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
function dog(x, y, scale = 1, sleeping = false, cat = false) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    ${line(sleeping ? 'M25 79 Q-5 80 0 49' : 'M34 69 Q-5 69 0 36', C.ink, 8)}
    <path d="${sleeping ? 'M22 76 Q21 30 68 29 Q101 28 116 63 L143 72 Q156 80 144 87 H40 Q21 88 22 76Z' : 'M32 80 Q22 40 56 33 Q82 18 105 36 L128 79Z'}" fill="${C.gold}"/>
    ${!sleeping ? rect(48, 69, 16, 43, C.gold, 6) + rect(106, 68, 16, 44, C.gold, 6) : ''}
    <path d="${sleeping ? 'M87 49 Q99 31 119 39 Q137 44 139 60 L160 66 Q174 79 154 86 H114 Q91 79 87 49Z' : 'M90 34 Q90 1 118 -3 Q148 -4 151 22 L171 36 Q178 53 150 56 L116 52Z'}" fill="${C.gold}"/>
    <path d="${cat ? (sleeping ? 'M99 48 L94 18 L118 39 L131 20 L137 58Z' : 'M100 13 L94 -23 L117 -4 L139 -23 L147 21Z') : (sleeping ? 'M100 42 Q81 38 88 64 Q97 85 109 69 L116 47Z' : 'M106 0 Q81 -5 92 32 Q101 52 114 28 L120 5Z')}" fill="${C.ink}"/>
    ${sleeping ? line('M128 57 q5 4 10 0', C.ink, 3) : circle(137, 22, 3, C.ink)}
    ${circle(sleeping ? 167 : 170, sleeping ? 72 : 39, 4, C.ink)}
    ${line(sleeping ? 'M48 85 H70 M121 86 H146' : 'M48 112 H70 M104 112 H128', C.ink, 3)}
  </g>`;
}
function person(x, y, scale = 1, flip = false) {
  return `<g transform="translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})">
    ${circle(0, 0, 22, C.peach)}
    <path d="M-23 -3 Q-28 -33 1 -31 Q28 -28 23 0 L12 -11 Q-4 -5 -12 -13 L-17 4Z" fill="${C.ink}"/>
    <path d="M-25 34 Q0 18 25 36 L39 112 H-34Z" fill="#709E89"/>
    ${line('M-16 111 L-18 167 L-34 201 M18 111 L30 165 L42 200', C.ink, 15)}
    ${line('M-36 202 H-13 M35 202 H56', C.ink, 9)}
    ${line('M22 44 L52 85 L85 66', C.peach, 13)}</g>`;
}
function reward(x, y) {
  return `<g transform="translate(${x} ${y})">${rect(0, 16, 86, 73, C.peach, 15)}${line('M10 19 Q42 -18 77 19', C.ink, 6)}
    ${circle(29, 48, 12, C.gold)}${circle(54, 64, 12, C.gold)}${line('M21 45 l9 6 M50 62 l8 4', C.ink, 2)}</g>`;
}
function notebook(x, y) {
  return rect(x, y, 142, 135, C.mint, 13) + line(`M${x + 25} ${y - 7} v23 M${x + 116} ${y - 7} v23`, C.ink, 9)
    + [47, 80, 113].map((dy) => line(`M${x + 20} ${y + dy} l7 7 11 -14 M${x + 51} ${y + dy} h65`, C.ink, 4)).join('');
}
function scene(kind, x, y, scale = 1, cat = false) {
  const pet = (dx, dy, s = 1, rest = false) => dog(dx, dy, s, rest, cat);
  let art = '';
  if (kind === 'office') {
    art = rect(0, 0, 920, 340, '#E7EFE3', 24) + rect(30, 25, 210, 170, '#B3D6C8', 12)
      + line('M135 25 V195 M30 110 H240', '#E7EFE3', 7) + circle(203, 65, 20, C.gold)
      + rect(315, 120, 55, 125, '#85AC9B', 14) + line('M350 244 V298 M326 307 L350 298 L378 307', C.ink, 7)
      + circle(388, 73, 25, C.peach) + `<path d="M363 70 Q351 38 382 39 Q414 37 416 68 L397 59 L384 63 L376 55 L374 74Z" fill="${C.ink}"/>`
      + `<path d="M372 103 Q394 93 408 115 L424 176 L399 202 L353 193 L354 133Z" fill="#709E89"/>`
      + line('M397 119 L428 165 L473 169', C.peach, 15) + line('M365 195 L422 208 Q441 211 437 230 L427 300 M389 202 L397 239 L382 300', C.ink, 17)
      + line('M426 304 H452 M377 304 H401', C.ink, 9)
      + rect(378, 184, 430, 17, C.ink, 6) + rect(395, 199, 13, 118, C.ink, 4) + rect(780, 199, 13, 118, C.ink, 4)
      + rect(500, 60, 137, 84, C.ink, 8) + rect(508, 68, 121, 67, '#B7DCCC', 4)
      + line('M523 86 H587 M523 100 H612 M523 115 H573', C.paper, 4) + line('M568 147 V169 M540 171 H600', C.ink, 6)
      + rect(640, 165, 30, 19, C.peach, 4) + line('M671 167 Q690 170 671 181', C.peach, 5)
      + rect(488, 284, 252, 39, '#B4CAB5', 22) + rect(505, 277, 218, 34, C.peach, 18)
      + pet(532, 228, .93, true) + line('M710 230 l9 -11 h-9 l9 -11', C.ink, 3)
      + rect(163, 235, 76, 25, C.mint, 6) + line('M239 247 H317 V202', '#85AC9B', 6)
      + line('M180 243 V253 M191 243 V253 M209 243 V253 M220 243 V253', C.ink, 2)
      + rect(765, 298, 57, 14, '#779A99', 7);
  } else if (kind === 'people') {
    art = person(62, 46, .75) + person(260, 46, .75, true)
      + rect(115, 3, 92, 54, C.mint, 15) + circle(137, 30, 4, C.ink) + circle(161, 30, 4, C.ink) + circle(185, 30, 4, C.ink);
  } else if (kind === 'reward' || kind === 'choices') {
    art = pet(5, 68, .9) + reward(204, 40);
    if (kind === 'choices') art += circle(243, 167, 28, '#7CACA5') + line('M223 147 Q252 158 262 187', C.paper, 4);
  } else if (kind === 'meeting' || kind === 'routine') {
    art = notebook(23, 30) + pet(182, 128, .65, true);
  } else if (kind === 'signal') {
    art = pet(12, 93, .9) + rect(192, 8, 102, 74, C.mint, 16)
      + line('M216 30 l10 22 10 -22 M250 30 v21 M250 62 v1', C.ink, 5)
      + rect(224, 124, 56, 38, C.ink, 15) + circle(252, 139, 10, C.gold);
  } else if (kind === 'distance') {
    art = pet(5, 83, .8) + person(267, 40, .65)
      + line('M45 194 H267 M45 185 V203 M267 185 V203', '#709E89', 3)
      + line('M171 180 l13 14 -13 14', C.ink, 3);
  } else if (kind === 'stay') {
    art = pet(5, 116, .85, true) + person(260, 41, .65, true)
      + line('M227 95 L206 75 L207 43', C.peach, 9)
      + line('M199 49 V34 M207 48 V29 M215 50 V34', C.peach, 4);
  } else if (kind === 'home' || kind === 'safety' || kind === 'rest') {
    art = line('M8 80 L149 4 L299 80 M33 67 V202 H278 V67', '#85AC9B', 5)
      + rect(69, 171, 183, 33, C.peach, 18) + pet(84, 125, .85, true);
  } else {
    art = person(38, 40, .65) + pet(135, 96, .95);
  }
  return `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
}

export async function renderEditorialComposition(plan, { layoutText, logo }) {
  const bounds = [];
  function text(value, x, y, width, size = 44, color = C.ink, maxLines = 4) {
    let layout;
    try { layout = layoutText(value, { size, minSize: size, maxWidth: width, maxHeight: maxLines * (size + 6), maxLines }); }
    catch (error) { throw new Error(`No cabe el texto "${value}": ${error.message}`, { cause: error }); }
    const bottom = y + layout.bottom;
    bounds.push({ text: value, left: x, right: x + Math.max(...layout.measured.map((m) => m.width)), top: y + layout.top, bottom, size });
    return layout.measured.map(({ path, bounds: b }, i) => `<path transform="translate(${x - b.x1} ${y + i * layout.leading})" d="${path.toPathData(2)}" fill="${color}" stroke="${color}" stroke-width="${size * .025}" stroke-linejoin="round"/>`).join('');
  }
  const n = (i, x, y, dark = false) => circle(x + 24, y - 14, 26, dark ? C.green : C.ink) + text(String(i + 1).padStart(2, '0'), x + 7, y - 3, 45, 28, C.white, 1);
  const heading = (point, x, y, w, color = C.ink, lines = 1) => point.heading ? text(point.heading, x, y, w, 48, color, lines) : '';
  const { width, height } = EDITORIAL_SIZE;
  let content = rect(0, 0, width, height, C.paper) + rect(48, 36, 7, 29, C.gold)
    + text(plan.theme.toUpperCase(), 74, 62, 954, 30, C.ink, 1)
    + text(plan.title, 48, 145, 984, 64, C.ink, 3);
  const titleBottom = bounds.at(-1).bottom;
  const introY = Math.max(302, titleBottom + 66);
  if (plan.intro) content += text(plan.intro, 48, introY, 984, 40, C.gray, 2);
  const start = Math.max(introY + 47, bounds.at(-1).bottom + 42);
  const count = plan.points.length;
  const cat = plan.species === 'cat';
  const footerTop = 2110;
  if (plan.composition === 'office') {
    content += rect(36, start, 1008, 434, C.ink, 25)
      + text('TRABAJO Y DESCANSO, EN EL MISMO LUGAR', 64, start + 54, 950, 33, C.paper, 1)
      + scene('office', 64, start + 78, 1.035);
    const top = start + 491;
    const step = (footerTop - top - 25) / count;
    plan.points.forEach((point, i) => {
      const y = top + i * step;
      content += n(i, 50, y) + heading(point, 120, y + 1, 900)
        + text(point.text, 50, y + 62, 980, 44, C.gray, 3);
      if (i < count - 1) content += line(`M50 ${y + step - 44} H1030`, '#CED8CA', 2);
    });
  } else if (plan.composition === 'signal') {
    content += rect(36, start, 1008, 278, C.ink, 25);
    ['dog', 'signal', 'reward'].forEach((kind, i) => {
      content += scene(kind, 74 + i * 338, start + 32, .81, cat);
      if (i < 2) content += line(`M${337 + i * 338} ${start + 130} h48 l-12 -12 m12 12 l-12 12`, C.gold, 4);
      content += text(['Acción', 'Señal', 'Recompensa'][i], 96 + i * 338, start + 247, 282, 38, C.paper, 1);
    });
    const top = start + 353;
    const step = (footerTop - top - 15) / count;
    plan.points.forEach((point, i) => {
      const y = top + i * step;
      content += n(i, 50, y) + heading(point, 120, y, 900)
        + text(point.text, 120, y + 62, 910, 44, C.gray, 3);
      if (i < count - 1) content += line(`M74 ${y + 25} V${y + step - 51}`, '#B4CAB5', 3);
    });
  } else if (plan.composition === 'rewards') {
    content += rect(36, start, 1008, 365, C.ink, 25) + scene('choices', 75, start + 65, 1.1, cat);
    content += heading(plan.points[0], 454, start + 66, 550, C.paper, 2)
      + text(plan.points[0].text, 454, start + 169, 550, 44, C.paper, 4);
    const top = start + 450;
    const step = (footerTop - top - 25) / (count - 1);
    plan.points.slice(1).forEach((point, i) => {
      const y = top + i * step;
      content += n(i + 1, 50, y) + heading(point, 120, y, 900)
        + text(point.text, 50, y + 65, 645, 44, C.gray, 4)
        + scene(point.visual, 738, y + 16, .83, cat);
      if (i < count - 2) content += line(`M50 ${y + step - 50} H1030`, '#CED8CA', 2);
    });
  } else {
    const top = start + 48;
    const step = (footerTop - top - 20) / count;
    plan.points.forEach((point, i) => {
      const y = top + i * step;
      const alternate = plan.composition === 'learning' && i % 2;
      const textX = alternate ? 386 : 50;
      const artX = alternate ? 48 : 738;
      if (i === 0 || (plan.composition === 'care' && i === 2)) content += rect(36, y - 59, 1008, step - 8, C.pale, 20);
      content += n(i, textX, y) + heading(point, textX + 70, y, 577, C.ink, 2)
        + text(point.text, textX, y + (point.heading ? 110 : 65), 648, 44, C.gray, 4)
        + scene(point.visual, artX, y + 35, .84, cat);
      if (plan.composition === 'progression' && i < count - 1) content += line(`M940 ${y + 231} v33 l-10 -10 m10 10 l10 -10`, C.green, 4);
    });
  }
  content += rect(0, footerTop, 1080, 170, '#E8ECDD')
    + text('AiPetFriendly', 211, footerTop + 57, 820, 42, C.ink, 1)
    + text('Resumen visual · Leé el artículo completo.', 211, footerTop + 109, 820, 35, C.gray, 1);
  const sourceNames = [...new Set(plan.sources.map((s) => s.organization || new URL(s.url).hostname.replace(/^www\./, '')))].join(' · ');
  content += text(`Fuentes: ${sourceNames}`, 211, footerTop + 149, 820, 27, C.gray, 1);
  for (const box of bounds) {
    if (box.left < 36 || box.right > 1045 || box.top < 0 || box.bottom > height - 8) throw new Error(`Texto fuera del lienzo: ${box.text}`);
    if (box.top < footerTop && box.bottom > footerTop - 15) throw new Error(`Texto superpuesto al pie: ${box.text}`);
  }
  for (let i = 0; i < bounds.length; i++) {
    for (const other of bounds.slice(i + 1)) {
      const box = bounds[i];
      if (Math.min(box.right, other.right) > Math.max(box.left, other.left) && Math.min(box.bottom, other.bottom) > Math.max(box.top, other.top)) {
        throw new Error(`Textos superpuestos: "${box.text}" y "${other.text}"`);
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`;
  const logoImage = await sharp(logo).resize({ width: 132, height: 125, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const png = await sharp(Buffer.from(svg)).composite([{ input: logoImage, left: 48, top: footerTop + 23 }]).png().toBuffer();
  return { png, svg, bounds, plan, dimensions: EDITORIAL_SIZE, mobileBodyPx: 44 * 390 / 1080,
    logo: { left: 48, top: footerTop + 23, width: 132, height: 125 } };
}
