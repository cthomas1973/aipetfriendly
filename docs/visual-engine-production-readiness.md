# Visual Engine: preparación de publicación del lote de cinco

Fecha de cierre local: 9 de diciembre de 2026.

**Resultado (9/12): preparación local terminada; NO habilitado para publicar.**
Ese día no hubo generación de escenas, escrituras remotas, migraciones remotas,
publicaciones, activación de horarios, commit, push ni deploy. Ver el informe del 10/12 abajo.

## Informe de cierre (10 de diciembre de 2026)

**Estado (10/12, tarde): desplegado y asociado; los cinco artículos siguen en `draft` y NO hay
nada publicado.** El informe vigente es este; las secciones siguientes conservan el detalle
histórico (algunas describen el estado del 9 de diciembre).

### Despliegue, importación y asociación (10/12)

- **Edge `publish-social-posts`:** desplegada (versión 22). **Vercel:** commit `b63ab73` falló
  (`exceeded_serverless_functions_per_deployment`: plan Hobby, máximo 12 funciones y había 13);
  el sitio siguió en el despliegue anterior. Commit `51c203f`: la entrega pública pasó a
  `api/admin/_infographic-public.js` (GET de `infographic-catalog.js`) con una reescritura
  `/api/infographic` en `vercel.json`; la URL pública no cambia. Despliegue `success`.
  Comprobado en producción: POST sin token 401, token falso 401, GET inválido 400, GET de
  infografía no publicada 404.
- **Importación (vía las funciones del servicio, con el único administrador como actor):** 19
  recursos (11 de las composiciones + 8 dependencias) con originales vinculados por SHA-256,
  relaciones, aprobación visual y licencia; 5 composiciones con los PNG de importación (los
  originales verticales superan 3.225.000 bytes); aprobación remota respaldada por la decisión
  visual humana local (evento y criterios de dirección de arte conservados en la evidencia).
- **Corrección de hash:** el `contentHash` de origen local se calculó con otro orden de claves del
  `visual_plan` que el jsonb remoto, y `infographicContentHash` depende de ese orden. Se verificó
  igualdad profunda de título, texto, fuentes y plan y se actualizó solo ese campo en las 5
  composiciones (el valor local queda en `origin.localContentHash`). Los manifiestos locales no
  se modificaron.
- **Asociación:** las 5 composiciones están asociadas (`is_current`, `published_at` nulo) a sus
  borradores, con `visual_infographic.editorial_review = 'confirmed'` por instrucción expresa del
  administrador; el texto, `vet_review` y el estado `draft` no cambiaron. Publicar requiere
  `publish-blog` con revisión vigente.
- **Pruebas de modo seguro (rollback):** publicar directamente un borrador asociado se rechaza;
  no se puede programar una infografía no publicada; la entrega pública no sirve nada; 19 recursos
  y 5 composiciones elegibles; 0 usos sociales; RLS sin privilegios directos; originales
  inmutables.
- **Meta:** existen `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_BUSINESS_ACCOUNT_ID` y
  `PUBLISH_SOCIAL_POSTS_API_KEY` (tokens actualizados el 15/09). Último envío exitoso: 17/10
  (20 en Facebook y 20 en Instagram); único fallo: 14/09 por token inválido. La vigencia actual
  y los permisos (`pages_manage_posts`, `pages_read_engagement`, `instagram_basic`,
  `instagram_content_publish`) no se pueden comprobar sin el valor del token: verificar en Meta.
- **528 corridas retenidas (sin borrar ni reejecutar):** 410 «No se pudo verificar la fuente»
  (29/10–19/11), 27 sin error, 19 «el modelo `gpt-image-1.5` no existe» (2–9/12; la
  configuración de imagen de Vercel apunta a un modelo retirado), el resto sin candidato apto o
  controles editoriales/veterinarios. Última completa: 30/11; desde el 2/12 solo hay retenidas.
- **Publicación cada 36 h:** la generación (cron `* * * * *` + `next_eligible_at = +36 h`) solo
  crea borradores; ningún código publica entradas del blog. Publicar es una acción humana en
  Admin, con los triggers existentes más la guarda de infografías (aprobación completa, recursos
  elegibles y comprobación de bytes por el servidor).

