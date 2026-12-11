import { useEffect, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { previewAssociatedBlogInfographic } from '../lib/supabase';
import type { AssociatedInfographicPreview, InfographicPreviewFormat } from '../types';

const FORMATS: { id: InfographicPreviewFormat; label: string; short: string }[] = [
  { id: 'horizontal', label: 'Blog: versión horizontal', short: 'horizontal (blog)' },
  { id: 'vertical', label: 'Redes: versión vertical', short: 'vertical (redes)' },
];
const APPROVAL_LABELS: Record<string, string> = { approved: 'Aprobada', pending: 'Pendiente', rejected: 'Rechazada' };

type Loaded = Extract<AssociatedInfographicPreview, { associated: true }>;

// Vista previa de solo lectura: solo consulta; nunca asocia, aprueba ni cambia el estado del artículo.
export function BlogPublicationPreview({ blogPostId, hasAssociation }: { blogPostId: string; hasAssociation: boolean }) {
  const [format, setFormat] = useState<InfographicPreviewFormat>('horizontal');
  const [previews, setPreviews] = useState<Partial<Record<InfographicPreviewFormat, Loaded>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  // La imagen privada solo se descarga cuando la sección entra en pantalla (o está por hacerlo).
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const current = previews[format];

  useEffect(() => {
    if (visible || !hasAssociation) return undefined;
    const node = rootRef.current;
    if (!node) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible, hasAssociation]);

  useEffect(() => {
    if (!hasAssociation || !visible) return undefined;
    if (previews[format]) { setError(null); return undefined; }
    let active = true;
    setLoading(true);
    setError(null);
    previewAssociatedBlogInfographic({ blogPostId, format })
      .then((result) => {
        if (!active) return;
        if (!result.associated) {
          setError('Este artículo todavía no tiene una infografía asociada.');
          return;
        }
        setPreviews((existing) => ({ ...existing, [format]: result }));
      })
      .catch((ex: unknown) => {
        if (active) setError(ex instanceof Error ? ex.message : 'No se pudo cargar la vista previa.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [blogPostId, format, hasAssociation, visible, previews]);

  useEffect(() => {
    if (!zoomed) return undefined;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoomed(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [zoomed]);

  const selected = FORMATS.find((item) => item.id === format) ?? FORMATS[0];
  const alt = current ? `Vista previa ${selected.short}: ${current.name}` : '';

  return (
    <section ref={rootRef} aria-label="Vista previa de publicación" className="rounded-xl border border-emerald-200 p-3">
      <h3 className="text-sm font-bold text-slate-900">Vista previa de publicación</h3>
      {!hasAssociation ? (
        <p className="mt-2 text-sm text-slate-600">Este artículo todavía no tiene una infografía asociada.</p>
      ) : (
        <>
          <div role="group" aria-label="Variante de la vista previa" className="mt-2 flex flex-wrap gap-2">
            {FORMATS.map((item) => (
              <button key={item.id} type="button" aria-pressed={format === item.id} onClick={() => setFormat(item.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${format === item.id
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600'}`}>
                {item.label}
              </button>
            ))}
          </div>
          {!visible && <p className="mt-3 text-sm text-slate-500" role="status">La vista previa se carga al mostrar esta sección.</p>}
          {visible && loading && !current && <p className="mt-3 text-sm text-slate-500" role="status">Cargando vista previa…</p>}
          {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
          {current && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-700">
                <span className="font-semibold">{current.name}</span> · versión {current.version} ·{' '}
                Aprobación visual: <span className="font-semibold">{APPROVAL_LABELS[current.approval] ?? current.approval}</span>
              </p>
              {!current.available[format] || !current.image ? (
                <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  Falta la variante {selected.short} de esta composición. No se muestra otra imagen en su lugar.
                </p>
              ) : (
                <>
                  <img src={current.image} alt={alt} width={current.width ?? undefined} height={current.height ?? undefined}
                    className="mx-auto h-auto max-h-[70vh] w-auto max-w-full rounded-lg object-contain" />
                  <button type="button" onClick={() => setZoomed(true)}
                    className="flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    <Maximize2 size={14} /> Ampliar imagen
                  </button>
                </>
              )}
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Solo lectura: consultar la vista previa no modifica la asociación ni el estado del artículo.</p>
          {zoomed && current?.image && (
            <div role="dialog" aria-modal="true" aria-label="Infografía ampliada"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoomed(false)}>
              <button type="button" aria-label="Cerrar vista ampliada" onClick={() => setZoomed(false)}
                className="absolute right-4 top-4 rounded-full bg-white p-2 text-slate-800"><X size={18} /></button>
              <img src={current.image} alt={`${alt} (ampliada)`} onClick={(event) => event.stopPropagation()}
                className="max-h-[92vh] max-w-full object-contain" />
            </div>
          )}
        </>
      )}
    </section>
  );
}
