export async function verifyScheduledInfographic(client, post) {
  if (post.source !== 'visual_infographic') return null;
  const { data: file, error: lookupError } = await client.rpc('service_get_visual_social_file', { p_post_id: post.id });
  if (lookupError) throw new Error(`No se pudo verificar la publicacion: ${lookupError.message}`);
  if (!file || !/^[a-f0-9]{64}$/.test(file.sha256) || typeof file.path !== 'string' || !file.path) {
    throw new Error('La infografia no esta disponible para esta publicacion');
  }
  const { data, error } = await client.rpc('service_read_visual_object', { p_path: file.path });
  if (error || typeof data !== 'string' || !data) throw new Error(`No se pudo leer la infografia: ${error?.message || 'archivo no disponible'}`);
  const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== file.sha256) throw new Error('El SHA-256 de la infografia no coincide');
  return file;
}

export function infographicInstagramDelivery(post, file) {
  if (post.source !== 'visual_infographic') return null;
  if (!file || !Number.isInteger(file.width) || !Number.isInteger(file.height)
    || file.width <= 0 || file.height <= 0 || file.width === file.height) {
    throw new Error('Faltan dimensiones verificadas para publicar la infografia en Instagram');
  }
  const url = new URL(post.media_url);
  const format = file.width > file.height ? 'horizontal' : 'vertical';
  if (url.origin !== 'https://www.aipetfriendly.ar' || url.pathname !== '/api/infographic'
    || url.searchParams.get('format') !== format) {
    throw new Error('La URL de la infografia no corresponde al formato verificado');
  }
  const ratio = file.width / file.height;
  if (format === 'vertical' ? Math.abs(ratio - 9 / 16) > 0.001 : ratio < 0.8 || ratio > 1.91) {
    throw new Error('Relacion de aspecto incompatible con Instagram');
  }
  url.searchParams.set('delivery', 'instagram');
  return { mediaUrl: url.href, story: format === 'vertical' };
}

export function infographicInstagramBody({ mediaUrl, story, caption, accessToken }) {
  const body = new URLSearchParams({ image_url: mediaUrl, access_token: accessToken });
  if (story) body.set('media_type', 'STORIES');
  else body.set('caption', caption);
  return body;
}
