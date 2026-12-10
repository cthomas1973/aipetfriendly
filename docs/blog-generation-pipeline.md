# Generador editorial por etapas

## Publicacion y frecuencia

El endpoint existente `api/cron/generate-blog-post` avanza una etapa por solicitud autenticada. Postgres reserva la corrida con bloqueo de fila y token de cinco minutos. Una reserva vigente impide la ejecucion concurrente; un trabajador vencido no puede guardar ni finalizar.

`blog-generation-pulse` consulta elegibilidad cada minuto mediante pg_cron. No equivale a generar cada minuto: despues de una finalizacion exitosa, `next_eligible_at` queda exactamente 36 horas mas tarde. El comienzo real puede demorarse hasta el siguiente tick o por indisponibilidad. No se promete precision temporal absoluta de una infraestructura externa. Los fallos no cuentan como generaciones exitosas.

La credencial exclusiva `BLOG_GENERATION_SECRET` vive en Vercel y en Vault, no en el frontend. `BLOG_IMAGE_MODEL` selecciona la portada sin cambiar el proveedor de los demas flujos; la prueba real uso `gpt-image-1.5`. El cron anterior de cuatro dias se retira de Vercel. El cron de video social es independiente y no acepta la credencial dedicada del pipeline.

## Etapas y recuperacion

1. `text`: clasifica el tema con la politica editorial antes de consultar fuentes. Rechaza temas clinicos y de urgencia; un tema reformulable debe convertirse en una propuesta cotidiana que se vuelve a validar. Solo entonces consulta una fuente primaria, genera afirmaciones con citas y enlaces inline, comprueba QA independiente y solicita una revision semantica factual.
2. `cover`: genera portada con el proveedor existente. El objeto Storage usa `generation/{runId}/cover.png`.
3. `infographic`: compone PNG editorial 1080x2280 con seleccion deterministica de composicion, escenas vectoriales y extractos literales del articulo existente. Reutiliza la paleta del sitio y el archivo original del logo oficial con SHA-256 verificado. El adaptador conserva la firma del renderizador y los controles del pipeline; no modifica investigacion, redaccion ni frecuencia. Usa `generation/{runId}/infographic-{contentHash}.png`, preservando las versiones anteriores y reutilizando recursos validos.
4. `finalize`: revalida duplicados e inserta el post como `draft` y actualiza el intervalo en una sola transaccion. No existe publicacion automatica.

Los recursos existentes se reutilizan. Cada etapa tiene hasta tres intentos con cinco minutos entre fallos. El progreso y los errores se conservan; una corrida agotada o con un criterio obligatorio fallido queda `retained`. Admin muestra corridas pendientes/retenciones. No se crea un post incompleto cuando falla una imagen.

### Fuentes y versiones de infografias

El texto se convierte a trazados SVG con `opentype.js` y la fuente local
`api/cron/assets/Baloo2-Bold.ttf`; Sharp rasteriza las curvas y compone el logo.
No se usan fuentes del sistema ni fuentes externas para el texto. Se comprueba
cada glifo (incluidos acentos, enie, dieresis y signos) y el ancho real; si el texto
no cabe sin perder legibilidad, la generacion falla con un motivo explicito.

Todo cambio del renderizador debe incrementar `INFOGRAPHIC_VERSION`, incluido
en `infographicContentHash`. Sin ese cambio, `ensureGenerationAsset` puede
reutilizar un PNG anterior aunque el codigo haya sido corregido. La version
`visual-editorial-v3.1-mobile-scenes` invalida las claves de las versiones 2.x.
Esto no reemplaza imagenes ni metadatos de articulos ya guardados: requieren
revision y autorizacion individual para regenerarlos.

Prueba local sin publicar: `node scripts/render-infographic-proof.mjs <salida.png>`.
Genera el PNG 1080x2280 y su vista movil con el texto de prueba espanol.
Regresion acotada: `npx vitest run scripts/blog-infographic-text.test.mjs`.
Incluye renderizado en otro proceso con Fontconfig vacio y comparacion de pixeles.
El constructor de guias solo normaliza imagenes cargadas mediante Canvas
(`drawImage`); no genera ni corrige las letras incorporadas en esos archivos.