### Cierre operativo (10/12, tarde)

- **Modelo de imágenes:** el pipeline usa `BLOG_IMAGE_MODEL` (precedencia) y, si falta, `AI_IMAGE_MODEL`
  (`_blog-editorial-pipeline.js`). Ambas están como variables sensibles de producción. Se actualizó el
  valor de `BLOG_IMAGE_MODEL` a `gpt-image-2.6-sunburst` y se redesplegó producción (`READY`). El
  valor no se puede releer; se confirmó por resultado: la portada de la corrida de prueba se generó.
  `AI_IMAGE_MODEL` no se modificó (otros flujos lo usan y su valor no es legible): revisarlo en Vercel.
- **Meta (diagnóstico de solo lectura, función temporal ya eliminada):** token de página válido, tipo
  `PAGE`, sin vencimiento, con `pages_show_list`, `instagram_basic`, `instagram_content_publish`,
  `pages_read_engagement` y `pages_manage_posts`. Página e Instagram coinciden con las cuentas
  configuradas y el cupo de publicación de Instagram es 0/100. No se publicó nada ni se mostró el token.
- **Pipeline y corridas retenidas:** de las 528, 410 son «No se pudo verificar la fuente» (29/10–19/11,
  anteriores al pipeline de candidatos de 076; sin repetición desde el 21/11). Desde el 2/12 la causa fue
  el modelo `gpt-image-1.5` retirado. Defecto de diseño: `sync_blog_candidate_run_outcome` bloquea 30 días
  al candidato de **cualquier** corrida retenida, aun por fallos del proveedor; 19 candidatos quedaron
  bloqueados por ese motivo y se liberaron (solo `next_retry_at`; no se borró ni reejecutó ninguna
  corrida). Recomendado: una migración que no penalice errores de infraestructura.
- **Corrida controlada (única, natural):** inició a las 15:24 UTC al cumplirse la elegibilidad y completó
  a las 15:35 (texto, portada, infografía, cierre). Creó el borrador `1ab4ee6e-…` («Cómo preparar tu hogar
  para la llegada de un gato») en `draft`; `last_success_at` 15:35:00 y `next_eligible_at` 12/12 03:35 UTC
  (+36 h exactas). Sin posts publicados ni publicaciones sociales nuevas; 0 programadas.
- **Textos corregidos:** informe de cambios en
  `visual-engine/master-catalog/publication-lote5-1.0.2/revision-editorial-cambios.md` (Trabajo, Quedarse,
  Marcador y Recompensas; «Cómo entrenar» no cambia). No se aplicó ninguno. Aplicarlos requiere tu
  revisión, la revalidación semántica del flujo existente (`approveRevisionSemantically` +
  `save_blog_editorial_revision`) y, como el hash depende del orden de claves del jsonb, calcularlo
  de nuevo leyendo el borrador guardado antes de volver a vincular la composición.
- **Estados por separado:** generación de borradores (activa, cada 36 h); aprobación editorial (pendiente,
  humana, 6 borradores); publicación del blog (acción manual en Admin; ninguna realizada); programación o
  publicación social (ninguna; sin posts en cola).

### Flujo automático de infografías (14–15/12)

- **Migración 079** (aplicada con `supabase db query --remote --yes -f`): `finish_blog_generation` acepta
  `infographic_validation.pending`. El pipeline ya no dibuja el gráfico genérico: el borrador queda con
  «infografía pendiente» y no se puede publicar (la guarda de 077 exige `infographic_url` o `valid = true`).
- **Plan visual por borrador** (`api/cron/_blog-infographic-plan.js`): cada borrador nuevo guarda en
  `editorial_metadata.infographic_plan` los pasos, las escenas y los elementos de la biblioteca a reutilizar
  (`visual-engine/library-index.mjs`). Los textos se validan contra el diseño real (`layoutText`) con un
  reintento; si falla, el plan queda `failed` sin bloquear el borrador. Se ve en Admin (solo lectura).
