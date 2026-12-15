// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  posts: vi.fn(), list: vi.fn(), schedule: vi.fn(), upload: vi.fn(), create: vi.fn(), blogPosts: vi.fn(), blogReel: vi.fn(), guideReel: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  fetchAdminSocialPosts: api.posts, fetchPublishedInfographics: api.list, scheduleInfographicSocial: api.schedule,
  uploadAdminSocialMedia: api.upload, createAdminSocialPost: api.create,
  cancelAdminSocialPost: vi.fn(), deleteAdminSocialPost: vi.fn(), generateGuideSocialReel: api.guideReel,
  generateSocialPostVideo: vi.fn(), regenerateBlogPostImage: vi.fn(), updateAdminSocialPost: vi.fn(),
  fetchAdminBlogPosts: api.blogPosts, generateBlogSocialReel: api.blogReel,
}));
import { AdminPublicacionesSection } from './AdminPublicacionesSection';

beforeEach(() => {
  api.posts.mockResolvedValue([]);
  api.list.mockResolvedValue([{ id: 'infographic-fixture', version: '1.0.0', name: 'Consejos', blogPostId: 'post', blogTitle: 'Artículo' }]);
  api.schedule.mockResolvedValue('social-id');
  api.upload.mockResolvedValue({ mediaUrl: 'https://example.test/imagen.png', mediaType: 'image' });
  api.create.mockResolvedValue('social-id');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('seleccion social de infografias', () => {
  it.each(['horizontal', 'vertical'] as const)('programa el formato %s sin usar la subida habitual', async (format) => {
    render(<AdminPublicacionesSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Nueva publicacion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usar infografia publicada' }));
    fireEvent.change(await screen.findByLabelText('Infografia publicada'), { target: { value: 'infographic-fixture@1.0.0' } });
    fireEvent.change(screen.getByLabelText('Formato'), { target: { value: format } });
    fireEvent.change(screen.getByLabelText('Fecha y hora de publicacion'), { target: { value: '2099-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Instagram' }));
    fireEvent.click(screen.getByRole('button', { name: 'Programar publicacion' }));
    await waitFor(() => expect(api.schedule).toHaveBeenCalledWith(expect.objectContaining({
      id: 'infographic-fixture', version: '1.0.0', format, platforms: ['instagram'],
    })));
    expect(api.upload).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('conserva la carga habitual cuando no se elige una infografia', async () => {
    vi.stubGlobal('URL', class extends URL { static createObjectURL() { return 'blob:fixture'; } });
    render(<AdminPublicacionesSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Nueva publicacion' }));
    const file = new File(['prueba'], 'imagen.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Imagen o video'), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText('Fecha y hora de publicacion'), { target: { value: '2099-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Instagram' }));
    fireEvent.click(screen.getByRole('button', { name: 'Programar publicacion' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ mediaUrl: 'https://example.test/imagen.png' })));
    expect(api.list).not.toHaveBeenCalled();
    expect(api.schedule).not.toHaveBeenCalled();
  });

  it('guarda una infografia como borrador inactivo sin usar la carga habitual', async () => {
    render(<AdminPublicacionesSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Nueva publicacion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usar infografia publicada' }));
    fireEvent.change(await screen.findByLabelText('Infografia publicada'), { target: { value: 'infographic-fixture@1.0.0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Instagram' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador inactivo' }));
    await waitFor(() => expect(api.schedule).toHaveBeenCalledWith(expect.objectContaining({ saveAsDraft: true, platforms: ['instagram'] })));
    expect(api.schedule.mock.calls[0][0]).not.toHaveProperty('scheduledAt');
    expect(api.upload).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('reel de un articulo del blog', () => {
  const post = (id: string, title: string, infographic: string | undefined) => ({ id, title, slug: id, content: 'x', status: 'published', createdAt: '2026-10-27T18:00:00Z', estimatedReadingTime: 3,
    editorialMetadata: infographic ? { infographic_url: infographic } : {} });

  it('no trae los artículos hasta elegir esa opción y permite elegir portada o infografía', async () => {
    api.blogPosts.mockResolvedValue([post('a', 'Con infografía', 'https://www.aipetfriendly.ar/api/infographic?id=x'), post('b', 'Solo portada', undefined),
      { ...post('c', 'Borrador', undefined), status: 'draft' }]);
    api.blogReel.mockResolvedValue({ socialPostId: 'social', hasAudio: true });
    render(<AdminPublicacionesSection />);
    await waitFor(() => expect(api.posts).toHaveBeenCalled());
    expect(api.blogPosts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Un artículo del blog' }));
    await screen.findByRole('option', { name: 'Con infografía' });
    expect(screen.queryByRole('option', { name: 'Borrador' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Artículo para el reel'), { target: { value: 'a' } });
    expect((screen.getByLabelText('Portada') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Infografía'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Generar reel' })[0]);
    await waitFor(() => expect(api.blogReel).toHaveBeenCalledWith({ postId: 'a', image: 'infographic' }));
    expect(await screen.findByText(/Reel del artículo generado con su infografía, voz en off y subtítulos/)).toBeTruthy();
    expect(api.guideReel).not.toHaveBeenCalled();
  });

  it('deshabilita la infografía en un artículo que no la tiene y usa la portada, sin reemplazarla en silencio', async () => {
    api.blogPosts.mockResolvedValue([post('b', 'Solo portada', undefined)]);
    api.blogReel.mockResolvedValue({ socialPostId: 'social', hasAudio: false });
    render(<AdminPublicacionesSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Un artículo del blog' }));
    await screen.findByRole('option', { name: 'Solo portada' });
    fireEvent.change(screen.getByLabelText('Artículo para el reel'), { target: { value: 'b' } });
    expect((screen.getByLabelText('Infografía') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Este artículo no tiene infografía.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Generar reel' })[0]);
    await waitFor(() => expect(api.blogReel).toHaveBeenCalledWith({ postId: 'b', image: 'cover' }));
    expect(await screen.findByText(/su portada \(video mudo/)).toBeTruthy();
  });
});