### Composicion editorial y renovacion local de borradores

`api/cron/_blog-infographic-editorial.js` separa seleccion del tema, extraccion
de ideas, ilustraciones y composicion. Las selecciones especificas se aplican
solo cuando todos sus extractos estan presentes en el texto. En otro caso
se extraen frases completas de apartados, del plan existente o de los puntos
existentes, con advertencia explicita si deja de aplicar una seleccion especifica.
No se llaman servicios de IA, no se consultan nuevas fuentes y no se redactan
articulos. Entre cuatro y seis ideas; sin material suficiente queda pendiente.
Las composiciones de oficina, aprendizaje alternado, progresion, marcador y
recompensas son distintas. Las reglas adicionales para gatos, cuidados y
caracteristicas requieren revision visual con contenido real antes de considerarlas
validadas para esas tematicas.

El cuerpo usa 44 px sobre 1080 px (15,89 px al mostrar la imagen a 390 px),
sin reducirlo para encajar. Se verifican glifos, limites, superposicion entre
textos, formato y dimensiones. Esto no sustituye la inspeccion visual de cada
PNG completo y movil ni la decision del administrador. Los cuerpos largos
pueden fallar explicitamente en vez de hacerse ilegibles.

La renovacion es **local y no publica**. Recuperar primero una instantanea
completa mediante la CLI enlazada en solo lectura:

```powershell
npx --yes supabase db query --remote --read-only -o json "SELECT * FROM blog_posts WHERE status = 'draft' ORDER BY created_at,id"
npx --yes supabase db query --remote --read-only -o json "SELECT id,stage,created_at,payload FROM blog_generation_runs WHERE stage = 'retained' AND payload->>'content' IS NOT NULL ORDER BY created_at,id"
```

Guardar cada salida JSON como UTF-8 sin transformar su contenido. No colocar
estas instantaneas privadas en `public/` ni en Git. Luego:

```powershell
node scripts\renew-blog-infographics.mjs --snapshot <borradores.json> --retained <retenidas.json> --out <carpeta-local> --batch-size 2
node scripts\serve-infographic-review.mjs <carpeta-local> 4319
```

Cada ejecucion procesa como maximo dos borradores pendientes. Repetir el
primer comando reanuda los restantes; no reemplaza PNG validado ni originales.
Se preservan registros completos, portadas e infografias anteriores, junto con
hashes SHA-256. Las nuevas versiones usan nombre por hash; un original local
que no coincida provoca error y requiere otra carpeta, no una sobreescritura.
Las corridas retenidas se inventarian aparte con sus bloqueos originales,
sin reactivarlas ni convertirlas en posts.

La vista en `http://127.0.0.1:4319` compara anterior/nueva, abre originales,
fuentes y extractos, alterna 390 px y registra aprobacion/rechazo/revision.
Las decisiones HTTP se guardan en `decisions.json`, ligadas a la version del
contenido y PNG. Tambien puede abrirse `index.html` directamente; en ese caso
se guardan en el navegador y pueden exportarse a JSON. No se transfieren
automaticamente entre ambas modalidades. Ningun boton escribe en Supabase.
Aceptar una imagen **no equivale a aprobar ni publicar el articulo**.

Pruebas acotadas (sin la suite completa):

```powershell
npx vitest run scripts\blog-infographic-editorial.test.mjs scripts\blog-infographic-text.test.mjs scripts\blog-editorial-v2.test.mjs scripts\blog-editorial-pipeline.test.mjs src\components\BlogSection.infographic.test.tsx --maxWorkers 1
```

Rollback local: restaurar el renderizador y el componente de presentacion
anteriores; las versiones de Storage y los articulos remotos no se tocaron.
La aplicacion de una infografia aceptada a un borrador remoto queda fuera de
este flujo y requiere una operacion autorizada compatible con su snapshot
y sus controles de aprobacion, sin modificar el texto ni `vet_review`.

