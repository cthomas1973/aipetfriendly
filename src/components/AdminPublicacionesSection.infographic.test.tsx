// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  posts: vi.fn(), list: vi.fn(), schedule: vi.fn(), upload: vi.fn(), create: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({
  fetchAdminSocialPosts: api.posts, fetchPublishedInfographics: api.list, scheduleInfographicSocial: api.schedule,
  uploadAdminSocialMedia: api.upload, createAdminSocialPost: api.create,
  cancelAdminSocialPost: vi.fn(), deleteAdminSocialPost: vi.fn(), generateGuideSocialReel: vi.fn(),
  generateSocialPostVideo: vi.fn(), regenerateBlogPostImage: vi.fn(), updateAdminSocialPost: vi.fn(),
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
