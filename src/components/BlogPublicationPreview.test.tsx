// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ preview: vi.fn() }));
vi.mock('../lib/supabase', () => ({ previewAssociatedBlogInfographic: api.preview }));
import { BlogPublicationPreview } from './BlogPublicationPreview';

const loaded = (format: 'horizontal' | 'vertical', overrides = {}) => ({
  associated: true as const, id: 'infographic-demo', version: '1.1.0', name: 'Consejos para el trabajo', approval: 'approved', format,
  available: { horizontal: true, vertical: true }, image: `data:image/png;base64,${format}`,
  width: format === 'horizontal' ? 1800 : 1080, height: format === 'horizontal' ? 1200 : 1920, ...overrides,
});

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('vista previa de publicación', () => {
  it('espera a que la sección sea visible antes de descargar la imagen', async () => {
    let fire: () => void = () => {};
    class FakeObserver {
      private readonly callback: IntersectionObserverCallback;
      constructor(callback: IntersectionObserverCallback) { this.callback = callback; }
      observe(element: Element) { fire = () => this.callback([{ isIntersecting: true, target: element } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    api.preview.mockResolvedValue(loaded('horizontal'));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    expect(screen.getByText('La vista previa se carga al mostrar esta sección.')).toBeTruthy();
    expect(screen.getByText('Vista previa de publicación')).toBeTruthy();
    expect(api.preview).not.toHaveBeenCalled();
    fire();
    expect(await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo')).toBeTruthy();
    expect(api.preview).toHaveBeenCalledTimes(1);
  });

  it('muestra por defecto la variante horizontal con su nombre, versión y aprobación, sin acciones adicionales', async () => {
    api.preview.mockResolvedValue(loaded('horizontal'));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    const image = await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo');
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(api.preview).toHaveBeenCalledWith({ blogPostId: 'post', format: 'horizontal' });
    expect(image.getAttribute('width')).toBe('1800');
    expect(image.getAttribute('height')).toBe('1200');
    expect(image.className).toContain('object-contain');
    expect(screen.getByText('Consejos para el trabajo')).toBeTruthy();
    expect(screen.getByText(/versión 1\.1\.0/)).toBeTruthy();
    expect(screen.getByText('Aprobada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Blog: versión horizontal' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('alterna entre horizontal y vertical consultando cada variante por separado', async () => {
    api.preview.mockImplementation(async ({ format }: { format: 'horizontal' | 'vertical' }) => loaded(format));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo');
    fireEvent.click(screen.getByRole('button', { name: 'Redes: versión vertical' }));
    const vertical = await screen.findByAltText('Vista previa vertical (redes): Consejos para el trabajo');
    expect(vertical.getAttribute('src')).toBe('data:image/png;base64,vertical');
    expect(vertical.getAttribute('height')).toBe('1920');
    expect(api.preview).toHaveBeenLastCalledWith({ blogPostId: 'post', format: 'vertical' });
    fireEvent.click(screen.getByRole('button', { name: 'Blog: versión horizontal' }));
    expect((await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo')).getAttribute('src')).toBe('data:image/png;base64,horizontal');
    expect(api.preview).toHaveBeenCalledTimes(2);
  });

  it('avisa que falta una variante y no la reemplaza por otra', async () => {
    api.preview.mockImplementation(async ({ format }: { format: 'horizontal' | 'vertical' }) =>
      format === 'horizontal' ? loaded('horizontal', { available: { horizontal: true, vertical: false } })
        : loaded('vertical', { available: { horizontal: true, vertical: false }, image: null, width: null, height: null }));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo');
    fireEvent.click(screen.getByRole('button', { name: 'Redes: versión vertical' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Falta la variante vertical (redes) de esta composición. No se muestra otra imagen en su lugar.');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ampliar imagen' })).toBeNull();
  });

  it('indica cuando el borrador no tiene infografía asociada y no consulta nada', () => {
    render(<BlogPublicationPreview blogPostId="post" hasAssociation={false} />);
    expect(screen.getByText('Este artículo todavía no tiene una infografía asociada.')).toBeTruthy();
    expect(api.preview).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Redes: versión vertical' })).toBeNull();
  });

  it('muestra el error de la consulta sin inventar una imagen', async () => {
    api.preview.mockRejectedValue(new Error('La composicion asociada no corresponde a este articulo'));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    expect((await screen.findByRole('alert')).textContent).toContain('La composicion asociada no corresponde a este articulo');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('permite ampliar la imagen y cerrarla con Escape', async () => {
    api.preview.mockResolvedValue(loaded('horizontal'));
    render(<BlogPublicationPreview blogPostId="post" hasAssociation />);
    await screen.findByAltText('Vista previa horizontal (blog): Consejos para el trabajo');
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar imagen' }));
    expect(screen.getByRole('dialog', { name: 'Infografía ampliada' })).toBeTruthy();
    expect(screen.getByAltText('Vista previa horizontal (blog): Consejos para el trabajo (ampliada)')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
