import { getSupabaseAdminClient, sendJson } from '../cron/generate-blog-post.js';
import { readPublishedInfographic } from './_infographic-service.js';
import { createPublicationDerivative } from '../../visual-engine/publication-derivatives.mjs';

// Entrega pública de infografías publicadas. Se sirve desde infographic-catalog.js (GET)
// para no superar las 12 funciones del plan Hobby; vercel.json reescribe /api/infographic.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Metodo no permitido' });
  const { id, version, format, delivery } = req.query || {};
  if (typeof id !== 'string' || typeof version !== 'string' || typeof format !== 'string'
    || !/^infographic-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
    || !/^\d+\.\d+\.\d+$/.test(version) || !['horizontal', 'vertical'].includes(format)
    || (delivery !== undefined && !['blog', 'instagram'].includes(delivery))
    || (delivery === 'blog' && format !== 'horizontal')) {
    return sendJson(res, 400, { error: 'Identidad o formato invalido' });
  }
  try {
    const image = await readPublishedInfographic(getSupabaseAdminClient(),
      { id, version, format });
    if (!image) return sendJson(res, 404, { error: 'Infografia no disponible' });
    const result = delivery ? await createPublicationDerivative(image.bytes, { format, delivery }) : image;
    if (delivery) {
      res.setHeader('X-Visual-Source-Sha256', result.evidence.sourceSha256);
      res.setHeader('ETag', `"${result.evidence.sha256}"`);
    }
    res.setHeader('Content-Type', delivery ? result.contentType : 'image/png');
    res.setHeader('Content-Length', String(result.bytes.length));
    return res.status(200).send(result.bytes);
  } catch (error) {
    console.error('No se pudo entregar la infografia:', error);
    return sendJson(res, 503, { error: 'Infografia no disponible' });
  }
}