- **Producción de la infografía** (manual, con autorización por créditos): `scripts/generate-from-plan.mjs`
  (`--preflight` sin costo, `--generate` una llamada por escena sin reintentos, `--recover` sin red),
  aprobación visual y licencia por escena, `scripts/compose-from-plan.mjs` (layout `steps-with-scenes`),
  aprobación completa en `/infographics` e importación con `scripts/import-infographic-remote.mjs`. La
  vinculación al artículo la hace el administrador en Admin.
- **Originales sobre 3.225.000 bytes:** el importador los sube como PNG sin pérdida con los mismos píxeles y
  registra `importDerivative` y `localOriginalSha256` en la procedencia; el original local no se modifica.
- **Casos cerrados:** transportador para gato (`infographic-transportador-gato@1.0.0`) y «Qué hacer si
  perdiste a tu perro» (`infographic-perdiste-perro@1.0.0`, 3 escenas × H/V); ambos publicados con su
  infografía aprobada por el administrador.
- **Reel de blog:** el generador de reels admite artículos del blog, con portada o infografía a elección.
- **Rendimiento:** el panel Admin carga bajo demanda y el precache del service worker bajó de ~13,6 a ~1,5 MB.
- **Producción desde Admin (migración 080):** en cada borrador con plan visual, el panel «Producir la infografía»
  (`InfographicProductionPanel`) cubre todo el flujo sin scripts: generar las escenas (botón con confirmación
  de créditos; una llamada por escena, sin reintentos; `visual_scene_attempts` impide cobrar dos veces),
  revisar y aprobar cada imagen, verificar su licencia con una declaración explícita, componer la infografía y
  aprobarla con los criterios de dirección de arte. Después se vincula con «Elegir infografía aprobada». Las
  acciones `production-*` viven en `api/admin/infographic-catalog.js` (lógica en `_infographic-production.js`).
  Las referencias base se leen de producción; las que falten se importan con
  `scripts/import-infographic-remote.mjs <plan|import> <modulo> --resources <id@version>...`.
- **Pendientes:** aplicar con revisión humana los textos corregidos de 4 artículos, revisar `AI_IMAGE_MODEL`,
  migración que no penalice candidatos por fallos de infraestructura y comprimir `public/landing/`.

### Estado previo (migraciones)


- **Aprobaciones visuales:** las 11 escenas con original y las 10 composiciones están
  aprobadas visualmente. La aprobación *completa* de cada composición (checklist de dirección
  de arte, alcance `complete`) sigue pendiente de una decisión humana; ahora es posible
  porque sus recursos son elegibles. Las 15 escenas `*-default` planificadas no tienen imagen.
- **Licencias:** 11 de 11 verificadas. Las 4 escenas Copilot no se modificaron. Las 7 de
  OpenAI se verificaron el 10 de diciembre con evidencia individual: OpenAI Services Agreement
  (efectivo 2026-01-01) sec. 4.1/4.3/4.4; método `OpenAI Images API /images/edits`,
  `gpt-image-2.6-sunburst`, HTTP 200, un único intento, solicitud registrada y PNG devuelto con
  el mismo SHA-256 que el original; referencias propias con licencia verificada, sin materiales de
  terceros; titularidad de la cuenta API por declaración expresa del administrador (Carlos
  Thomas, 10/12/2026). No se afirma exclusividad. Evidencia: `reviews.json` y
  `*-rights.json` del paquete.
- **Límite de 3.225.000 bytes (= 4.300.000 caracteres base64):** los 10 PNG de importación
  y los 25 derivados lo cumplen (máximo 2.545.043 bytes). Cinco `vertical.png` originales
  (3,29–3,46 MB) lo exceden; se conservan intactos y se importan mediante su derivado
  pixel-idéntico.
