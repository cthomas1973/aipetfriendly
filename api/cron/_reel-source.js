import sharp from 'sharp';
import { EDITORIAL_PALETTE } from '../../visual-engine/brand.mjs';

export const REEL_SIZE = 1080;
export const REEL_IMAGE_CHOICES = ['cover', 'infographic'];

export function parseReelImageChoice(value) {
  const choice = String(value ?? 'cover');
  if (!REEL_IMAGE_CHOICES.includes(choice)) throw new Error('Elegí portada o infografía como imagen del reel.');
  return choice;
}

const httpsUrl = (value) => (typeof value === 'string' && /^https:\/\//.test(value) ? value : null);

// Portada del articulo o su infografia: nunca se reemplaza una por la otra.
export function blogReelImageUrl(post, choice) {
  if (choice === 'infographic') {
    const url = httpsUrl(post.editorial_metadata?.infographic_url);
    if (!url) throw new Error('Este artículo no tiene infografía: elegí la portada.');
    return url;
  }
  const url = httpsUrl(post.image_url);
  if (!url) throw new Error('Este artículo no tiene imagen de portada.');
  return url;
}

// Texto base para el guion del reel: la meta descripcion y el comienzo del articulo, sin marcas de formato.
export function blogReelScriptContent(post) {
  const plain = String(post.content ?? '').replace(/^#+\s.*$/gm, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim();
  return [post.meta_description, plain].filter(Boolean).join(' ').slice(0, 1500);
}

export function blogReelCaption(post, siteUrl) {
  const summary = String(post.meta_description || blogReelScriptContent(post)).replace(/\s+/g, ' ').trim().slice(0, 280);
  return `📰 ${post.title}\n\n${summary}\n\nLeé la nota completa 👉 ${siteUrl}/blog/${post.slug}\n\n🐾 AiPetFriendly`;
}

// Imagen base cuadrada del reel. La portada se recorta a cuadrado; la infografia se muestra COMPLETA (sin recortes)
// sobre el verde de marca, con margen suficiente para el zoom del video y espacio para el titulo (arriba) y los subtitulos (abajo).
export async function buildReelBaseImage(choice, bytes) {
  if (choice !== 'infographic') return sharp(bytes).resize(REEL_SIZE, REEL_SIZE, { fit: 'cover' }).png().toBuffer();
  const box = { width: 855, height: 570 };
  const fitted = await sharp(bytes).resize({ width: box.width, height: box.height, fit: 'inside' }).png().toBuffer();
  const meta = await sharp(fitted).metadata();
  const left = Math.round((REEL_SIZE - meta.width) / 2);
  const top = 240 + Math.round((box.height - meta.height) / 2);
  return sharp({ create: { width: REEL_SIZE, height: REEL_SIZE, channels: 3, background: EDITORIAL_PALETTE.ink } })
    .composite([{ input: fitted, left, top }]).png().toBuffer();
}
