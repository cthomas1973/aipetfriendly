import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile, readdir } from 'node:fs/promises';
import sharp from 'sharp';
import { loadMasterCatalog, MASTER_DIRECTORY } from '../visual-engine/master-catalog.mjs';
import { recordMasterDecision } from '../visual-engine/master-review.mjs';
import { masterReviewHtml } from './master-review-page.mjs';
import { readInfographic, reviewInfographic } from '../visual-engine/infographic-library.mjs';
import { infographicMasterReviewHtml } from './infographic-master-review-page.mjs';
import { prepareInfographicArtDirection, validateArtDirectionReview } from '../visual-engine/art-direction.mjs';

const infographicId = /^infographic-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const infographicVersion = /^\d+\.\d+\.\d+$/;

async function listInfographics(directory) {
  const root = path.join(directory, 'infographics');
  let ids;
  try { ids = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const catalog = await loadMasterCatalog({ directory });
  const records = [];
  for (const id of ids.filter((entry) => entry.isDirectory() && infographicId.test(entry.name))) {
    const versions = await readdir(path.join(root, id.name), { withFileTypes: true });
    for (const version of versions.filter((entry) => entry.isDirectory() && infographicVersion.test(entry.name))) {
      const record = await readInfographic(id.name, version.name, { directory });
      const blockedResources = record.resources.filter((ref) => {
        const resource = catalog.resources.find((r) => r.id === ref.id && r.version === ref.version);
        return !resource?.eligible || resource.fingerprint !== ref.fingerprint;
      }).map((ref) => ref.id);
      records.push({ ...record, blockedResources });
    }
  }
  return records.sort((a, b) => a.name.localeCompare(b.name, 'es') || b.version.localeCompare(a.version, 'en', { numeric: true }));
}

export function createMasterReviewServer({ directory = MASTER_DIRECTORY } = {}) {
  return http.createServer(async (req, res) => {
    const send = (status, data, mime = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
      res.end(Buffer.isBuffer(data) || typeof data === 'string' ? data : JSON.stringify(data));
    };
    try {
      const host = req.headers.host;
      if (!host || !/^127\.0\.0\.1:\d+$/.test(host)) return send(403, { error: 'Host no permitido' });
      const origin = `http://${host}`;
      if (req.headers.origin && req.headers.origin !== origin) return send(403, { error: 'Origen no permitido' });
      const url = new URL(req.url, origin);
      if (url.pathname === '/infographics/prepare' && req.method === 'POST') {
        if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) return send(403, { error: 'Se requiere una solicitud local JSON del mismo origen' });
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > 60000) return send(413, { error: 'Solicitud demasiado grande' }); chunks.push(chunk); }
        let brief;
        try { brief = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return send(400, { error: 'JSON invalido' }); }
        try { return send(200, prepareInfographicArtDirection(brief)); }
        catch (error) { return send(400, { error: error.message }); }
      }
      if (url.pathname === '/infographics/decision' && req.method === 'POST') {
        if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) return send(403, { error: 'Se requiere una solicitud local JSON del mismo origen' });
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > 12000) return send(413, { error: 'Solicitud demasiado grande' }); chunks.push(chunk); }
        let change;
        try { change = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return send(400, { error: 'JSON invalido' }); }
        if (!infographicId.test(change?.id || '') || !infographicVersion.test(change?.version || '')
          || !['approved', 'adjustments', 'rejected'].includes(change?.state)
          || typeof change?.observation !== 'string' || !change.observation.trim() || change.observation.length > 2000
          || !Number.isInteger(change.expectedReviewSequence) || change.expectedReviewSequence < 0) return send(400, { error: 'Revision invalida' });
        if (change.state === 'approved') {
          try { validateArtDirectionReview(change.artDirectionChecks); }
          catch (error) { return send(400, { error: error.message }); }
        }
        await reviewInfographic(change, { directory });
        return send(200, await readInfographic(change.id, change.version, { directory }));
      }
      if (req.method === 'POST' && url.pathname === '/decision') {
        if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) return send(403, { error: 'Se requiere una solicitud local JSON del mismo origen' });
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > 12000) return send(413, { error: 'Solicitud demasiado grande' }); chunks.push(chunk); }
        let change;
        try { change = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return send(400, { error: 'JSON invalido' }); }
        return send(200, await recordMasterDecision(change, { directory }));
      }
      if (req.method !== 'GET') return send(405, { error: 'Metodo no permitido' });
      if (url.pathname === '/infographics') return send(200, infographicMasterReviewHtml(), 'text/html; charset=utf-8');
      if (url.pathname === '/infographics/catalog') return send(200, await listInfographics(directory));
      if (url.pathname === '/infographics/image') {
        const id = url.searchParams.get('id'); const version = url.searchParams.get('version'); const format = url.searchParams.get('format');
        if (!infographicId.test(id || '') || !infographicVersion.test(version || '') || !['horizontal', 'vertical'].includes(format)) return send(400, { error: 'Imagen invalida' });
        const record = await readInfographic(id, version, { directory });
        return send(200, await readFile(path.join(directory, 'infographics', id, version, record.formats[format].file)), 'image/png');
      }
      if (!['/', '/catalog', '/image', '/reference'].includes(url.pathname)) return send(404, { error: 'Recurso no encontrado' });
      const catalog = await loadMasterCatalog({ directory });
      if (url.pathname === '/') return send(200, masterReviewHtml(catalog), 'text/html; charset=utf-8');
      if (url.pathname === '/catalog') return send(200, catalog);
      if (url.pathname === '/reference') {
        const source = catalog.sources.find((s) => s.id === catalog.standard.referenceSourceId);
        return send(200, await readFile(path.join(directory, source.file)), 'image/png');
      }
      const resource = catalog.resources.find((r) => r.id === url.searchParams.get('id'));
      const version = resource && [resource, ...resource.previousVersions].find((r) => r.version === url.searchParams.get('version') && r.fingerprint === url.searchParams.get('fingerprint'));
      if (!version?.source) return send(404, { error: 'Version de imagen no encontrada' });
      const original = await readFile(path.join(directory, version.source.file));
      if (url.searchParams.get('original') === '1') {
        return send(200, original, { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }[version.source.format]);
      }
      return send(200, await sharp(original).extract(version.crop).png().toBuffer(), 'image/png');
    } catch (error) {
      console.error('Revision del catalogo maestro:', error.message);
      send(error.status || 500, { error: error.status ? error.message : 'No se pudo completar la operacion del catalogo. Revisa el error del servidor.' });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.argv[2] || 4320);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Puerto invalido');
  const server = createMasterReviewServer();
  server.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Revision individual persistente: http://127.0.0.1:${port}`));
}