- **Migraciones en producción (`apejkczbthvbxoksmlye`):** 077 y 078 aplicadas el 10/12/2026
  con SQL directo (`supabase db query --remote -f`), tras un ensayo con rollback sobre el
  esquema real. No se usó `db push`: el registro `schema_migrations` termina en 065 aunque los
  objetos de 066–076 existen (se comprobaron las tablas de 069–076), y reaplicaría esas
  migraciones. 077/078 tampoco se registraron en ese registro. Verificado: 11 tablas
  `visual_*`, todas con RLS y sin privilegios directos para `anon`/`authenticated`/`service_role`;
  29 funciones; 5 triggers (3 en tablas compartidas: `blog_posts.visual_infographic_blog_guard`,
  `social_posts.visual_infographic_social_guard`, `social_post_targets` ×2; y la inmutabilidad
  de `visual_private_objects`). Los 3 triggers previos de `blog_posts` siguen intactos. Prueba
  funcional con rollback sobre producción: almacenamiento privado, registro, revisión,
  inmutabilidad, permisos de RPC y actualizaciones neutras de filas reales de las tres tablas
  compartidas. Las tablas `visual_*` están vacías.
- **Artículos:** los cinco siguen en `draft` en producción, con su infografía anterior (no se
  modificó texto, `vet_review` ni asociación). La asociación a las composiciones nuevas
  requiere desplegar la API y usar el flujo administrativo; no se ejecutó. Cuatro textos
  corregidos (Trabajo, Quedarse, Marcador, Recompensas) esperan revisión humana y sello.
- **Publicación cada 36 h:** el pulso `blog-generation-pulse` corre cada minuto (cron real
  `* * * * *` en `pg_cron`) y es solo frecuencia de ejecución. `claim_blog_generation` reserva
  una corrida bajo bloqueo y fija `next_eligible_at = now() + 36 h` al completarse; las
  corridas retenidas reintentan con espera mínima de 1 h. La corrida solo crea **borradores**
  (`status='draft'`); publicar exige acción humana y los triggers de `blog_posts` existentes.
  Estado observado: último éxito 2026-11-30, próxima elegibilidad 2026-12-10 15:24 UTC, sin
  corrida activa. No se cambió código ni cron.
- **Pruebas/build:** 109 pruebas dirigidas y `npm run build` (incluye `tsc -b`) aprobados el
  10/12/2026, tras cambiar el generador del paquete y los datos del catálogo.
- **Despliegue:** API, frontend y Edge ya desplegados (ver arriba); nada de este lote está
  publicado.
- **Archivos a desplegar:** ver [production-files.json](../visual-engine/master-catalog/publication-lote5-1.0.2/production-files.json)
  (API, frontend, Edge y motor visual). El catálogo local y los paquetes no se publican;
  no usar `git add .`.

## Entrega

- [Catálogo de revisión y archivos finales](../visual-engine/master-catalog/publication-lote5-1.0.2/index.html).
- [Manifiesto: artículos, versiones, huellas, derechos y bloqueos](../visual-engine/master-catalog/publication-lote5-1.0.2/publication-manifest.json).
- [Cinco campañas locales inactivas](../visual-engine/master-catalog/publication-lote5-1.0.2/publication-drafts.json).
- [Verificación de los 25 derivados reales](../visual-engine/master-catalog/publication-lote5-1.0.2/file-verification.json).
- [Inventario exacto de código y entregables](../visual-engine/master-catalog/publication-lote5-1.0.2/production-files.json).

H = horizontal; V = vertical. Las aprobaciones visuales de esta tabla son de
las composiciones, no aprobaciones derivadas de sus escenas.

