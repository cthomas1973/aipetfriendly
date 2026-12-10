import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { renderVisualInfographic } from '../api/cron/_blog-infographic.js';

export const SPANISH_PROOF = {
  title: 'Cómo preparar a tu perro para ir al trabajo',
  content: [
    'Comunicación y convivencia',
    'Prepará un espacio cómodo y seguro.',
    'Respetá sus tiempos de descanso.',
    'Consultá con tus compañeros.',
    '¡Disfruten juntos la jornada!',
    'Caracteres españoles: á é í ó ú ü ñ ¿? ¡!',
  ].join('\n'),
  quality: { ready: true },
  sources: [{ id: 'fixture', title: 'Fuente de prueba interna', url: 'https://example.test/prueba', organization: 'Prueba interna' }],
  visual_plan: {
    kind: 'process',
    title: 'Cómo preparar a tu perro para ir al trabajo',
    closing: '¡Disfruten juntos la jornada!',
    sections: [
      { heading: 'Comunicación y convivencia', layout: 'comparison', items: [
        { icon: 'message', label: 'Comunicación', anchor: 'Comunicación y convivencia' },
        { icon: 'info', label: 'á é í ó ú ü ñ ¿? ¡!', anchor: 'Caracteres españoles: á é í ó ú ü ñ ¿? ¡!' },
      ] },
      { heading: 'Prepará un espacio cómodo y seguro.', layout: 'scene', items: [
        { icon: 'home', label: 'Espacio cómodo y seguro', anchor: 'Prepará un espacio cómodo y seguro.' },
      ] },
      { heading: 'Respetá sus tiempos de descanso.', layout: 'record', items: [
        { icon: 'rest', label: 'Tiempos de descanso', anchor: 'Respetá sus tiempos de descanso.' },
      ] },
      { heading: 'Consultá con tus compañeros.', layout: 'conversation', items: [
        { icon: 'caregiver', label: 'Tus compañeros', anchor: 'Consultá con tus compañeros.' },
      ] },
    ],
  },
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const output = process.argv[2];
  if (!output) throw new Error('Indica la ruta de salida PNG; esta prueba no publica ni consulta servicios externos.');
  const png = await renderVisualInfographic(SPANISH_PROOF);
  await writeFile(output, png);
  const mobile = output.replace(/\.png$/i, '') + '-movil.png';
  await writeFile(mobile, await sharp(png).resize({ width: 390 }).png().toBuffer());
  console.log(JSON.stringify({ output, mobile, width: 1080, height: 2280, bytes: png.length }));
}
