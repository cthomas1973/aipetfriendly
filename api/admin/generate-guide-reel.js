// api/admin/generate-guide-reel.js
//
// Genera "a demanda" (boton manual en el admin, no cron) el mismo tipo de
// reel que se genera automaticamente para los posts del blog (guion-gancho
// via IA + voz en off + subtitulos quemados + banner de titulo/logo fijos +
// zoom Ken Burns), para una guia de src/data/petGuides.ts o, con
// { type: 'blog', postId, image: 'cover' | 'infographic' }, para un articulo
// publicado del blog usando su portada o su infografia a eleccion.
//
// Las guias son contenido estatico en codigo (no hay tabla ni "evento de
// publicacion" en la base), asi que no hay forma de detectar automaticamente
// "una guia nueva" sin agregar un cron + tabla de tracking. Se opto por un
// endpoint que el admin dispara a mano desde el panel de Publicaciones,
// eligiendo la guia de una lista (ver public/guides-feed.json).
//
// Requiere sesion de admin (Authorization: Bearer <access_token del usuario>,
// verificado contra la tabla admin_users, igual que las RPCs de Postgres).
// Si el pipeline de audio+subtitulos falla, cae al video Ken Burns mudo (como
// el cron de blog) para no dejar al admin sin nada tras la espera.

import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import {
  getSupabaseAdminClient,
  sendJson,
  uploadSocialDraftMedia,
  buildBrandingLayers,
  getEnvOrThrow,
  SITE_URL,
} from '../cron/generate-blog-post.js';
import { generateKenBurnsVideoWithBranding } from '../cron/generate-blog-social-video.js';
import {
  generateReelHookScript,
  generateVoiceOverAudio,
  transcribeAudioWithWordTimestamps,
  generateReelVideoWithAudioAndCaptions,
} from '../cron/_social-video-audio-captions.js';
import { blogReelCaption, blogReelImageUrl, blogReelScriptContent, buildReelBaseImage, parseReelImageChoice } from '../cron/_reel-source.js';

export const config = { maxDuration: 60 };

async function requireAdminUser(req, admin) {
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  const token = String(authHeader).replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    throw new Error('Falta el token de autenticacion.');
  }

  const supabaseUrl = getEnvOrThrow('SUPABASE_URL');
  const anonKey = getEnvOrThrow('VITE_SUPABASE_ANON_KEY');
  const authClient = createClient(supabaseUrl, anonKey);

  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) {
    throw new Error('Token invalido o expirado.');
  }

  const { data: adminRow, error: adminError } = await admin
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminError || !adminRow) {
    throw new Error('No autorizado (se requiere rol admin).');
  }

  return user;
}

async function findGuideBySlug(slug) {
  const response = await fetch(`${SITE_URL}/guides-feed.json`);
  if (!response.ok) {
    throw new Error(`No se pudo traer guides-feed.json (status ${response.status}).`);
  }
  const guides = await response.json();
  const guide = Array.isArray(guides) ? guides.find((g) => g.slug === slug) : null;
  if (!guide) {
    throw new Error(`No se encontro la guia "${slug}" en guides-feed.json (¿esta publicada?).`);
  }
  return guide;
}

async function renderReelVideo(rawImageBuffer, { title, scriptContent, seed, bannerLayer, logoLayer }) {
  try {
    const script = await generateReelHookScript({ title, content: scriptContent });
    const audioBuffer = await generateVoiceOverAudio(script);
    const words = await transcribeAudioWithWordTimestamps(audioBuffer);
    const result = await generateReelVideoWithAudioAndCaptions(rawImageBuffer, { bannerLayer, logoLayer, audioBuffer, words, seed });
    return { videoBuffer: result.buffer, effectName: result.effectName, hasAudio: true };
  } catch (audioError) {
    console.warn('Fallo el pipeline de audio+subtitulos del reel, se usa el fallback mudo:', audioError);
    const result = await generateKenBurnsVideoWithBranding(rawImageBuffer, { bannerLayer, logoLayer, seed });
    return { videoBuffer: result.buffer, effectName: result.effectName, hasAudio: false };
  }
}

async function downloadImage(url, what) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`No se pudo descargar ${what} (status ${response.status}).`);
  }
  return Buffer.from(await response.arrayBuffer());
}