| Infografía | Visual H/V | Licencias de escenas | Formatos preparados | Artículo asociado | Canales previstos | Publicación |
| --- | --- | --- | --- | --- | --- | --- |
| Tu perro en el trabajo 1.1.0 | Aprobada | 0 de 2 verificadas | PNG H/V, JPEG H/V, WebP H | Consejos para llevar a tu perro al trabajo sin complicaciones | Blog, Facebook, Instagram feed/Stories | Borrador local inactivo; bloqueada |
| Entrená con paciencia 1.1.0 | Aprobada | 1 de 2 verificadas | PNG H/V, JPEG H/V, WebP H | Cómo entrenar a tu perro: claves para una convivencia armoniosa | Blog, Facebook, Instagram feed/Stories | Borrador local inactivo; bloqueada |
| Aprender a quedarse quieto 1.1.1 | Aprobada expresamente durante el cierre | 1 de 3 verificadas | PNG H/V, JPEG H/V, WebP H | Cómo enseñar a tu perro a quedarse quieto: pasos prácticos | Blog, Facebook, Instagram feed/Stories | Borrador local inactivo; bloqueada |
| Introducí un marcador 1.1.0 | Aprobada | 1 de 2 verificadas | PNG H/V, JPEG H/V, WebP H | Cómo introducir un marcador en el entrenamiento de tu perro | Blog, Facebook, Instagram feed/Stories | Borrador local inactivo; bloqueada |
| Premiá lo que aprende 1.1.0 | Aprobada | 1 de 2 verificadas | PNG H/V, JPEG H/V, WebP H | Entrenamiento positivo: cómo recompensar a tu perro con éxito | Blog, Facebook, Instagram feed/Stories | Borrador local inactivo; bloqueada |

**Ningún canal quedó habilitado efectivamente para este lote.** Las cinco
versiones siguen con aprobación completa pendiente. La elegibilidad comprueba
todas las escenas y dependencias de la composición: tener una escena horizontal
verificada no permite publicar la versión ignorando su vertical pendiente.

## Derechos: evaluación individual, no aprobación automática

Se recuperó el historial legal existente de Canelo y de cada referencia.
Un `licenseDocument: null` en la procedencia no significa que no haya evidencia:
las verificaciones previas viven en el historial del catálogo.

Cuatro escenas Copilot quedaron documentalmente verificadas:

- `scene-training-interaction-default@1.0.0`.
- `scene-stay-interaction-default@1.0.0`.
- `scene-marker-interaction-default@1.0.0`.
- `scene-reward-interaction-default@1.0.0`.

Se comprobaron individualmente originales y SHA-256, generación encargada por el
administrador, referencias versionadas con derechos ya verificados y condiciones
de salida de Copilot. La decisión histórica
`c2cfe331-de6d-407c-8ea3-6be9d54b28d0` acredita cuenta personal y permiso del input
Canelo; no se usó como una supuesta cesión automática de las escenas nuevas.
La salida se evaluó por separado bajo la sección J de GitHub.
No se afirma exclusividad, protección autoral universal ni indemnidad frente
a derechos de terceros.

**Actualización 10/12:** las siete escenas siguientes quedaron `verified` (ver informe de
cierre); el texto de este apartado describe el estado del 9/12.

Las otras siete escenas estaban `pending-verification`:

- `scene-training-interaction-vertical-20261209`.
- `scene-office-interaction-lote5-horizontal`.
- `scene-office-interaction-lote5-vertical`.
- `scene-stay-distance-step-lote5-horizontal`.
- `scene-stay-interaction-lote5-vertical`.
- `scene-marker-interaction-lote5-vertical`.
- `scene-reward-interaction-lote5-vertical`.

Todas tienen recibos técnicos OpenAI y referencias documentadas. **Falta constancia
del cliente/titular o su autorización de uso de los outputs de esa cuenta API para
AiPetFriendly, con alcance comercial web/blog/redes.** El acuerdo de servicios
atribuye outputs al cliente, pero no identifica por sí mismo al cliente de estas
solicitudes. No se aportó documentación adicional en el formulario. No se inventó
esa declaración ni se trasladó la autorización de otra plataforma.

Los once registros `*-rights.json` del paquete incluyen fuente, fecha, huella,
referencias, evidencia, resultado y faltante. Las once evaluaciones se registraron
también como eventos del [historial local](../visual-engine/master-catalog/reviews.json).

