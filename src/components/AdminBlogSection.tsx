import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Pencil, RefreshCw, Trash2, Undo2, X } from 'lucide-react';
import { attachBlogInfographic, deleteAdminBlogPost, fetchAdminBlogCandidatePool, fetchAdminBlogGenerationRuns, fetchAdminBlogPosts, fetchAllBeneficiosProductos, fetchBlogInfographics, previewBlogInfographic, publishBlogInfographic, updateAdminBlogPost } from '../lib/supabase';
import { BlogEditorialAssets } from './BlogEditorialAssets';
import { BlogPublicationPreview } from './BlogPublicationPreview';
import { InfographicPlanPanel } from './InfographicPlanPanel';
import { InfographicProductionPanel } from './InfographicProductionPanel';
import { BlogCandidatePoolSummary, BlogRunTrace } from './BlogGenerationTrace';
import { getGuidesSortedByDate } from '../data/petGuides';
import type { BeneficioProducto, BlogCandidatePoolRow, BlogGenerationRun, BlogInfographicCandidate, BlogPost } from '../types';
import { META_DESCRIPTION_MAX_LENGTH, META_DESCRIPTION_MIN_LENGTH } from '../../shared/seoMeta.mjs';

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function AdminBlogSection() {
  const [rows, setRows] = useState<BlogPost[]>([]);
  const [runs, setRuns] = useState<BlogGenerationRun[]>([]);
  const [pool, setPool] = useState<BlogCandidatePoolRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editRelatedGuideSlug, setEditRelatedGuideSlug] = useState('');
  const [editRelatedBlogSlug, setEditRelatedBlogSlug] = useState('');
  const [editRelatedProductId, setEditRelatedProductId] = useState('');
  const [editMetaDescription, setEditMetaDescription] = useState('');
  const [products, setProducts] = useState<BeneficioProducto[]>([]);
  const [infographicPostId, setInfographicPostId] = useState<string | null>(null);
  const [infographicCandidates, setInfographicCandidates] = useState<BlogInfographicCandidate[]>([]);
  const [infographicKey, setInfographicKey] = useState('');
  const [infographicPreview, setInfographicPreview] = useState<string | null>(null);
  const [infographicReviewed, setInfographicReviewed] = useState(false);
  const guides = getGuidesSortedByDate(true);

  useEffect(() => {
    fetchAllBeneficiosProductos()
      .then((data) => setProducts(data.filter((p) => p.active)))
      .catch(() => setProducts([]));
  }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchAdminBlogPosts();
      setRows(data);
      setRuns(await fetchAdminBlogGenerationRuns());
      // El resumen del pool requiere la migracion 076: antes de aplicarla el panel sigue funcionando sin el.
      setPool(await fetchAdminBlogCandidatePool().catch(() => []));
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudo cargar el listado de posts del blog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = (row: BlogPost) => {
    setEditingId(row.id);
    setEditTitle(row.title);
    setEditContent(row.content);
    setEditRelatedGuideSlug(row.relatedGuideSlug || '');
    setEditRelatedBlogSlug(row.relatedBlogSlug || '');
    setEditRelatedProductId(row.relatedProductId || '');
    setEditMetaDescription(row.metaDescription || '');
    setError(null);
    setMsg(null);
  };

  const closeEdit = () => {
    setEditingId(null);
    setEditTitle('');
    setEditContent('');
    setEditRelatedGuideSlug('');
    setEditRelatedBlogSlug('');
    setEditRelatedProductId('');
    setEditMetaDescription('');
  };

  const persistChange = async (row: BlogPost, status: 'draft' | 'published', useEditedText: boolean) => {
    const invalidatedGeneratedPost = useEditedText && status === 'published' && row.editorialMetadata?.editorial_version === 'editorial-v2';
    const nextStatus = invalidatedGeneratedPost ? 'draft' : status;
    try {
      setSaving(true);
      setError(null);
      setMsg(null);
      if (nextStatus === 'published' && !useEditedText && row.editorialMetadata?.visual_infographic) {
        await publishBlogInfographic({ blogPostId: row.id, ...row.editorialMetadata.visual_infographic });
        await load();
        setMsg('Post publicado correctamente.');
        closeEdit();
        return;
      }
      const updated = await updateAdminBlogPost({
        id: row.id,
        title: useEditedText ? editTitle : row.title,
        content: useEditedText ? editContent : row.content,
        status: nextStatus,
        relatedGuideSlug: useEditedText ? editRelatedGuideSlug : row.relatedGuideSlug,
        relatedBlogSlug: useEditedText ? editRelatedBlogSlug : row.relatedBlogSlug,
        relatedProductId: useEditedText ? editRelatedProductId : row.relatedProductId,
        metaDescription: useEditedText ? editMetaDescription : row.metaDescription,
      });
      setRows((current) => current.map((r) => (r.id === row.id ? updated : r)));
      setMsg(invalidatedGeneratedPost ? 'Los cambios requieren nueva revisión. El artículo volvió a borrador.'
        : nextStatus === 'published' ? 'Post publicado correctamente.' : 'Post pasado a borrador.');
      closeEdit();
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudo guardar el post.');
    } finally {
      setSaving(false);
    }
  };

  const openInfographics = async (row: BlogPost) => {
    try {
      setSaving(true); setError(null); setMsg(null);
      const candidates = await fetchBlogInfographics(row.id);
      setInfographicCandidates(candidates);
      setInfographicPostId(row.id);
      setInfographicKey('');
      setInfographicPreview(null);
      setInfographicReviewed(false);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudieron cargar las infografías.');
    } finally { setSaving(false); }
  };

  const selectInfographic = async (row: BlogPost, key: string) => {
    setInfographicKey(key); setInfographicPreview(null); setInfographicReviewed(false);
    const selected = infographicCandidates.find((item) => `${item.id}@${item.version}` === key);
    if (!selected) return;
    try {
      setSaving(true); setError(null);
      setInfographicPreview(await previewBlogInfographic({ blogPostId: row.id, id: selected.id, version: selected.version }));
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudo verificar la vista previa.');
    } finally { setSaving(false); }
  };

  const attachInfographic = async (row: BlogPost) => {
    const selected = infographicCandidates.find((item) => `${item.id}@${item.version}` === infographicKey);
    if (!selected || !infographicPreview || !infographicReviewed) return;
    try {
      setSaving(true); setError(null);
      await attachBlogInfographic({ blogPostId: row.id, id: selected.id, version: selected.version });
      setInfographicPostId(null);
      await load();
      setMsg('Infografía asociada al borrador. Revisá el artículo antes de publicarlo.');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudo asociar la infografía.');
    } finally { setSaving(false); }
  };

  const handleDelete = async (row: BlogPost) => {
    if (!window.confirm(`¿Descartar el borrador "${row.title}"? Esta accion no se puede deshacer.`)) {
      return;
    }
    try {
      setError(null);
      setMsg(null);
      await deleteAdminBlogPost(row.id);
      setRows((current) => current.filter((r) => r.id !== row.id));
      setMsg('Post descartado correctamente.');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'No se pudo descartar el post.');
    }
  };

  const drafts = rows.filter((row) => row.status === 'draft');
  const published = rows.filter((row) => row.status === 'published');

  const WARNING_LABELS: Record<string, string> = {
    editorial: 'estructura o extensión editorial',
    sources: 'respaldo de las afirmaciones en la fuente',
    seo: 'metadatos SEO',
    links: 'enlaces internos',
    semantic_review: 'revisión factual automática',
  };

  const reviewWarningsOf = (row: BlogPost) => {
    const quality = row.editorialMetadata?.quality;
    if (!quality?.humanDecisionRequired && !quality?.review_warnings?.length) return null;
    const names = quality.review_warnings?.length ? quality.review_warnings : (quality.failed || []);
    return {
      labels: names.map((name) => WARNING_LABELS[name] || name),
      issues: quality.semanticReview?.issues || [],
    };
  };

  const handlePublish = (row: BlogPost) => {
    const warnings = reviewWarningsOf(row);
    if (warnings && !window.confirm(`Este borrador no superó los controles automáticos de: ${warnings.labels.join(', ')}. ¿Confirmás que lo revisaste y querés publicarlo igual?`)) return;
    void persistChange(row, 'published', false);
  };

  const renderRow = (row: BlogPost) => {
    const isEditing = editingId === row.id;
    const reviewWarnings = reviewWarningsOf(row);
    const vetReviewInvalidated = row.editorialMetadata?.vet_review?.approved === false;
    const pendingValidation = row.editorialMetadata?.quality?.ready === false
      || row.editorialMetadata?.quality?.veterinaryReviewRequired === true
      || vetReviewInvalidated
      || (row.editorialMetadata?.editorial_version === 'editorial-v2' && row.editorialMetadata.infographic_validation?.valid !== true);

    return (
      <div key={row.id} className="rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-bold text-slate-900">{row.title}</p>
            <p className="text-xs text-slate-400">{formatDate(row.createdAt)} · {row.sourceName || 'Sin fuente'} · {row.estimatedReadingTime} min de lectura</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${
            row.status === 'published' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
          }`}>
            {row.status === 'published' ? 'Publicado' : 'Borrador'}
          </span>
        </div>

        {isEditing ? (
          <div className="mt-3 space-y-2">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800"
            />
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={8}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
            />
            <div className="grid gap-2 md:grid-cols-3">
              <label className="text-xs font-semibold text-slate-500">
                Guía relacionada
                <select
                  value={editRelatedGuideSlug}
                  onChange={(e) => setEditRelatedGuideSlug(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs text-slate-700"
                >
                  <option value="">— Sin guía —</option>
                  {guides.map((g) => (
                    <option key={g.slug} value={g.slug}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Post relacionado
                <select
                  value={editRelatedBlogSlug}
                  onChange={(e) => setEditRelatedBlogSlug(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs text-slate-700"
                >
                  <option value="">— Sin post —</option>
                  {rows
                    .filter((p) => p.status === 'published' && p.id !== row.id)
                    .map((p) => (
                      <option key={p.id} value={p.slug}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Producto sugerido (tienda)
                <select
                  value={editRelatedProductId}
                  onChange={(e) => setEditRelatedProductId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs text-slate-700"
                >
                  <option value="">— Sin producto —</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-500">
              Meta description (SEO)
              <textarea
                value={editMetaDescription}
                onChange={(e) => setEditMetaDescription(e.target.value)}
                rows={2}
                placeholder="Vacío = se usa la descripción automática generada desde el contenido."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal text-slate-700"
              />
              <span
                className={
                  editMetaDescription.trim().length > 0 &&
                  (editMetaDescription.trim().length < META_DESCRIPTION_MIN_LENGTH ||
                    editMetaDescription.trim().length > META_DESCRIPTION_MAX_LENGTH)
                    ? 'mt-1 block text-[11px] font-normal text-amber-600'
                    : 'mt-1 block text-[11px] font-normal text-slate-400'
                }
              >
                {editMetaDescription.trim().length} caracteres (recomendado {META_DESCRIPTION_MIN_LENGTH}–
                {META_DESCRIPTION_MAX_LENGTH}; se guarda igual aunque esté fuera de rango)
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => persistChange(row, row.status, true)}
                className="flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-70"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                Guardar cambios
              </button>
              <button
                type="button"
                onClick={closeEdit}
                className="flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500"
              >
                <X size={14} /> Cancelar
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-2 whitespace-pre-line text-sm text-slate-600 line-clamp-4">{row.content}</p>
        )}

        {!isEditing && row.status === 'draft' && row.editorialMetadata && (
          <div className="mt-3 space-y-3">
            <BlogPublicationPreview key={`${row.id}:${row.editorialMetadata.visual_infographic?.id ?? ''}@${row.editorialMetadata.visual_infographic?.version ?? ''}`}
              blogPostId={row.id} hasAssociation={Boolean(row.editorialMetadata.visual_infographic)} />
            {!row.editorialMetadata.visual_infographic && (
              <InfographicPlanPanel plan={row.editorialMetadata.infographic_plan} pending={row.editorialMetadata.infographic_validation?.pending === true} />
            )}
            {!row.editorialMetadata.visual_infographic && row.editorialMetadata.infographic_plan?.status === 'proposed' && (
              <InfographicProductionPanel key={row.id} blogPostId={row.id} />
            )}
          </div>
        )}

        {!isEditing && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              <Pencil size={14} /> Editar
            </button>
            {row.status === 'draft' ? (
              <button
                type="button"
                disabled={saving || pendingValidation}
                onClick={() => handlePublish(row)}
                className="flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-70"
              >
                <CheckCircle2 size={14} /> Publicar
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => persistChange(row, 'draft', false)}
                className="flex items-center gap-1.5 rounded-full border border-amber-200 px-4 py-2 text-xs font-bold text-amber-600 disabled:opacity-70"
              >
                <Undo2 size={14} /> Volver a borrador
              </button>
            )}
            {row.status === 'draft' && row.editorialMetadata?.editorial_version === 'editorial-v2' && (
              <button type="button" disabled={saving} onClick={() => void openInfographics(row)}
                className="rounded-full border border-emerald-200 px-4 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-70">
                Elegir infografía aprobada
              </button>
            )}
            {row.status === 'draft' && (
              <button
                type="button"
                onClick={() => handleDelete(row)}
                className="flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-500"
              >
                <Trash2 size={14} /> Descartar
              </button>
            )}
          </div>
        )}
        {!isEditing && infographicPostId === row.id && (
          <div className="mt-3 space-y-3 rounded-xl border border-emerald-200 p-3">
            <label className="block text-sm font-semibold text-slate-700">
              Infografía para este artículo
              <select value={infographicKey} disabled={saving} onChange={(event) => void selectInfographic(row, event.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-200 p-2 text-sm">
                <option value="">Elegí una composición</option>
                {infographicCandidates.map((item) => <option key={`${item.id}@${item.version}`} value={`${item.id}@${item.version}`}>{item.name} · {item.version}</option>)}
              </select>
            </label>
            {infographicCandidates.length === 0 && <p className="text-sm text-slate-600">No hay composiciones aprobadas para esta revisión.</p>}
            {infographicPreview && <>
              <img src={infographicPreview} alt="Vista previa de la infografía horizontal" className="h-auto w-full rounded-lg" />
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={infographicReviewed} onChange={(event) => setInfographicReviewed(event.target.checked)} />
                Revisé la imagen completa y confirmé que su contenido corresponde al artículo y sus fuentes.
              </label>
              <button type="button" disabled={saving || !infographicReviewed} onClick={() => void attachInfographic(row)}
                className="rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-70">Asociar al borrador</button>
            </>}
            <button type="button" onClick={() => setInfographicPostId(null)}
              className="ml-2 text-sm text-slate-600">Cerrar</button>
          </div>
        )}
        {reviewWarnings && (
          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-bold">Requiere tu decisión: no superó todos los controles automáticos</p>
            <p className="mt-1">Pendiente de revisión humana en: {reviewWarnings.labels.join(', ')}. La revisión veterinaria sí fue aprobada; leelo y decidí si publicarlo, editarlo o descartarlo.</p>
            {reviewWarnings.issues.length > 0 && (
              <ul className="mt-2 list-disc pl-5">{reviewWarnings.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
            )}
          </div>
        )}
        {pendingValidation && <p className="mt-2 text-sm text-amber-800">Publicación bloqueada: revisión editorial, gráfica o veterinaria pendiente.</p>}
        {vetReviewInvalidated && <p className="mt-1 text-sm text-amber-800">La aprobación veterinaria semántica quedó invalidada porque cambió el título, el texto o la meta descripción: hay que revalidar el texto nuevo antes de publicar.</p>}
        {row.editorialMetadata && (
          <details className="mt-4 border-t border-slate-200 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-emerald-700">Revisión editorial y recursos</summary>
            <p className="my-3 text-sm text-slate-600">
              {row.editorialMetadata.quality?.ready ? 'Controles automáticos completos. Pendiente de revisión humana.' : 'Contenido incompleto o retenido.'}
              {row.editorialMetadata.quality?.veterinaryReviewRequired && ' Requiere revisión veterinaria documentada.'}
            </p>
            {row.editorialMetadata.policy_rejection_reason && <p className="mb-3 text-sm font-semibold text-amber-800">Tema retenido: {row.editorialMetadata.policy_rejection_reason}</p>}
            <dl className="mb-4 grid grid-cols-1 gap-2 text-sm text-slate-600 md:grid-cols-2">
              <div><dt className="font-semibold">Slug</dt><dd className="break-all">{row.slug}</dd></div>
              <div><dt className="font-semibold">Meta descripción</dt><dd>{row.metaDescription || 'Automática'}</dd></div>
              <div><dt className="font-semibold">Revisión</dt><dd>{row.editorialMetadata.quality?.reviewScope || 'Validación automática; no es aprobación humana.'}</dd></div>
              <div><dt className="font-semibold">Infografía</dt><dd>{row.editorialMetadata.infographic_validation?.valid ? 'Vinculada al texto validado' : row.editorialMetadata.infographic_validation?.pending ? 'Pendiente: todavía no se creó la infografía de este artículo' : 'Pendiente de validar'}</dd></div>
            </dl>
            {row.editorialMetadata.quality?.criteria && <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">{Object.entries(row.editorialMetadata.quality.criteria).map(([name, valid]) => <li key={name}>{name}: {valid ? 'Comprobado' : 'Pendiente'}</li>)}</ul>}
            {row.editorialMetadata.quality?.failed?.length ? <p className="mb-3 text-sm text-red-700">Motivos: {row.editorialMetadata.quality.failed.join(', ')}</p> : null}
            {row.imageUrl && <img src={row.imageUrl} alt={row.editorialMetadata.cover_alt || row.title} className="mx-auto mb-4 max-h-80 max-w-full object-contain" />}
            <div className="mb-4 whitespace-pre-line text-sm text-slate-700">{row.content}</div>
            <BlogEditorialAssets metadata={row.status === 'draft' && row.editorialMetadata.visual_infographic
              ? { ...row.editorialMetadata, infographic_url: undefined } : row.editorialMetadata} />
          </details>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold text-slate-900">Blog "Tips del día"</p>
          <p className="text-xs text-slate-500">El cron genera borradores automaticamente; revisalos/editalos antes de publicar.</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-70"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {loading ? 'Cargando...' : 'Actualizar'}
        </button>
      </div>

      {error && <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      {msg && <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-600">{msg}</p>}

      {runs.some((run) => run.stage !== 'complete' || run.selection) && (
        <details className="border-b border-slate-200 pb-4">
          <summary className="cursor-pointer font-semibold text-slate-700">Corridas del generador (pendientes, retenidas y recientes)</summary>
          <BlogCandidatePoolSummary rows={pool} />
          {runs.filter((run) => run.stage !== 'complete' || run.selection).map((run) => (
            <div key={run.id} className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-sm font-bold">{run.payload.title || 'Generación en preparación'} · {run.stage}</p>
              <p className="text-xs text-slate-500">{formatDate(run.createdAt)} · {run.id}</p>
              {run.error && <p className="text-sm text-red-700">{run.error}</p>}
              {run.payload.policy_rejection_reason && <p className="text-sm font-semibold text-amber-800">Tema retenido: {run.payload.policy_rejection_reason}</p>}
              {run.payload.quality?.failed?.length ? <p className="text-sm text-amber-800">Controles pendientes: {run.payload.quality.failed.join(', ')}</p> : null}
              <BlogRunTrace run={run} />
              {run.payload.content && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{run.payload.content}</p>}
              <BlogEditorialAssets metadata={run.payload} />
            </div>
          ))}
        </details>
      )}

      <div>
        <p className="mb-2 text-sm font-bold text-slate-700">Pendientes de revision ({drafts.length})</p>
        {drafts.length === 0 && !loading ? (
          <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
            No hay borradores pendientes.
          </p>
        ) : (
          <div className="space-y-3">{drafts.map(renderRow)}</div>
        )}
      </div>

      <div>
        <p className="mb-2 text-sm font-bold text-slate-700">Publicados ({published.length})</p>
        {published.length === 0 && !loading ? (
          <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
            Todavia no hay posts publicados.
          </p>
        ) : (
          <div className="space-y-3">{published.map(renderRow)}</div>
        )}
      </div>
    </div>
  );
}