### Cierre local del lote de cinco infografias

**Estado vigente:** consultar el [informe de preparación de producción](visual-engine-production-readiness.md)
y el [paquete local](../visual-engine/master-catalog/publication-lote5-1.0.2/index.html).
Las diez composiciones ya están aprobadas visualmente; hay cuatro licencias
verificadas y siete pendientes. Se prepararon derivados PNG/JPEG/WebP, Stories
exclusivo para infografías y borradores inactivos mediante la migración local 078,
todavía no aplicada. Las cuatro revisiones editoriales propuestas requieren
revalidación; ninguna fecha fue activada.

#### Registro del cierre anterior

El siguiente registro describe el estado **anterior** al paquete de derivados y
borradores; no representa los bloqueos técnicos ni las aprobaciones actuales.

El lote integrado `1.1.0` queda **en revisión, no activado**. Sus diez PNG, escenas,
artículos, versiones y estados se consultan en el
[catálogo local](../visual-engine/master-catalog/revision-lote5-1.1.0.html).
El renderizador de este lote es independiente de portadas, guías, redes habituales
y del generador editorial normal descrito arriba. No cambia sus horarios ni
configuración de modelos.

Revisión posterior, guardada solo en el catálogo local: Trabajo, Entrenamiento,
Marcador y Recompensas `1.1.0` tienen aprobación visual humana de sus ocho PNG.
Quedarse `1.1.1` corrige únicamente el título a «Aprender a quedarse quieto» y el
paso 1 a «Pedile que se acueste»; sus dos formatos siguen pendientes.
La [instantánea actualizada](../visual-engine/master-catalog/revision-lote5-aprobaciones-y-correccion-1.1.1.html)
permite revisar las correcciones. Las versiones anteriores, once licencias
pendientes y contenido/aprobación veterinaria de los artículos no cambiaron.
`visualApproval` es independiente de `approval`: ninguna de estas decisiones
visuales habilita publicación ni modifica controles remotos.

Archivos preparados en local, incluida la integración anterior conservada:

- Composición y revisión: [plan del lote](../visual-engine/infographic-batch.mjs),
  [compositor de escenas](../visual-engine/scene-infographic.mjs),
  [registro local](../visual-engine/infographic-library.mjs),
  [generación controlada](../scripts/generate-infographic-batch.mjs) y
  [comando de composición](../scripts/compose-infographic-batch.mjs).
- Integración pendiente de activar:
  [servicio administrativo](../api/admin/_infographic-service.js),
  [endpoint administrativo](../api/admin/infographic-catalog.js),
  [endpoint público](../api/admin/_infographic-public.js), servido por el endpoint administrativo (GET) con una reescritura en `vercel.json` por el límite de 12 funciones del plan Hobby,
  [Admin Blog](../src/components/AdminBlogSection.tsx),
  [Admin Publicaciones](../src/components/AdminPublicacionesSection.tsx),
  [cliente Supabase](../src/lib/supabase.ts) y [tipos](../src/types/index.ts).
- Persistencia y publicación:
  [migración 077](../supabase/migrations/077_visual_master_publication_guard.sql),
  [guarda social](../supabase/functions/_shared/visualInfographicSocial.mjs) y
  [publicador](../supabase/functions/publish-social-posts/index.ts).

Este cierre no reescribió esa integración productiva anterior: añadió las piezas,
su preparación local y los bloqueos que deben resolverse después de la revisión.
El árbol contiene además otros cambios previos; no preparar un commit indiscriminado.

Comprobación de solo lectura del 9 de diciembre de 2026:

- Los cinco artículos continúan en `draft`.
- No hay publicaciones sociales en `scheduled` ni `processing`; el lote no tiene
  fechas asignadas. No se inventaron ni modificaron horarios.
- `blog-generation-pulse` está activo con `* * * * *`; su intervalo de elegibilidad
  sigue siendo 36 horas y no publica borradores.