Fuentes consultadas:
[GitHub, sección J](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#j-ai-features-training-and-your-data),
[generación de imágenes de Copilot](https://docs.github.com/en/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/image-generation),
[OpenAI Services Agreement, 4.1/4.3/4.4](https://openai.com/policies/services-agreement/).

## Revisión visual de escenas

Los dos PNG de Quedarse 1.1.1 se presentaron y el usuario aprobó ambos expresamente.
La decisión se guardó mediante la ruta real del catálogo y está vinculada a las
huellas de ambos archivos. Se conservaron las versiones anteriores.

El 9 de diciembre de 2026 el usuario aprobó visualmente, de forma individual y
expresa, las seis escenas nuevas (todas 1.0.0): oficina H, oficina V, distancia
adicional H, quedarse V, marcador V y recompensa V. Cada decisión es un evento
`visual/approved` en `reviews.json`, ligado a su huella; originales (SHA-256 comprobado),
IDs y versiones no cambiaron. (Las licencias de esas escenas se verificaron después, el
10/12: ver el informe de cierre.)

## Formatos y aislamiento

El paquete contiene 25 derivados nuevos; no se sobrescribió ningún original:

- Diez PNG de importación con **igualdad exacta de píxeles**, H 1800×1200 y
  V 1080×1920. Máximo base64: 3.393.392 caracteres, menor que 4.300.000.
  Los cuatro verticales antes bloqueados ya caben sin aumentar límites HTTP/SQL.
- Diez JPEG sRGB, calidad 94 y crominancia 4:4:4: H 1440×960 y V 1080×1920.
  Máximo real: 694.463 bytes, menor que 8 MB.
- Cinco WebP H 1800×1200, calidad 94, sin reducir dimensiones.
- Todas las transformaciones conservan SHA de origen/destino y parámetros.
  PSNR mínimo medido de los derivados con pérdida: 42,17 dB. Es un control
  complementario, no una aprobación visual ni una garantía de legibilidad.

La entrega pública convierte solo después de comprobar asociación publicada,
permisos/estados y SHA de los bytes privados. `delivery=blog` entrega WebP
horizontal; `delivery=instagram` entrega JPEG. Sin `delivery` se conserva PNG.
La respuesta sigue `no-store`; una revocación no debe quedar tapada por caché.
No se publica una URL por el solo hecho de existir el archivo local.

Instagram vertical usa `media_type=STORIES`, sin caption ni sticker de enlace.
Horizontal conserva el feed. El blog usa WebP con fallback PNG y enlace ampliable.
Las rutas de medios habituales no pasan por esta conversión.
Facebook conserva su entrega de imagen existente.
YouTube requiere video y TikTok no está implementado: no se habilitan para
estas infografías.

Especificaciones:
[Meta, imágenes y Stories](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media/).

## Cuatro correcciones editoriales locales

Cada carpeta del paquete contiene `articulo-propuesto.md` y
`editorial-revision.json`, con texto completo, evidencias literales y hashes.

| Artículo | Cambio acotado |
| --- | --- |
| Trabajo | Meta completa, alt descriptivo sin cambiar portada, cita correcta de comunicación con compañeros y redacción sin garantía de resultados ni «vos podás» |
| Quedarse | «Tené»/«Recordá» y evidencias específicas de acostarse, distancia y recompensa antes de romper la espera |
| Marcador | Asociación inicial marcador→premio; no confundir marcador con orden de dar la pata; evidencias de definición/clicker y voseo |
| Recompensas | «Una pelotita», voseo, redacción causal prudente y citas específicas de preferencias y repetición de conductas |

Las cuatro propuestas pasan todos los criterios deterministas, con páginas
oficiales recuperadas y citas comprobadas. No se añadieron indicaciones clínicas.
Entrenamiento no se modificó.

**Esto no es una revisión semántica aprobada ni una aprobación veterinaria.**
Las propuestas no copian `vet_review`, `validation_snapshot` ni una asociación
visual vigente; `quality.ready=false`. Deben revisarse y guardarse con el flujo de
revalidación existente, que emite un sello ligado al texto exacto.
Los cinco artículos remotos siguen en `draft` y sus cuerpos coinciden con la
instantánea original comprobada en solo lectura.

Al cambiar cuatro textos y sus fuentes, cambian los hashes editoriales. El paquete
registra hashes anteriores/propuestos. No se reescribieron manifiestos aprobados:
tras aprobar el nuevo texto hay que registrar una asociación/versionado editorial
nuevo con los mismos PNG terminados, verificar su contexto y obtener la aprobación
correspondiente. No es necesario regenerar ilustraciones ni portadas.

## Calendario y canales

Estado remoto observado en solo lectura: 21 posts sociales terminados, ninguno
en borrador, programado o procesando. El lote no está cargado en producción.
El workflow existente conserva `*/15 * * * *`; no se invocó el publicador.
El pulso editorial sigue cada minuto y su elegibilidad de 36 horas no cambió.

La configuración contiene nombres de secretos de Facebook/Instagram y hay éxitos
históricos de ambos canales; esto **no prueba que el token y permisos estén vigentes**.
YouTube tiene antecedentes, pero no admite este material estático.
No se exportaron claves ni hashes de secretos al paquete.

Propuesta, no programación, zona `America/Argentina/Buenos_Aires`:

| Tema | Fecha de 2026 | Feed Facebook + Instagram | Story Instagram |
| --- | --- | --- | --- |
| Trabajo | 14 de diciembre | 18:00 | 18:15 |
| Entrenamiento | 16 de diciembre | 18:00 | 18:15 |
| Quedarse | 18 de diciembre | 18:00 | 18:15 |
| Marcador | 21 de diciembre | 18:00 | 18:15 |
| Recompensas | 23 de diciembre | 18:00 | 18:15 |

Equivalen a 21:00/21:15 UTC. Volver a confirmar que sean futuras antes de activar.
Son cinco campañas y **diez entregas**: el sistema usa un formato por fila social.
El caption es común a ambos canales de feed, porque no existe override por target;
Stories no recibe ese texto. Los enlaces son provisionales hasta publicar el
artículo y actualizar el enlace de la bio.

Los JSON tienen `active=false`, `scheduled_at=null` y solicitudes
`saveAsDraft=true` sin fecha. Son outbox local, **no filas remotas ya importadas**.
La capacidad nueva de borrador remoto mantiene las guardas de publicación:
no puede cargarse hasta que la composición esté elegible y publicada en blog.
La migración 078 deja el borrador atómicamente fuera de la consulta del cron y
deduplica reintentos por composición, formato, caption, canales y estado/fecha.

## Archivos y dependencias

El inventario [production-files.json](../visual-engine/master-catalog/publication-lote5-1.0.2/production-files.json)
separa código del cierre, integración previa requerida, pruebas y entregables
locales. No incluir cambios ajenos del árbol de trabajo ni usar `git add .`.
El catálogo, registros privados y propuestas no deben copiarse a `public/`.

No se cambió ningún manifiesto de dependencias. Se reutilizan `sharp`,
`@supabase/supabase-js`, React y las herramientas existentes.
PGlite/Vitest validan localmente; el chequeo Deno no ejecuta la función.

Variables existentes, sin secretos nuevos:

- API: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (o alias existente
  `SUPABASE_SERVICE_KEY`) y `VITE_SUPABASE_ANON_KEY` para validar sesión.
- Edge: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `PUBLISH_SOCIAL_POSTS_API_KEY`, `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`,
  `META_IG_BUSINESS_ACCOUNT_ID`.
- Opcional ya existente: `META_GRAPH_API_VERSION`, cuyo default no se cambió.
  Confirmar en staging que la versión desplegada siga admitida por Meta.
- No se necesita OpenAI para convertir/publicar imágenes ya terminadas.

Antes de activar, el responsable de Meta debe comprobar cuenta profesional,
vínculo a página, token vigente y permisos/tareas efectivos: entre otros,
`pages_manage_posts`, `pages_read_engagement`, `instagram_basic`,
`instagram_content_publish` y tareas de creación/gestión según la asignación.
El listado de nombres de secretos no sustituye esa comprobación.

## Activación futura: requiere autorización nueva

1. Licencias resueltas (11/11). Falta revisar las cuatro correcciones y la aprobación
   completa de las composiciones. Obtener revalidación factual/semántica y
   sello vigente mediante el flujo existente; no editar flags directamente.
2. Migraciones 077 y 078: **ya aplicadas en producción el 10/12/2026** (ver informe de
   cierre); no reaplicar ni usar `db push` mientras el registro termine en 065.
3. Desplegar la integración API/UI preparada y Edge `publish-social-posts`.
   Mantener todas las entregas del lote inactivas; no cambiar el cron global.
   Probar primero en staging permisos, guardas y formatos sin llamar a publicación.
4. Importar originales y relaciones en orden de dependencia usando las RPC
   administrativas de 077, con sesión admin: registro de versión, upload privado,
   bind de original, relaciones y decisiones respaldadas por la evidencia local.
   Comprobar SHA/dimensiones y no copiar un estado local como aprobación remota.
5. Registrar composiciones con los PNG lossless de importación. Sus SHA difieren
   de los originales aunque los píxeles sean idénticos: adjuntar el manifiesto de
   derivación, conservar originales y solicitar la aprobación de esos registros.
   Obtener contexto editorial vigente (`blog-context`) y no usar el hash viejo
   para los cuatro artículos corregidos.
6. Previsualizar cada H con su artículo, confirmar el vínculo editorial y usar
   `attach-blog`/`publish-blog` solo con autorización de publicación.
   Comprobar directamente PNG, WebP y JPEG servidos, cabeceras, español y logo en
   escritorio/móvil. Este paso en producción no se simuló ni se dio por hecho.
7. Ya elegibles/publicados, cargar las diez solicitudes locales mediante
   `schedule-social`, manteniendo `saveAsDraft=true`; el botón de Admin permite
   hacerlo sin fecha. Releer IDs, estado draft y `scheduled_at=null`, sin duplicados.
8. Solo tras nueva confirmación de fechas, captions, enlaces y permisos Meta,
   programar esos IDs desde Admin. Verificar la siguiente ejecución ordinaria y
   los resultados por target. No usar una llamada al publicador como smoke test.

## Reversión

Antes de activar: no importar/programar el lote. Tras un despliegue autorizado:
volver a la versión anterior de API/UI/Edge y cancelar únicamente los IDs
pendientes de este lote que hayan sido autorizados; no tocar otras colas ni crons.
Conservar 077/078, originales, derivados, decisiones y asociaciones históricas.
No hacer `DROP`, borrar imágenes ni quitar RLS/guardas veterinarias.
Una revocación exige el flujo administrativo correspondiente; `no-store` evita
que el endpoint mantenga una autorización pública obsoleta en caché.

## Validación realizada

- Pruebas dirigidas de derivados, entrega protegida, UI social/blog y endpoints
  administrativos aprobadas; no se ejecutó la suite completa ni las 650 pruebas.
- Integración PGlite 077+078 aprobada: bytes, elegibilidad, borrador con fecha null,
  exclusión del cron, deduplicación y canales restringidos.
  Se corrigió una expectativa para distinguir usos activos de históricos
  huérfanos conservados tras borrar un borrador de prueba.
- Cuatro pruebas UI social aprobadas, incluida carga habitual y borrador sin fecha.
- Dos pruebas nuevas de revisión editorial aprobadas: corrección conceptual,
  invalidación de sellos y rechazo de snapshot cambiado/artículo ajeno.
- Chequeo Deno del publicador aprobado, sin invocarlo.
- `npm run build` completo aprobado, incluido service worker. Se preservaron
  exactamente sitemap, feed y cachés TypeScript preexistentes.
  Persisten advertencias anteriores de Browserslist, chunks y dependencia circular.
- 25 archivos finales decodificados y verificados; diez PNG con igualdad de píxeles.
  JPEG/WebP inspeccionados directamente; diez JPEG cargados en navegador a 390
  y 1440 px, sin imágenes rotas ni desbordamiento horizontal.
- 34 archivos históricos protegidos conservan sus hashes, incluyendo once
  originales. El journal solo añadió decisiones; la aprobación de Quedarse se
  guardó en un evento nuevo y no se alteraron versiones anteriores.

**Bloqueos externos concretos (actualizado 10/12):** revisión de cuatro textos y su contexto
editorial; aprobación completa de las composiciones; comprobación vigente de permisos Meta;
despliegue de API/UI/Edge y, separadamente, publicación/programación.
