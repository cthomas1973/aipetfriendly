import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { analyzeEditorialInfographic, renderEditorialComposition, selectEditorialTheme } from '../api/cron/_blog-infographic-editorial.js';
import { loadOfficialLogo, layoutInfographicText } from '../api/cron/_blog-infographic.js';
import { createReviewServer, reviewHtml } from './serve-infographic-review.mjs';
import { renewBatch } from './renew-blog-infographics.mjs';

const source = { id: 'existing', title: 'Fuente conservada', url: 'https://www.cats.org.uk/example', organization: 'Cats Protection' };
const fixture = (title = 'Juegos y enriquecimiento para tu gato') => ({
  title, quality: { ready: true }, sources: [source],
  content: [
    'Compartí momentos de juego y conservá sus lugares conocidos.',
    '## Su espacio\n\nConservá sus lugares de descanso y escondites conocidos.',
    '## El juego\n\nObservá qué juguetes prefiere durante los momentos compartidos.',
    '## La rutina\n\nAnotá las rutinas habituales para la persona que lo cuida.',
    '## La compañía\n\nAcordá con el cuidador cómo compartir las novedades de cada visita.',
  ].join('\n\n'),
});

describe('composicion editorial y fidelidad', () => {
  it('extrae cuatro ideas literales sin cambiar texto, fuentes ni aprobaciones', () => {
    const article = { ...fixture(), vet_review: { approved: true } };
    const before = structuredClone(article);
    const plan = analyzeEditorialInfographic(article);
    expect(plan.points).toHaveLength(4);
    expect(plan.points.every((p) => article.content.includes(p.text) && p.anchor === p.text)).toBe(true);
    expect(article).toEqual(before);
    expect(plan.species).toBe('cat');
  });
  it('distingue temas sin invocar servicios de IA', () => {
    const titles = ['Mi perro en el trabajo', 'Cómo quedarse quieto', 'Cómo introducir un marcador',
      'Cómo recompensar a tu perro', 'Cómo entrenar a tu perro', 'Juego para gatos', 'Razas y características', 'Cuidados diarios'];
    expect(new Set(titles.map((title) => selectEditorialTheme({ title }).composition)).size).toBeGreaterThanOrEqual(7);
  });
  it('no inventa ideas cuando faltan fuentes o contenido suficiente', () => {
    expect(() => analyzeEditorialInfographic({ ...fixture(), sources: [] })).toThrow('fuentes');
    expect(() => analyzeEditorialInfographic({ ...fixture(), content: 'Solo una idea.' })).toThrow('cuatro y seis');
    const changed = fixture('Cómo preparar a tu perro para ir al trabajo');
    const extracted = analyzeEditorialInfographic(changed);
    expect(extracted.warnings).toHaveLength(1);
    expect(extracted.points.every((p) => changed.content.includes(p.text))).toBe(true);
  });
  it('mantiene cuerpo legible a 390 px, glifos en curvas y textos sin superposicion', async () => {
    const plan = analyzeEditorialInfographic(fixture());
    const result = await renderEditorialComposition(plan, { layoutText: layoutInfographicText, logo: await loadOfficialLogo() });
    expect(result.mobileBodyPx).toBeGreaterThanOrEqual(15.8);
    expect(result.dimensions).toEqual({ width: 1080, height: 2280 });
    expect(result.svg).not.toContain('<text');
    expect(result.svg).not.toContain('\uFFFD');
    expect(result.bounds.every((b) => b.right <= 1045 && b.bottom < 2280)).toBe(true);
  });
});

describe('revision local sin cambios remotos', () => {
  it('escapa contenido y conserva controles de comparacion y estados', () => {
    const html = reviewHtml({ articles: [{ title: '</script><img src=x>' }], retained: [] });
    expect(html).not.toContain('</script><img');
    expect(html).toContain('390 px');
    expect(html).toContain('Rechazar esta infografía');
    expect(html).toContain('Ningún botón publica');
  });
  it('persiste decisiones, rechaza una version obsoleta y bloquea escrituras de otro origen', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'aipf-review-'));
    const server = createReviewServer(dir);
    try {
      await writeFile(path.join(dir, 'inventory.json'), JSON.stringify({ articles: [
        { id: 'draft', status: 'review', contentHash: 'content', imageHash: 'png' },
      ] }));
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const base = `http://127.0.0.1:${server.address().port}`;
      const request = (change, origin = base) => fetch(base + '/decisions', { method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'draft', state: 'approved', contentHash: 'content', imageHash: 'png', ...change }) });
      expect((await request({})).status).toBe(200);
      expect(JSON.parse(await readFile(path.join(dir, 'decisions.json'), 'utf8')).draft.state).toBe('approved');
      expect((await request({ contentHash: 'old' })).status).toBe(409);
      expect((await request({}, 'https://other.example')).status).toBe(403);
      expect((await (await fetch(base + '/decisions')).json()).draft.state).toBe('approved');
    } finally { await new Promise((resolve) => server.close(resolve)); await rm(dir, { recursive: true, force: true }); }
  });
  it('rechaza publicar registros publicados y lotes mayores a dos', async () => {
    await expect(renewBatch({ batchSize: 3 })).rejects.toThrow('uno o dos');
    const dir = await mkdtemp(path.join(tmpdir(), 'aipf-renew-'));
    try {
      const snapshot = path.join(dir, 'input.json');
      await writeFile(snapshot, JSON.stringify({ rows: [{ id: 'published', status: 'published' }] }));
      await expect(renewBatch({ snapshot, out: dir })).rejects.toThrow('solo borradores');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