- El workflow `Publish Social Posts` está activo. Mantiene `*/15 * * * *`; las
  cinco ejecuciones programadas consultadas finalizaron con `success`, incluida
  [la ejecución de las 13:24:55 UTC](https://github.com/cthomas1973/aipetfriendly/actions/runs/48312015258).
  Con la cola vacía esto no acredita una publicación efectiva en Meta ni sus permisos.
- El cron de video de Vercel conserva `30 10 */4 * *`.
- La migración local [077](../supabase/migrations/077_visual_master_publication_guard.sql)
  no está aplicada en producción. No se creó ni ejecutó otra migración.

Antes de solicitar activación:

1. Registrar las once licencias, con evidencia individual (las seis aprobaciones
   visuales de escenas ya constan en el catálogo local). Revisar Quedarse `1.1.1` y resolver la
   aprobación completa cuando los recursos sean elegibles; las otras cuatro
   composiciones ya tienen aprobación exclusivamente visual H/V. No transferir licencias de
   referencias ni convertir `reviewOnly` en una habilitación remota.
2. Conservar y resolver por revisión editorial las advertencias anteriores de
   Trabajo, Quedarse, Marcador y Recompensas; no cambiar texto ni `vet_review`
   dentro del cierre visual. Revalidar el contexto editorial remoto exacto y el
   hash de cada composición antes de asociarla.
3. Preparar entrega Instagram compatible: la API oficial exige JPEG; las imágenes
   de feed admiten 4:5 a 1.91:1, mientras el vertical 9:16 corresponde a Stories.
   El publicador actual usa imagen de feed y no implementa `STORIES`. Los PNG
   locales no son una entrega Instagram validada. Mantener el bloqueo hasta
   implementar y probar una vía exclusiva de infografías, sin recortes de texto,
   sobrescrituras ni cambios a publicaciones normales.
4. Solo con aprobación del lote y confirmación de cierre: aplicar 077 siguiendo
   el procedimiento habitual, desplegar la integración ya preparada de catálogo,
   endpoint público, Admin y guarda `visualInfographicSocial`, y verificar sus
   contratos. No hacen falta nuevos secretos para este catálogo: utiliza la
   autenticación administrativa y configuración de Supabase existentes. El
   publicador conserva sus secretos Meta y `PUBLISH_SOCIAL_POSTS_API_KEY`.
   Su presencia no prueba permisos vigentes.
5. Importar originales y relaciones en orden de dependencia usando la integración
   administrativa; verificar SHA, formatos y decisiones contra los registros
   locales antes de registrar cada composición. El upload privado tiene un límite
   de base64 de 4.300.000 caracteres. Los verticales de Trabajo (4.502.464),
   Entrenamiento (4.615.096), Quedarse (4.470.868) y Recompensas (4.394.444)
   lo exceden; los otros seis formatos y las dependencias utilizadas caben.
   Resolver su transferencia íntegra antes de importar: no sobrescribir PNG,
   descartar trazabilidad, reducir legibilidad ni limitarse a ampliar el JSON
   sin comprobar también los límites HTTP de la plataforma.
   Las aprobaciones locales no se copian como si ya existieran remotamente.
6. Previsualizar cada horizontal junto al artículo y confirmar revisión editorial.
   Asignar fechas y redes únicamente cuando el usuario las confirme, mediante el
   programador existente; no cambiar sus crons. No llamar `publishBlogInfographic`
   ni crear posts programados como parte de una prueba.

Validación local de este cierre: 29 pruebas dirigidas aprobadas, diez PNG abiertos
directamente, hashes y dimensiones comprobados, panel revisado en navegador
(incluido ancho 390 px y bloqueo de aprobación) y `npm run build` exitoso. No se
ejecutó la suite completa. El build mantuvo sus advertencias de tamaño de chunks,
dependencia circular y Browserslist; se restauraron exactamente sitemap, feed y
cachés TypeScript preexistentes.

Reversión no destructiva: antes de activar, basta con no importar ni programar este
lote. Después de un cierre autorizado, cancelar solo sus posts pendientes, volver
a la versión anterior de aplicación/Edge y conservar 077, originales, decisiones
y asociaciones históricas. No usar `DROP`, borrar imágenes ni manipular contenido
o revisión veterinaria del blog para eludir las guardas. Una asociación que deba
cambiar requiere el flujo administrativo autorizado y una nueva revisión vigente,
no una actualización directa que saltee los controles.

La seleccion de temas ya no usa un catalogo fijo (ver "Busqueda autonoma de temas y fuentes"). Si no hay candidatos aptos se retiene la corrida: ampliar la oferta exige fuentes reales aprobadas, nunca generar contenido artificial para llenar una cuota. `api/cron/_editorial-policy.js` es la politica compartida de seleccion y validacion final. Prioriza cuidado cotidiano, organizacion, convivencia, enriquecimiento, viajes, adopcion, tenencia responsable y uso real de herramientas del producto. Excluye diagnosticos, triage de sintomas, tratamientos, medicamentos, urgencias, primeros auxilios, interpretacion de estudios, dietas terapeuticas y procedimientos potencialmente daninos. Un descargo no convierte un tema excluido en permitido.

Los temas cercanos a salud solo pueden reformularse si la nueva propuesta aporta valor por si misma como organizacion cotidiana y vuelve a superar la politica antes de redactar. El texto se revalida antes de guardar cada etapa y al finalizar, incluso si una corrida se reanuda con un payload anterior. Una retencion conserva un motivo legible para Admin y no genera portada, infografia ni post. La revision automatica no sustituye curaduria humana del borrador.

## Busqueda autonoma de temas y fuentes (migracion 076)

La etapa `text` se divide en fases dentro del `payload` (sin cambiar el `CHECK` de etapas): `select` (busca y verifica, sin IA de redaccion), `draft` (redacta desde la fuente ya verificada) y la revision existente. Una corrida historica con `payload.content` sigue el camino anterior.

**Registro de fuentes** (`api/cron/_blog-sources.js`). Lista controlada: Cats Protection, Dogs Trust, Battersea, RSPCA y ASPCA, cada una con dominios, selector de contenido, lista blanca de rutas y especie por ruta. Los segmentos clinicos (`health`, `vaccin*`, `diet`, `nutrition`, `breeds`, etc.) se bloquean siempre, sin excepciones por URL. Una fuente nueva solo se incorpora tras investigarla en solo lectura (robots.txt, rutas, extraccion) y con aprobacion explicita. Los candidatos iniciales salen de los indices oficiales; el descubrimiento recorre como maximo un indice por pulso, profundidad 1, hasta 30 enlaces permitidos y una vez cada 7 dias por indice.

**Verificacion** (`api/cron/_blog-source-verifier.js`). Errores tipados: `http_403/404/429/5xx`, `timeout`, `dns`, `connection`, `redirect_unauthorized`, `redirect_path_not_allowed`, `insufficient_content`, `too_large`, `unsupported_content`, `domain_not_allowed`, `path_not_allowed`. Las redirecciones se validan una por una (maximo 3; mismo dominio y ruta permitida), hay un unico plazo de 8 s por verificacion y nunca se envian ni registran credenciales ni cabeceras.

**Rotacion** (`api/cron/_blog-candidates.js`). Perros y gatos se alternan segun los ultimos articulos; otras especies (hoy conejos via RSPCA) solo tienen turno una de cada cinco generaciones y solo si hay un candidato valido. La calidad y la seguridad editorial prevalecen sobre la rotacion: si la especie preferida no tiene candidatos aptos se prueba la siguiente.

**Politica veterinaria como bloqueo.** Un candidato se descarta, sin reformular ni agregar descargos, si falla cualquiera de estas compuertas: titulo/ruta/apartados con terminos clinicos, densidad clinica del texto por encima del umbral (`evaluateCandidateTopic`), la revision semantica por modelo (`interpretSemanticVerdict`: solo pasa con `requires_veterinary_validation=false`, `everyday_non_clinical=true`, confianza >= 0,8 y categoria permitida; cualquier ambiguedad, error de formato o falla del clasificador descarta). Despues se aplican, sin cambios, la politica del texto, `classifyEditorialSafety` (`veterinaryReviewRequired`), la revision semantica factual, la revalidacion al finalizar y el trigger anti-publicacion.

**Limites por corrida** (`SEARCH_LIMITS`): 3 verificaciones por pulso, 12 verificaciones en total (aunque haya 8 pulsos disponibles), 8 pulsos de seleccion, 6 verificaciones por especie, 2 por dominio, 6 revisiones semanticas de candidatos, 2 revisiones semanticas del articulo, 2 redacciones con IA, 15 evaluaciones por pulso, 20 s de presupuesto por pulso y 6 h de ventana.

**Presupuestos duros en Supabase.** Pulsos, verificaciones, revisiones semanticas (de candidatos y de articulo) y redacciones se **reservan en la base antes de gastarse** con `reserve_blog_generation_budget`; el contador vive en `blog_generation_runs.budget`. La base impone sus propios maximos (8, 12, 6, 2 y 2) y la aplicacion solo puede pedir menos. Como se reserva antes de consumir, un reinicio, un error, un reintento o una reanudacion nunca devuelven presupuesto y el `payload` ya no es la autoridad. Si no hay cupo, la RPC responde `allowed=false` sin modificar nada. Sin presupuesto semantico no se descarga la fuente; si el cupo se agotara justo despues de verificarla, la verificacion se registra (con 6 h de espera) para no repetirla de inmediato. Ademas, la base conserva los topes de 12 verificaciones y 2 redacciones rechazadas sobre los intentos registrados.

**Espera por dominio.** Un dominio con `crawlDelayMs` (ASPCA, 10 s) no se vuelve a consultar hasta cumplirla, ya sea para verificar un candidato o para descubrir en su indice: ambas consultas comparten el mismo registro por pulso. Un indice pospuesto no consume su reserva semanal.

**Revision semantica del articulo completo** (`api/cron/_blog-vet-review.js`). Una vez redactado y revisado factualmente, el texto completo (titulo, cuerpo, meta descripcion y plan de la infografia) pasa por un clasificador en un pulso propio, ANTES de generar portada e infografia y antes de que exista el borrador. Solo se aprueba con `requires_veterinary_validation=false`, `contains_clinical_advice=false`, `everyday_non_clinical=true`, confianza numerica >= 0,8 y sin observaciones; los tipos son estrictos. Cualquier error del proveedor, respuesta invalida, duda o baja confianza descarta el articulo (el candidato queda permanentemente descartado si el modelo lo rechaza, o 24 h si el clasificador no estuvo disponible) y se busca otra alternativa dentro de los presupuestos; si no quedan, la corrida se retiene sin crear post. La aprobacion queda atada por hash al texto exacto revisado: cualquier cambio posterior la invalida y `finalize` vuelve a la revision. Una defensa independiente de la aplicacion, el trigger `blog_generated_post_vet_review_guard`, impide en la base insertar un post generado sin una aprobacion vigente para ese titulo y texto.

**Persistencia y recuperacion.** Cada intento se registra al instante en `blog_generation_candidate_attempts` (historial que no se borra) y actualiza `blog_topic_candidates` con su espera: 24 h para 403/429/5xx/timeout/DNS/conexion, 14 dias para contenido insuficiente, 30 dias para 404/redirecciones/tema no respaldado/borrador sin calidad, 1 h si el clasificador no respondio, y permanente para descartes veterinarios, de politica, duplicados y borradores con contenido clinico. El avance (`payload.search`) se guarda al cerrar cada pulso y el siguiente lo retoma sin repetir verificaciones. Guardar avance sin error resetea los intentos, asi que la busqueda no consume los 3 intentos de la corrida. Si un borrador viola la politica o los controles, el candidato se descarta y se busca otro (maximo 2 redacciones); si no hay alternativas, la corrida se retiene sin crear post.

**Sin candidatos aptos.** `retain_blog_generation_search_exhausted` retiene la corrida con "No se encontro una oportunidad editorial apta" y solo puede alargar la espera (hasta 6 h) para no abrir una corrida nueva cada hora; nunca acorta las 36 h desde el ultimo exito. Una fuente ya usada por un borrador (incluidas las anteriores a la migracion) no se vuelve a proponer.

**Trazabilidad.** Admin muestra por corrida especie, tema, categoria, fuente, URL, alternativas probadas, descartes con motivo legible, etapa, errores, resultado y el articulo generado (`admin_blog_generation_run_detail`), mas el resumen del pool por fuente y especie (`admin_blog_candidate_pool_summary`). Todas las tablas nuevas tienen RLS sin politicas y solo las usa `service_role`; los intentos fallidos no se mezclan con `blog_posts`.

Activacion: aplicar `supabase/migrations/076_blog_candidate_pipeline.sql` y despues desplegar el backend (Vercel) de inmediato. Antes de la migracion el panel sigue funcionando y la busqueda nueva no. Despues de la migracion, un backend anterior ya no puede crear borradores generados (el trigger exige la revision semantica): es una barrera intencional. Rollback: bloque comentado al final de la migracion (revertir primero el deploy); la migracion es aditiva.

**Edicion, revalidacion y publicacion (trigger `BEFORE UPDATE`).** La aprobacion veterinaria vale solo para el titulo, el texto y la meta descripcion exactos (`content_md5`, `title_md5`, `meta_md5`). `blog_generated_post_vet_review_publish_guard` actua unicamente sobre posts generados: (1) cambiar titulo, texto o meta descripcion marca la aprobacion como `approved=false` (queda registrada, no se borra); (2) publicar un generado, o cambiar el texto de uno publicado, exige una aprobacion vigente para el texto exacto; (3) no se puede desvincular `generation_run_id`. Editar un borrador sigue siendo libre. La revalidacion por `saveExistingDraftRevision` exige `vetReviewIsValid` y el script de revision ejecuta `approveRevisionSemantically` sobre el texto nuevo (falla cerrado). Los posts generados antes de la migracion se respetan: la 076 registra la huella de su texto actual en `blog_vet_review_grandfathered` y mientras coincida pueden (re)publicarse; cualquier cambio exige aprobacion nueva. Los posts manuales no se ven afectados. La guarda 063 sigue vigente y es mas estricta en un punto: una vez que el texto diverge exige revalidar aunque se restaure el original. Limite: `service_role` puede escribir `editorial_metadata` directamente, asi que la barrera protege contra la edicion del panel y las RPC existentes, no contra quien tenga esa credencial.

**Controles duros y blandos (decision humana).** Los criterios de calidad se dividen en `SOFT_CRITERIA` (`editorial`, `sources`, `seo`, `links` y la revision factual `semantic_review`) y el resto, que sigue descartando el borrador: politica editorial, seguridad, duplicados, infografia, marca, la revision semantica veterinaria del articulo y el respaldo veterinario. Un borrador que solo incumple controles blandos y conserva una fuente verificada no se descarta: llega como `draft` con `quality.ready=true`, `quality.humanDecisionRequired=true` y `quality.review_warnings` (la lista de criterios), mas `quality.criteria` y `quality.semanticReview.issues` como motivos. El panel muestra un aviso ambar con esos motivos y pide confirmacion al publicar. La publicacion sigue siendo siempre humana y la aprobacion veterinaria sigue siendo obligatoria (trigger 076). El `validation_snapshot` se persiste en la etapa de infografia (el guardado libera la reserva, por lo que no puede hacerse al finalizar): sin el, la guarda 063 invalida el borrador al nacer.

## Pruebas

`vitest.config.ts` fusiona `vite.config` y limita Vitest a 2 workers (`maxWorkers: 2`) porque con un worker por nucleo esta maquina agota la memoria y aparecen `Test timed out` que no son fallos reales. No excluye ni filtra ninguna prueba.

## Metadatos y editor

`editorial_metadata` guarda categoria, etiquetas, fecha, fuentes (URL, titulo, organismo, fecha de consulta y hash), evidencia breve, criterios, alt y leyenda. El texto extenso de consulta queda solo en el registro privado de la corrida. La infografia se muestra despues del texto y antes de relacionados. Admin permite revisar las dos imagenes y las fuentes.

Un trigger impide publicar nuevos posts generados si faltan recursos, fallo QA, requieren revision veterinaria o el texto/titulo se modifico despues de validarse. Una edicion sustancial necesita revalidacion antes de publicar; nunca se debe eludir el trigger.

## Estandar editorial y visual v2

La intencion de busqueda, necesidad del lector y cobertura esencial quedan en `editorial_brief`. El QA comprueba utilidad, cobertura, estructura, repeticion de parrafos, voseo, fuentes, enlaces publicos reales, politica de seguridad y plan visual. No exige una cantidad minima artificial de palabras. Cada afirmacion atribuida debe tener evidencia literal en la fuente y el enlace debe aparecer en el mismo parrafo; el revisor semantico recibe ese mapeo para señalar problemas concretos, no para volver a auditar criterios independientes.

Se permite mencionar de forma acotada que un cuidador comparta las instrucciones veterinarias vigentes de una medicacion ya prescrita; no se permiten dosis, administracion, cambios, diagnosticos ni recomendaciones clinicas. La consulta profesional no se usa como descargo para incluir esas instrucciones.

El plan grafico contiene 3-5 bloques y al menos dos composiciones; las etiquetas no superan28 caracteres y deben tener respaldo en `content`. La firma usa `public/logo-aipetfriendly.png` sin redibujarlo ni deformarlo. La marca real incluye verde#2E7D32, fondo#f7fbf7, azul#0284c7 y acento#fbbf24. Si el logo no esta disponible o no coincide, se detiene el grafico.

La migracion063 agrega historial y revision compare-and-swap sobre el mismo borrador. Una revision conserva ID, slug, estado draft y programacion; archiva versiones completas y rechaza contenido concurrente. El trigger invalida QA e infografia tras cambios de texto, titulo, fuentes, portada o plan grafico. Admin muestra motivos y bloquea publicar hasta revalidar. La edicion no habilita publicacion automatica.

Para preparar la revision del articulo existente sin escribir:

```powershell
node scripts/revise-cat-holiday.mjs
```

`--apply` guarda solo ese borrador con auditoria e idempotencia. No genera una nueva portada ni un segundo articulo. Las fuentes y enlaces se verifican de nuevo; si falla un criterio critico, no lo presenta como revisado. La revalidacion de otros articulos debe pasar por el mismo QA y guardar una revision, no copiar un indicador `ready` manualmente.

## Operacion

Con configuracion local autorizada y sin imprimir secretos:

```powershell
node scripts/blog-pipeline.mjs status
node scripts/blog-pipeline.mjs advance
node scripts/blog-pipeline.mjs run
```

`run` usa exactamente el pipeline del cron y prueba dos solicitudes simultaneas. No fuerza el intervalo de 36 horas. `configure` activa el cron con la credencial presente en el entorno; ejecutar solo despues de comprobar el deployment.

`retry UUID` permite a un operador de backend habilitar una nueva corrida tras una retencion, preservando la anterior, con limite de tres corridas por hora y sin saltar las 36 horas desde un exito.

El estado incluye job activo, ticks reales y ultima corrida. No afirmar operacion en produccion basandose solamente en archivos de configuracion. Si falta un proveedor, permisos o cuota, el error queda registrado y no se simulan recursos.

## Retenciones previas

Los slugs de atragantamiento, salud preventiva y etapas de vida cuestionados por la auditoria siguen preservados en Supabase y accesibles al administrador, pero no se exponen en la web publica. La guia de atragantamiento permanece pendiente de revision. No eliminar registros ni levantar retenciones sin revision documentada.

## Reversion

Para detener generaciones, desactivar el job `blog-generation-pulse` desde el panel de Supabase. Conservar tablas/corridas y columnas; no borrar datos ni revertir destructivamente la migracion. Volver a desplegar una version anterior solo despues de evaluar si reactivaria el cron antiguo. La RPC administrativa existente no se reemplazo.