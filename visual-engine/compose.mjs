import { EDITORIAL_PALETTE as C } from './brand.mjs';

export const COMPOSITION_VERSION = 'soft-scenes-0.1.0';
const text = (id, value, x, y, width, size, maxLines, role = 'body', color = C.ink) =>
  ({ kind: 'text', id, text: value, x, y, width, size, maxLines, role, color });
const rect = (x, y, width, height, fill, radius = 0) => ({ kind: 'rect', x, y, width, height, fill, radius });
const asset = (id, role, x, y, width, height, overlapGroup) => ({ kind: 'asset', id, role, x, y, width, height, overlapGroup });

export const LEARNING_RESOURCES = Object.freeze([
  { role: 'dog', tags: ['dog', 'attentive'] },
  { role: 'rest', tags: ['dog', 'rest'] },
  { role: 'person', tags: ['person', 'trainer'] },
  { role: 'reward', tags: ['reward', 'pouch'] },
  { role: 'toy', tags: ['ball'] },
  { role: 'routine', tags: ['routine', 'notebook'] },
  { role: 'home', tags: ['home', 'room'] },
]);

function learningScene(index, x, y) {
  const group = `scene-${index}`;
  if (index === 0) return [
    asset('trainer-0', 'person', x, y - 10, 155, 188, group),
    asset('dog-0', 'dog', x + 106, y + 34, 194, 162, group),
  ];
  if (index === 1) return [
    asset('dog-1', 'dog', x, y + 15, 225, 188, group),
    asset('reward-1', 'reward', x + 202, y + 22, 89, 104, group),
    asset('toy-1', 'toy', x + 213, y + 135, 80, 71, group),
  ];
  if (index === 2) return [
    asset('notebook-2', 'routine', x + 6, y - 8, 151, 170, group),
    asset('rest-2', 'rest', x + 94, y + 115, 210, 134, group),
  ];
  if (index === 3) return [
    asset('home-3', 'home', x, y - 7, 304, 224, group),
    asset('rest-3', 'rest', x + 18, y + 88, 244, 156, group),
  ];
  return [
    asset('dog-4', 'dog', x + 6, y + 4, 242, 202, group),
    asset('reward-4', 'reward', x + 213, y + 92, 83, 97, group),
  ];
}

export function composeVisual(request) {
  const { width, height } = request.output;
  const nodes = [rect(0, 0, width, height, C.paper), rect(48, 36, 7, 29, C.gold)];
  if (request.piece === 'infographic') {
    nodes.push(text('topic', request.topic.toUpperCase(), 74, 62, 954, 30, 1, 'label'),
      text('title', request.title, 48, 145, 984, 64, 3, 'title'));
    if (request.intro) nodes.push(text('intro', request.intro, 48, 302, 984, 40, 2, 'label', C.gray));
    const top = 397;
    const step = (2110 - top - 20) / request.ideas.length;
    request.ideas.forEach((idea, i) => {
      const y = top + i * step;
      const x = i % 2 ? 386 : 50;
      const artX = i % 2 ? 48 : 738;
      if (i === 0) nodes.push(rect(36, y - 59, 1008, step - 8, C.pale, 20));
      nodes.push(
        rect(x, y - 40, 49, 49, C.ink, 24),
        text(`number-${i}`, String(i + 1).padStart(2, '0'), x + 7, y - 5, 40, 28, 1, 'label', C.white),
        text(`heading-${i}`, idea.heading, x + 70, y, 577, 48, 2, 'label'),
        text(`body-${i}`, idea.text, x, y + 110, 648, 44, 4, 'body', C.gray),
        ...learningScene(i, artX, y + 42),
      );
    });
    nodes.push(rect(0, 2110, 1080, 170, '#E8ECDD'),
      text('brand', 'AiPetFriendly', 211, 2167, 820, 42, 1, 'label'),
      text('footer', request.footer.label, 211, 2219, 820, 35, 1, 'label', C.gray),
      text('sources', request.footer.sourceLabel, 211, 2259, 820, 27, 1, 'label', C.gray));
  } else {
    nodes.push(text('topic', request.topic.toUpperCase(), 74, 62, 954, 30, 1, 'label'),
      text('title', request.title, 48, 140, 984, 59, 3, 'title'),
      rect(36, 315, 1008, 385, '#E4EBDD', 28),
      asset('square-home', 'home', 526, 331, 487, 359, 'hero'),
      asset('square-person', 'person', 133, 345, 274, 333, 'hero'),
      asset('square-dog', 'dog', 353, 419, 299, 249, 'hero'),
      asset('square-rest', 'rest', 758, 512, 231, 148, 'hero'),
      asset('square-notebook', 'routine', 60, 538, 112, 126, 'hero'),
      asset('square-reward', 'reward', 612, 548, 94, 110, 'hero'),
      asset('square-toy', 'toy', 704, 595, 81, 72, 'hero'),
      text('heading-0', request.ideas[0].heading, 50, 767, 980, 48, 1, 'label'),
      text('body-0', request.ideas[0].text, 50, 828, 980, 46, 3, 'body', C.gray),
      rect(0, 970, 1080, 110, '#E8ECDD'),
      text('brand', 'AiPetFriendly', 183, 1019, 846, 38, 1, 'label'),
      text('sources', request.footer.sourceLabel, 183, 1060, 846, 29, 1, 'label', C.gray));
  }
  return { version: COMPOSITION_VERSION, width, height, nodes };
}