// Reel de un articulo publicado del blog, con la portada o con su infografia a eleccion.
async function generateBlogReel(admin, body) {
  const postId = String(body?.postId || '').trim();
  if (!postId) {
    return { status: 400, body: { error: 'Falta el id del artículo.' } };
  }
  const choice = (() => { try { return parseReelImageChoice(body?.image); } catch { return null; } })();
  if (!choice) {
    return { status: 400, body: { error: 'Elegí portada o infografía como imagen del reel.' } };
  }
  const { data: post, error } = await admin
    .from('blog_posts')
    .select('id, title, slug, content, meta_description, image_url, status, editorial_metadata')
    .eq('id', postId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo buscar el artículo: ${error.message}`);
  }
  if (!post || post.status !== 'published') {
    return { status: 404, body: { error: 'El artículo no existe o todavía no está publicado.' } };
  }

  let imageUrl;
  try {
    imageUrl = blogReelImageUrl(post, choice);
  } catch (imageError) {
    return { status: 400, body: { error: imageError.message } };
  }
  const rawOriginal = await downloadImage(imageUrl, choice === 'infographic' ? 'la infografía del artículo' : 'la portada del artículo');
  const rawImageBuffer = await buildReelBaseImage(choice, rawOriginal);
  const { bannerLayer, logoLayer } = await buildBrandingLayers(rawImageBuffer, post.title);
  const { videoBuffer, effectName, hasAudio } = await renderReelVideo(rawImageBuffer, {
    title: post.title, scriptContent: blogReelScriptContent(post), seed: post.slug, bannerLayer, logoLayer,
  });

  const videoUrl = await uploadSocialDraftMedia(admin, post.slug, videoBuffer, { extension: 'mp4', contentType: 'video/mp4', prefix: 'blog-reel' });
  if (!videoUrl) {
    throw new Error('La subida del video no devolvio una URL publica.');
  }
  const { data: inserted, error: insertError } = await admin
    .from('social_posts')
    .insert({ media_url: videoUrl, media_type: 'video', caption: blogReelCaption(post, SITE_URL), status: 'draft', source: 'blog_manual', source_ref_id: post.id })
    .select('id')
    .single();
  if (insertError) {
    throw new Error(`No se pudo crear el borrador de publicacion: ${insertError.message}`);
  }
  return { status: 200, body: { success: true, socialPostId: inserted.id, effect: effectName, hasAudio, image: choice } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const admin = getSupabaseAdminClient();
    await requireAdminUser(req, admin);

    if (req.body?.type === 'blog') {
      const result = await generateBlogReel(admin, req.body);
      return sendJson(res, result.status, result.body);
    }

    const slug = String(req.body?.slug || '').trim();
    if (!slug) {
      return sendJson(res, 400, { error: 'Falta el slug de la guia.' });
    }

    const guide = await findGuideBySlug(slug);
    if (!guide.coverImageSrc) {
      return sendJson(res, 400, { error: 'La guia no tiene coverImage, no se puede generar el reel.' });
    }

    const rawOriginal = await downloadImage(`${SITE_URL}${guide.coverImageSrc}`, 'la imagen de portada de la guia');
    const size = 1080;
    const rawImageBuffer = await sharp(rawOriginal).resize(size, size, { fit: 'cover' }).png().toBuffer();
    const { bannerLayer, logoLayer } = await buildBrandingLayers(rawImageBuffer, guide.title);

    const { videoBuffer, effectName, hasAudio } = await renderReelVideo(rawImageBuffer, {
      title: guide.title, scriptContent: guide.summary, seed: slug, bannerLayer, logoLayer,
    });

    const videoUrl = await uploadSocialDraftMedia(admin, slug, videoBuffer, {
      extension: 'mp4',
      contentType: 'video/mp4',
      prefix: 'guide',
    });
    if (!videoUrl) {
      throw new Error('La subida del video no devolvio una URL publica.');
    }

    const caption = `📰 ${guide.title}\n\n${guide.summary}\n\nLeé la guía completa 👉 ${SITE_URL}/guias/${slug}\n\n🐾 AiPetFriendly`;

    const { data: inserted, error: insertError } = await admin
      .from('social_posts')
      .insert({
        media_url: videoUrl,
        media_type: 'video',
        caption,
        status: 'draft',
        source: 'guide_manual',
      })
      .select('id')
      .single();

    if (insertError) {
      throw new Error(`No se pudo crear el borrador de publicacion: ${insertError.message}`);
    }

    return sendJson(res, 200, { success: true, socialPostId: inserted.id, effect: effectName, hasAudio });
  } catch (error) {
    console.error('Error generando el reel de una guia:', error);
    return sendJson(res, 500, { error: error instanceof Error ? error.message : 'Unknown error' });
  }
}
