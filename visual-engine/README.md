# AiPetFriendly Visual Engine

## Direccion oficial y catalogo maestro

Desde el 2026-12-01 la direccion oficial es **retrato editorial ilustrado
AiPetFriendly 1.0.0**, con el Canelo adulto generado y aprobado como referencia.
La regla es una sola identidad artistica para animales, personas, objetos
y escenarios. No se adopta el SVG artesanal preliminar como estilo oficial.

La especificacion versionada esta en `master-catalog/standard.json`.
`master-catalog/inventory.json` organiza las familias y variantes previstas.
Los registros versionados de propuestas y decisiones completan su estado efectivo;
consultar `loadMasterCatalog()` para distinguir planes, imágenes y recursos elegibles.
La transportadora felina aparece una sola vez.
Las futuras razas se agregan como familias con su morfologia propia; Canelo
es mestizo y no reemplaza una raza.

`master-catalog/sources.json` y los registros de propuestas conservan
procedencia y consentimiento. Los originales PNG se guardan sin modificaciones
en `master-catalog/originals/`, con SHA256, formato, dimensiones y transparencia
documentados.
No se presentan como SVG ni se les aplica automaticamente la licencia de
los anteriores dibujos vectoriales.

El lote 1 conserva el adulto sin regenerarlo y la lamina anterior de
cachorro/senior. Las versiones posteriores se conservan por separado y sus
decisiones individuales se consultan en `master-catalog/reviews.json` mediante
`loadMasterCatalog()`. La aprobacion visual es independiente de la licencia:
ningun recurso se habilita sin ambas verificaciones.

`loadMasterCatalog()` en `master-catalog.mjs` valida el estandar oficial,
relaciones de familia, IDs, estados, procedencia, recortes y hashes originales.
Devuelve metadatos completos heredados por variante y `approvedResources`.
Rechaza estilos/versiones incompatibles y promociones sin revision visual
o licencia documentada. Validar metadatos no certifica por si mismo calidad
anatomica ni que un archivo realmente respete el estilo: exige revision humana.
Un cambio de estilo futuro requiere una decision explicita y modificar
la especificacion y su version autorizada en el validador.

La revision se puede regenerar localmente, sin IA ni conexiones externas:

```powershell
node scripts\review-master-catalog.mjs C:\ruta\revision-lote-1
npx --no-install vitest run visual-engine\master-catalog.test.mjs visual-engine\master-review.test.mjs visual-engine\engine.test.mjs --maxWorkers 1 --pool threads
```

Produce la comparacion de edades, recortes PNG de revision sin reescalado
del original, vista reducida, inventario completo y HTML de solo lectura.
No modifica aprobaciones ni incorpora recursos nuevos automaticamente.
Los siguientes lotes requieren presentacion del alcance/costo y autorizacion
antes de cada generacion externa. No hay reintentos automaticos.

### Revision individual persistente

```powershell
node scripts\serve-master-review.mjs
```

Abrir `http://127.0.0.1:4320`. El servidor escucha solo en loopback y exige
solicitudes del mismo origen para guardar. No es un administrador remoto.
El HTML exportado como archivo sigue siendo una copia de consulta: no simula
guardar aprobaciones en localStorage ni cambia el catalogo desde una vista vieja.

El enlace `Revisar infografías locales` abre la biblioteca en
`http://127.0.0.1:4320/infographics`. Allí se comparan los dos formatos de
cada versión, se consultan sus recursos y se registra una decisión independiente.
Los cambios de revisión se conservan en la versión correspondiente; una pestaña
obsoleta debe recargarse antes de guardar. Ninguna acción publica contenido.
Las propuestas de escenas integradas pendientes se revisan por separado en el
catálogo. El registro estricto de composiciones exige visual y licencia.
El modo explícito `reviewOnly: true` permite registrar propuestas locales con
recursos generados no rechazados aunque estén pendientes. Conserva hashes,
versiones y bloqueos. `reviewInfographic({ scope: 'visual', ... })` registra la
decisión humana sobre los dos PNG exactos, con sus huellas, sin cambiar recursos
ni licencias. Se consulta como `visualApproval`; una aprobación exclusivamente
visual conserva `approval: 'pending'`. La aprobación completa (alcance por
defecto) sigue exigiendo que todos los recursos y dependencias sean elegibles.
No relaja los controles de registro remoto ni publicación.

### Dirección de arte para nuevas infografías

`art-direction.mjs` centraliza las reglas versionadas y los doce criterios de
revisión. `prepareInfographicArtDirection(brief)` construye instrucciones
distintas para horizontal y vertical a partir de un mismo contenido editorial.
El panel local ofrece esta preparación sin generar imágenes. El plan requiere
acción, participantes, relación, miradas, manos y objetos, identidad, foco,
proporciones, luz, profundidad y variación. Para cada formato requiere encuadre,
perspectiva, distribución y espacio de texto; admite instrucciones adicionales
generales y por formato. El registro local y el servicio remoto exigen el plan y
guardan las instrucciones con la versión.

La aprobación exige confirmar individualmente los doce criterios para ambos
formatos; se registran junto con la decisión. Pedir ajustes o rechazar no exige
confirmar criterios aprobados. Los PNG, recursos, licencias y versiones
anteriores no se modifican.

`requestInfographicScene(brief, format, { reviewRequest, generateScene })` es
el punto de integración para un futuro proveedor: prepara el contrato, entrega
el mismo objeto inmutable a la revisión y, solo si esta devuelve
`{ approved: true, evidence: '...' }`, al callback del proveedor. El contrato
incluye el estándar y los datos específicos de la escena y del formato. El
estándar tiene prioridad: si hay contradicciones, deben corregirse antes de
generar. `reviewRequest` debe comprobarlo; el motor no determina por sí mismo
si el texto libre es contradictorio. Se solicita un formato por llamada y no
hay reintentos automáticos.

`scene-generation.mjs` conecta ese contrato con el proveedor OpenAI ya usado por
el proyecto (`AI_API_KEY`, `AI_BASE_URL`, `BLOG_IMAGE_MODEL` o `AI_IMAGE_MODEL`).
El modelo predeterminado es `gpt-image-2.6-sunburst`, orientado a edición y
composición detalladas. `gpt-image-2.6-flare` es la alternativa vigente
documentada para iteración rápida; no se selecciona ni se usa como fallback.
La precedencia existente se conserva: `BLOG_IMAGE_MODEL`, `AI_IMAGE_MODEL` y,
si ninguna está definida, el predeterminado. Un valor explícito de la familia
retirada `gpt-image-1` se rechaza localmente, sin sustituirlo ni llamar a la API.
No se modifican las variables ni los generadores habituales del blog.

Usa `POST https://api.openai.com/v1/images/edits` para enviar las referencias
elegibles y sus versiones junto con el prompt, una sola imagen de salida por
solicitud y sin reintentos. Solo acepta el endpoint oficial de OpenAI por HTTPS.
Verifica huellas y aprobaciones antes y
después de la solicitud, conserva el resultado en un archivo de recuperación
creado sin sobrescritura y lo importa como propuesta visual y de licencia
pendientes. La licencia de las referencias no se transfiere al resultado.

#### Contrato HTTP verificado documentalmente (9 de diciembre de 2026)

Se mantiene `multipart/form-data`: `fetch` calcula el `Content-Type` y su
boundary; el adaptador no fija ese encabezado manualmente.

| Campo enviado | Valor y restricciones documentadas |
| --- | --- |
| `model` | `gpt-image-2.6-sunburst`, listado para edición en Image API. |
| `prompt` | Texto del contrato de dirección de arte completo, instrucciones del formato y referencias ordenadas; máximo documentado de 32 000 caracteres. |
| `image[]` (repetido) | Binarios PNG de cada recorte aprobado, MIME `image/png`, nombres `referencia-1.png`, `referencia-2.png`, `referencia-3.png` para el plan de tres referencias. No se envían rutas locales ni se sobrescriben originales. |
| `n` | `1`; el endpoint admite de 1 a 10 imágenes de salida. |
| `size` | `1536x1024` horizontal o `1024x1536` vertical; tamaños estándar admitidos. |
| `quality` | `low`, admitido; se conserva el valor de la prueba controlada anterior. |
| `output_format` | `png`, admitido; se espera `data[0].b64_json` y se validan formato y dimensiones. |

El endpoint admite entre 1 y 16 referencias para GPT Image: tres referencias
entran en ese límite. La guía oficial muestra el multipart con varios
`image[]`; no confundirlo con la variante JSON, que usa `images` con
`image_url`/`file_id`. La referencia del SDK admite PNG/JPEG/WebP menores de
50 MB por archivo. Su enumeración en la descripción de ese límite todavía no
menciona 2.6 expresamente, aunque el mismo endpoint sí lista ambos modelos
2.6 y documenta el límite general de 16. Las pruebas locales comprueban PNG y
menos de 50 MB en cada una de las tres referencias; el límite específico de
archivos por modelo no se ha contrastado contra la API.

No se envía `input_fidelity`: la documentación solo lo habilita para modelos
1.x retirados y no documenta su uso con 2.6. Tampoco se envían `response_format`
(no admitido para GPT Image), `output_compression` (solo JPEG/WebP), máscaras,
markup ni opciones de streaming. `complexity` se omite: para 2.6 la guía indica
`high` por defecto; no se cambia `quality` para intentar mejorar composición.
La identidad de Canelo se comunica mediante las referencias originales y el
prompt; su fidelidad, anatomía e integración siguen requiriendo revisión humana.

Fuentes oficiales:
[Sunburst 2.6](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst),
[Flare 2.6](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare),
[endpoint de edición](https://developers.openai.com/api/reference/resources/images/methods/edit),
[contrato de archivos del SDK](https://developers.openai.com/api/reference/python/resources/images/methods/edit/index.md)
y [guía de referencias y multipart](https://developers.openai.com/api/docs/guides/image-generation#edit-images).

La edición vertical de entrenamiento del 9 de diciembre y las seis solicitudes
autorizadas del lote de cinco devolvieron HTTP 200 con este modelo. Los registros
de cada solicitud están en `master-catalog/generation-runs/`; esto verifica esas
ejecuciones, no garantiza cuotas futuras ni aprueba visuales o licencias.
El 400 `invalid_value` anterior perdió su mensaje
y parámetro: no se puede atribuir su causa exacta al modelo ni a otro campo.

Prueba local, con proveedor simulado y `fetch` global bloqueado:

```powershell
npx vitest run visual-engine\scene-generation.test.mjs
```

Comprueba ambos formatos, modelo predeterminado y explícito, serialización
multipart sin red, bytes/nombres/MIME/orden de las tres referencias, prompt
revisado, errores sanitizados y propuestas pendientes en un catálogo temporal.
No modifica el catálogo real ni constituye una generación exitosa.

Para uso local, preparar un JSON con `resourceId` ya planificado, `version`,
`format`, `brief`, `references` (ID, versión y rol), `consent` y una ruta nueva
`recoveryFile`; después ejecutar:

```powershell
node scripts\generate-master-scene.mjs C:\ruta\plan.json
```

El comando muestra el prompt completo y requiere que el administrador revise
su contenido y confirme `APROBAR` antes de una llamada que puede consumir
créditos. No guarda claves, no publica y no reintenta. Si falla el registro
después de recibir la imagen, el archivo de recuperación se conserva.
Si el proveedor devuelve un error, se muestra el estado HTTP y, cuando estén
disponibles, el código, parámetro, mensaje e identificador de solicitud, sin
exponer la clave. El antiguo predeterminado `gpt-image-1.5` fue retirado por
OpenAI el 1 de diciembre de 2026. Si una variable local todavía lo selecciona,
debe actualizarse explícitamente antes de una futura prueba autorizada.
Esa prueba requiere autorización nueva para una sola solicitud y revisión del
plan; ningún resultado se aprueba visualmente ni obtiene licencia por generarse.
La plantilla de montaje existente sigue siendo independiente y no genera
escenas integradas. Los metadatos y casillas tampoco detectan
automáticamente anatomía, miradas, iluminación o composición: se requiere
revisión visual humana de las imágenes finales. El compositor de montaje
anterior no produce escenas integradas y no dispone aún de un plan de dirección
de arte; el script `create-master-infographics.mjs` se detiene antes de escribir.
El compositor integrado de este lote se describe a continuación; sus validaciones
técnicas tampoco sustituyen esa evaluación visual.

### Lote integrado de cinco infografías · 1.1.0

El [catálogo de revisión de solo lectura](master-catalog/revision-lote5-1.1.0.html)
presenta las diez imágenes, sus artículos y los recursos utilizados, sin necesitar
un servidor. Los estados de esa página son una instantánea; para guardar decisiones
usar el servidor local con el código actual. No usar una instancia antigua para
aprobar bajo reglas anteriores.

La [revisión posterior del lote](master-catalog/revision-lote5-aprobaciones-y-correccion-1.1.1.html)
refleja ocho PNG aprobados visualmente por el usuario: Trabajo, Entrenamiento,
Marcador y Recompensas, horizontal y vertical `1.1.0`. Sus decisiones locales
incluyen las huellas de ambos formatos; no aprueban escenas ni licencias.
Quedarse tiene una nueva versión `1.1.1`, pendiente en ambos formatos, con
«Aprender a quedarse quieto» y «Pedile que se acueste». Solo se recompusieron
esos textos: el primer encabezado horizontal ocupa dos líneas sin reducir la
letra ni mover las escenas, los otros pasos o el detalle. Las diez imágenes y
los manifiestos `1.1.0` permanecen intactos.

| Tema | Horizontal · 1800x1200 | Vertical · 1080x1920 |
| --- | --- | --- |
| Trabajo | [PNG](master-catalog/infographics/infographic-perro-en-el-trabajo/1.1.0/horizontal.png) | [PNG](master-catalog/infographics/infographic-perro-en-el-trabajo/1.1.0/vertical.png) |
| Entrenamiento | [PNG](master-catalog/infographics/infographic-como-entrenar-a-tu-perro/1.1.0/horizontal.png) | [PNG](master-catalog/infographics/infographic-como-entrenar-a-tu-perro/1.1.0/vertical.png) |
| Quedarse | [PNG](master-catalog/infographics/infographic-aprender-a-quedarse/1.1.0/horizontal.png) | [PNG](master-catalog/infographics/infographic-aprender-a-quedarse/1.1.0/vertical.png) |
| Marcador | [PNG](master-catalog/infographics/infographic-introducir-un-marcador/1.1.0/horizontal.png) | [PNG](master-catalog/infographics/infographic-introducir-un-marcador/1.1.0/vertical.png) |
| Recompensas | [PNG](master-catalog/infographics/infographic-entrenamiento-positivo/1.1.0/horizontal.png) | [PNG](master-catalog/infographics/infographic-entrenamiento-positivo/1.1.0/vertical.png) |

`infographic-batch.mjs` centraliza textos existentes, asociación de artículos,
recursos y planes propios de ambos formatos. El montaje histórico reutiliza esa
lista editorial, pero sigue sin generar escenas. `scene-infographic.mjs` compone
ilustraciones completas con `contain`, sin pegar personajes individuales ni
deformar/cortar originales. Convierte el texto a curvas con la fuente empaquetada,
verifica el logo y exige cuerpo equivalente a un mínimo de 14 px a 390 px de ancho.
La comprobación de anatomía, miradas, integración y fidelidad sigue siendo humana.

Se reutilizaron cinco escenas con aprobación visual existente: entrenamiento
horizontal y vertical, espera cercana, marcador horizontal y recompensa horizontal.
La aprobación de `scene-training-interaction-vertical-20261209@1.0.0` permanece
intacta. Se generaron solamente seis faltantes: oficina H/V, espera distante H,
espera con progresión V, marcador V y recompensa V. Seis llamadas, una salida
por llamada, sin reintentos, `gpt-image-2.6-sunburst`, dirección de arte 1.1.0.
Marcador/recompensa suman a las tres referencias de identidad una cuarta del objeto
aprobado. Los resultados nuevos conservan visual y licencia pendientes.

Cuatro registros iniciales fallaron localmente por consumir el cuerpo HTTP al
guardar su respuesta. Se recuperaron los PNG de las respuestas HTTP 200 ya
conservadas, **sin nuevas solicitudes**. Los errores iniciales no se borraron;
`recuperacion-local.json` documenta su resultado, hash y solicitud de origen.
La conservación de respuestas se corrigió y tiene una regresión local.

```powershell
# Solo preparación; no genera imágenes.
node scripts\generate-infographic-batch.mjs --preflight
# Solo composición local a partir de escenas existentes y una instantánea intacta.
node scripts\compose-infographic-batch.mjs <instantanea> <salida-nueva>
node scripts\serve-master-review.mjs 4348
```

`--generate` queda reservado a autorización expresa: usa un marcador por escena
para impedir reintentos. No debe ejecutarse para repetir este lote.
`--recover` registra únicamente bytes ya recibidos; no realiza llamadas.
Las composiciones y el catálogo exportado se crean sin sobrescritura; para cambios
posteriores, incrementar la versión y conservar las anteriores.

**Actualización del cierre local:** las diez composiciones vigentes tienen
aprobación visual humana, incluido Quedarse `1.1.1`. Cuatro escenas Copilot tienen
verificación documental de derechos; siete escenas API siguen pendientes.
Los [25 derivados trazables y cinco campañas inactivas](master-catalog/publication-lote5-1.0.0/index.html)
resuelven importación lossless, WebP para blog y JPEG feed/Stories de Instagram.
El publicador preparado admite Stories exclusivamente para estas infografías.
La migración local `078` añade borradores atómicos y deduplicación sobre `077`.
Las cuatro revisiones editoriales propuestas están guardadas y requieren
revalidación semántica y nueva asociación por hash, sin regenerar las imágenes.
El [informe vigente](../docs/visual-engine-production-readiness.md) contiene
archivos, permisos, calendario propuesto, activación y reversión. Nada fue activado.

**Registro del cierre anterior, conservado como antecedente:**
listo para revisión local, no para activar publicación.
Faltan seis aprobaciones visuales independientes de escenas, la revisión H/V de
Quedarse `1.1.1`, las once verificaciones de licencia y la aprobación completa
con recursos elegibles. Las cuatro composiciones restantes ya tienen aprobación
exclusivamente visual H/V. Cuatro artículos conservan advertencias
editoriales anteriores. Los manifiestos incluyen `blogPostId`, hash editorial de
la instantánea, versiones, huellas y usos previstos; no sustituyen la revalidación
del contexto remoto antes de asociar el gráfico.
Además, cuatro PNG verticales superan el límite actual de importación base64:
Trabajo, Entrenamiento, Quedarse y Recompensas. No se alteraron para forzarlos
a entrar. Su transferencia íntegra requiere resolver ese límite antes de activar.

El publicador actual de Instagram recibe la URL PNG como imagen de feed:
la documentación oficial exige JPEG y relación entre 4:5 y 1.91:1.
El vertical 9:16 necesita entrega Stories (`media_type=STORIES`), que aún no
implementa ese flujo. No se afirma que estos PNG estén listos para Instagram;
se debe preparar una entrega derivada compatible sin sobrescribirlos ni alterar
los procesos normales de imágenes. Referencia:
[Meta · especificaciones de imágenes y Stories](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media).

La activación, calendario verificado y reversión están detallados en
[el procedimiento editorial](../docs/blog-generation-pipeline.md#cierre-local-del-lote-de-cinco-infografias).

Cada recurso generado tiene cuatro estados visuales independientes:
`pending` (pendiente de revision), `approved`, `adjustments` (requiere ajustes)
y `rejected`. Los planificados sin imagen no pueden aprobarse.
Cada tarjeta muestra imagen completa, referencia, ID, version, caracteristicas,
observaciones, versiones anteriores e historial. No existe aprobacion por lote.

Las decisiones se guardan en `master-catalog/reviews.json` como eventos,
sin borrar decisiones anteriores. Se vinculan a ID, version, huella del original,
recorte, metadatos y estandar. Un contador evita sobreescribir silenciosamente
otra decision desde una pestaña vieja. Un bloqueo de escritura evita conflictos
entre procesos; la escritura del historial usa un archivo temporal y renombrado.
Si el proceso se interrumpe y deja `.review-lock`, confirmar primero que no hay
otro escritor activo antes de retirar ese directorio vacio.
Las decisiones de huellas obsoletas quedan conservadas pero no se aplican.
No se ejecutan generaciones ni se conceden permisos de costo desde este panel.

La licencia tiene su propia revision por recurso/version:
`pending-verification`, `verified` o `rejected`. Verificar requiere identificar
las condiciones y registrar evidencia. La aprobacion visual no verifica una
licencia ni una licencia verificada aprueba el dibujo.
`loadMasterCatalog().approvedResources` incluye exclusivamente la version
actual que supera ambas condiciones; `eligible` indica lo mismo.
Rechazar o pedir ajustes revoca su habilitacion. El servidor no publica ni
conecta esos recursos con modulos productivos: quedan disponibles mediante
el catalogo local para integraciones futuras autorizadas.

Las observaciones y decisiones anteriores de cachorro y senior permanecen
asociadas a sus respectivas versiones. Ninguna observacion autoriza un gasto
externo. El inventario base `inventory.json` define al adulto del gato gris
atigrado como referencia maestra para gatito y senior. La version efectiva se
obtiene aplicando las propuestas y decisiones con `loadMasterCatalog()`.

### Propuesta de generación: gato atigrado adulto

Ficha: `char-cat-tabby-adult`, familia `char-cat-tabby`, etapa adulta,
estándar `aipf-editorial-portrait@1.0.0`. La versión `1.0.0` fue entregada
y aprobada visualmente por el administrador el 2026-12-01. Su PNG original
de 1024 × 1536 se conserva en `master-catalog/originals/` y su huella SHA-256
figura en el registro de propuesta y en la observación de aprobación. La
licencia está pendiente de verificar y el recurso no está habilitado para
producción. El adulto es referencia de identidad para gatito y senior.

El 2026-12-02 se recibieron los originales PNG de gatito y senior, ambos de
1024 × 1536. Se registraron como propuestas `1.0.0` pendientes de revisión
individual, sin atribuirles aprobaciones nuevas. Los registros de propuesta
conservan sus SHA-256 y observaciones de comparación con el adulto; el
historial registra la recepción pendiente. La herramienta y las condiciones
de su generación anterior no están verificadas.

Las tres etapas pertenecen a `char-cat-tabby` y usan
`char-cat-tabby-adult` como referencia maestra. Todas las licencias siguen en
`pending-verification` y `eligible` es `false`. El panel incluye una vista
conjunta de las tres etapas, sus versiones, estados y observaciones, además
de las tarjetas para decidir individualmente. No hay aprobación por familia
ni habilitación productiva por similitud visual.

Prompt de preparación registrado antes de recibir el archivo:

> Crear una única ilustración editorial de cuerpo completo de un gato adulto
> de pelo corto gris, con rayas atigradas oscuras y bien definidas, pecho y
> hocico ligeramente claros y ojos verdes naturales. Expresión tranquila y
> amigable; anatomía felina natural y proporciones realistas. Sin collar,
> chapita ni accesorios. Representarlo sentado en una pose orgánica, sobre
> fondo neutro cálido, con iluminación suave, sombras naturales y pelaje
> detallado. Usar la referencia visual aprobada de Canelo adulto únicamente
> como patrón de calidad, acabado editorial y lenguaje artístico, sin copiar
> sus rasgos caninos. Un solo gato, sin texto, marcos ni composiciones múltiples.

El administrador entregó el original y un enlace de ChatGPT; la fecha y las
condiciones de su generación anterior no fueron verificadas en esta sesión.
El prompt preparado no demuestra por sí mismo cómo se produjo el archivo ni
qué imágenes se usaron como referencia. Las futuras generaciones requieren
informar el alcance y el costo disponible, y solicitar autorización expresa;
no se realizan reintentos automáticos.

### Registrar una propuesta posterior

Cuando el administrador solicite ajustes y exista un nuevo original producido
con autorizacion, importar solo ese recurso:

```powershell
node scripts\import-master-proposal.mjs char-dog-canelo-puppy C:\ruta\propuesta.json C:\ruta\original.png
```

`propuesta.json` declara una version mayor, pose, expresion, perspectiva,
iluminacion, recorte, advertencias y procedencia. Ejemplo estructural:

```json
{
  "version": "1.1.0",
  "pose": "seated",
  "expression": "curious",
  "perspective": "front-three-quarter",
  "lighting": "soft-upper-left",
  "crop": { "left": 0, "top": 0, "width": 1000, "height": 1000 },
  "warnings": [],
  "source": {
    "origin": "generated-image",
    "tool": "Herramienta realmente utilizada",
    "consent": "Referencia a la autorizacion expresa de costo de esa propuesta",
    "referenceSourceIds": ["source-canelo-adult-1"]
  }
}
```

Es un formato de importacion, no una autorizacion ni una llamada a IA.
Los valores deben corresponder al archivo real y a una autorizacion existente.
El importador calcula hash/dimensiones y conserva el PNG original sin convertirlo.
Rechaza reemplazar un recurso aprobado o pendiente sin solicitud de ajustes.
Para una variante planificada permite la primera propuesta; eso tampoco genera
ni autoriza gastos. No inicia los siguientes lotes automaticamente.

El original y registro nuevos se guardan con creacion exclusiva en
`originals/` y `proposals/`; nunca se sobrescribe una version existente.
La vista anterior y sus decisiones siguen accesibles en `previousVersions`.
La nueva version comienza pendiente visual y de licencia; no hereda aprobaciones.
Al recargar el panel aparece la comparacion y se espera una decision nueva.
La primera implementacion importa PNG, no promete soporte de SVG originales
ni eliminacion automatica de fondos.

El compositor SVG experimental descrito abajo se conserva para no destruir
antecedentes, pero **no consume el catalogo maestro ni habilita publicaciones**.
Sus 14 SVG son incompatibles con la coleccion oficial y no se promueven.
La futura integracion con formatos y modulos se realizara por separado,
despues de aprobar los originales; no se ha conectado este catalogo a blog,
guias, redes o produccion.

## Prototipo anterior (antecedente no oficial)

Motor local Node independiente de React, Supabase y del pipeline editorial.
Esta primera entrega permite comparar dos composiciones de entrenamiento:
infografia de 1080 x 2280 y publicacion cuadrada de 1080 x 1080.
Exporta PNG, WebP sin perdida y SVG autocontenido. No publica contenido.

## Organizacion

```text
visual-engine/
  index.mjs                 Entrada publica y huella reproducible
  index.d.mts               Tipos de la entrada ESM
  contracts.d.ts            Solicitud, recursos, composicion y resultado
  brand.mjs                 Paleta, estilo y firma del logo oficial
  typography.mjs            Fuente local, medicion y letras como paths
  catalog.mjs               Validacion y seleccion deterministica
  compose.mjs               Escenas y nodos independientes del render
  render.mjs                Composicion SVG y rasterizacion Sharp
  quality.mjs               Respaldo literal, limites, contraste y colisiones
  adapters/blog.mjs         Adaptador explicito, sin consultas ni publicacion
  assets/fonts/             Baloo2 y licencia OFL
  catalog/
    index.json              Metadatos versionados
    characters.json         Identidades maestras y relaciones con variantes
    LICENSE.txt             Procedencia y condiciones de uso
    assets/                 Originales SVG editables
      dog-attentive.svg
      dog-resting.svg
      trainer.svg
      reward-pouch.svg
      ball.svg
      routine-notebook.svg
      home-nook.svg
      canelo-seated.svg
      canelo-standing.svg
      canelo-resting.svg
      vera-kneeling.svg
      training-pouch.svg
      training-ball.svg
      training-notebook.svg
  engine.test.mjs            Pruebas especificas
```

Se conservan intactos los siete originales. Las siete nuevas propuestas
coexisten con ellos: no se reemplazan archivos ni se aprueban automaticamente.

Recursos de la primera entrega:

| ID | Version | Recurso |
|---|---|---|
| `aipf.dog.attentive` | 1.0.0 | Perro atento |
| `aipf.dog.resting` | 1.0.0 | Perro descansando |
| `aipf.person.trainer` | 1.0.0 | Persona entrenando |
| `aipf.object.reward-pouch` | 1.0.0 | Bolsa de recompensas |
| `aipf.object.ball` | 1.0.0 | Pelota |
| `aipf.object.routine-notebook` | 1.0.0 | Cuaderno de rutina |
| `aipf.scene.home-nook` | 1.0.0 | Rincon del hogar |

Cada registro identifica categoria, etiquetas, temas, especies, variantes,
estilo, colores, dimensiones, viewBox, punto de apoyo, perspectiva, iluminacion,
reflejo permitido, archivo, procedencia, licencia, fecha, version y estado.
No se aceptan recursos sin licencia, IDs repetidos ni SVG identicos.
Los SVG no contienen texto, enlaces externos, scripts ni fuentes.
Las categorias de gatos y cuidados quedan previstas; no contienen dibujos
inventados para aparentar una biblioteca mayor.

## Personajes maestros: propuesta 0.2

`characters.json` identifica dos personajes propuestos:

- `aipf.character.canelo @ 1.0.0`: perro mestizo con orejas castanas, franja
  marfil en la frente, hocico/pecho marfil, ojos avellana y collar verde con medalla
  ocre. Maestro: `aipf.dog.canelo.seated`. Variantes `aipf.dog.canelo.standing`
  y `aipf.dog.canelo.resting`. Expresiones atento y relajado; perspectiva tres cuartos.
- `aipf.character.vera @ 1.0.0`: entrenadora con cabello recogido y hebilla ocre,
  ropa salvia/verde profundo y zapatillas marfil. Maestro y primera pose:
  `aipf.person.vera.kneeling`.

Los nombres son internos y propuestos, no decisiones definitivas de marca.
Tambien se proponen `aipf.object.training-pouch`, `aipf.object.training-ball`
y `aipf.object.training-notebook`, con contornos y sombras por planos.
Todo permanece `pending`, incluyendo los maestros.
Son SVG originales dibujados por curvas; no se ha usado una herramienta
generativa externa ni se ha trazado la imagen de referencia.

Cada maestro registra silueta, proporciones, rasgos, paleta, contorno,
iluminacion, accesorios persistentes, recurso principal y variantes.
Cada variante referencia ID/version del maestro y declara pose/expresion;
la perspectiva figura en sus metadatos. Los SVG sentado/parado comparten
exactamente la geometria facial, no solo el nombre. La pose relajada conserva
las marcas y anatomia facial, con ojos cerrados y boca relajada.

El cargador valida relaciones bidireccionales, version, paleta, presencia de
colores en el SVG, estilo, especie, accesorios e iluminacion. Esto no sustituye
la revision humana de anatomia y coherencia artistica.
La misma estructura admite gatos, pero no se agregaron personajes felinos
ni poses que no fueron dibujadas.

Un rol puede requerir, por ejemplo:

```js
{
  role: 'dog',
  tags: ['dog', 'attentive'],
  character: {
    id: 'aipf.character.canelo',
    version: '1.0.0',
    pose: 'seated',
    expression: 'attentive',
    perspective: 'three-quarter'
  }
}
```

Los roles `dog` y `rest` deben requerir el mismo maestro/version. Si falta una
pose, expresion, perspectiva o accesorio solicitado, el resultado es
`needs-assets`, con el requisito faltante y una propuesta de variante para
revision. No usa otro perro, no fabrica variantes ni cobra llamadas.
Caminar, correr y jugar todavia requieren nuevas propuestas.

Seleccionar un personaje exige que maestro y variante esten aprobados
(o ambos habilitados para preview pendiente). Un maestro archivado nunca se usa.
Agregar variantes no cambia las solicitudes anteriores: se seleccionan solo
mediante una identidad explicita o un recurso preferido.
No se reflejan estos personajes porque sus marcas son asimetricas.

## Interfaz

Importar `generateVisual` de `index.mjs` y enviar un `VisualRequest` descrito
en `contracts.d.ts`. Recibe tema, titulo, contenido, ideas, especie, formato,
dimensiones, estilo, roles/etiquetas, preferencias y restricciones.

El resultado es una union:

- `needs-assets`: roles sin coincidencia aprobada; no crea ni compra recursos.
- `rendered`: bytes, SVG, composicion editable, maestros y recursos con ID/version/SHA256,
  huella reproducible y controles de calidad. La aprobacion visual sigue pendiente.

Por defecto solo se seleccionan recursos `approved`.
La opcion explicita `{ previewPending: true }` permite evaluar propuestas;
nunca habilita recursos archivados y deja una advertencia en el resultado.
El cuerpo de la solicitud no puede habilitar este permiso.

La seleccion prioriza coincidencias existentes y preferencias compatibles.
Los roles faltantes se informan para revisar combinaciones antes de proponer
recursos nuevos. La primera version no genera propuestas por IA ni cobra llamadas.

El compositor devuelve nodos separados de texto, recursos y fondos; controla
posicion, escala proporcional, orden de capas y reflejos autorizados.
Las superposiciones entre ilustraciones requieren un grupo de escena explicito.
Perspectiva e iluminacion estan dibujadas y descritas por recurso: no se simula
un editor 3D ni recoloreado arbitrario.

## Limites deliberados

Esta entrega implementa dos composiciones, no un generador universal de temas:
vertical con cinco ideas y cuadrada con una idea. Ambas usan los mismos siete
roles de entrenamiento. Otros tamanos, cantidades y composiciones fallan
explicitamente, sin recortar contenido ni deformar imagenes.

El motor comprueba que cada extracto sea literal del contenido recibido.
No verifica de nuevo las fuentes ni certifica afirmaciones veterinarias;
el adaptador exige la validacion editorial existente y preserva sus fuentes.
No reescribe titulos ni textos: si no entran, pide ajustarlos.

No hay DB, servicio, administrador remoto, cache compartida ni llamadas externas.
La huella incluye solicitud, composicion, identidades maestras y versiones y hashes de recursos/fuente.
El driver reutiliza archivos identicos y rechaza sobrescribir versiones diferentes.
Cambiar un SVG requiere aumentar su version y nueva revision.
Cambiar reglas de composicion/render requiere aumentar la version correspondiente.

## Fuentes y marca

Baloo2 se incorpora localmente con licencia OFL. `opentype.js` transforma las
letras en paths antes de rasterizar: no depende de Fontconfig, fuentes del sistema
ni conexiones externas. Se normaliza NFC y se rechazan glifos ausentes/U+FFFD.
El logo oficial se verifica por SHA256 y mantiene su proporcion.

El generador anterior reutiliza unicamente tipografia y paleta del nucleo:
no se habilita este nuevo arte en las publicaciones existentes.
La copia anterior de la fuente se conserva porque las portadas aun la utilizan.

## Demostracion y revision

```powershell
node scripts\render-visual-engine-demo.mjs --snapshot C:\ruta\drafts-original.json --baseline C:\ruta\anterior.png --out C:\ruta\demostracion
```

Usa el borrador local existente de entrenamiento; no consulta ni modifica Supabase.
Conserva el registro original y el PNG anterior, genera ambas piezas y sus
versiones de 390 px, evidencia JSON, vistas de los recursos y `index.html`.
En modo inicial comprueba igualdad exacta de IDs, versiones y hashes entre las dos piezas.
No cambia decisiones ya guardadas al regenerar la vista.

Para comparar la propuesta de personajes con ambas imagenes de la primera entrega:

```powershell
node scripts\render-visual-engine-demo.mjs --characters --snapshot C:\ruta\drafts-original.json --baseline C:\ruta\vertical-previa.png --square-baseline C:\ruta\cuadrada-previa.png --out C:\ruta\personajes-v2
```

Este modo mantiene intactos los nodos de texto y la composicion. Usa Canelo
sentado en la vertical y parado en redes, conservando el mismo maestro/version;
comparte otros seis SVG con IDs/versiones/hashes identicos. Genera tambien
`personajes.png`/`personajes.svg` para evaluar los dibujos a mayor tamano.
Los JSON de evidencia incluyen las identidades maestras.
Las decisiones sobre variantes se vinculan al SVG, sus metadatos y su maestro.

Abrir `index.html` para comparar o, para persistir decisiones en disco:

```powershell
node scripts\serve-infographic-review.mjs C:\ruta\demostracion 4319
```

El servidor escucha solo en loopback. El panel permite aprobar/rechazar cada
pieza y cada recurso, o solicitar ajustes con un detalle. Las decisiones se
vinculan a hashes; una version nueva debe revisarse nuevamente.
En modo archivo se guardan en localStorage y pueden exportarse.

**Aprobar en el panel no promueve el catalogo ni publica nada.** Tras la
aprobacion humana se revisaran los cambios de estado/version en Git mediante
un cambio separado autorizado.

Blog dispone de un adaptador opt-in, no conectado al pipeline.
Guias y redes futuras podran enviar el mismo contrato al nucleo;
sus modulos y publicaciones reales no se modifican en esta entrega.

## Otros archivos de esta entrega

- Nuevo: `scripts/render-visual-engine-demo.mjs`, genera demostraciones y evidencias.
- Ampliado: `scripts/serve-infographic-review.mjs`, revision local de recursos,
  filtro de ajustes y solicitudes con detalle, sin promover el catalogo.
- Reutilizado: `api/cron/_blog-infographic.js`, delega tipografia y marca sin
  cambiar la seleccion editorial ni activar el nuevo compositor.
- Reutilizado: `api/cron/_blog-infographic-editorial.js`, importa la misma paleta.

No se modificaron manifests ni se instalaron dependencias.
Los cambios editoriales/frontend previos del arbol de trabajo no forman parte
de esta integracion del motor.

## Validacion acotada

```powershell
npx --no-install vitest run visual-engine\engine.test.mjs scripts\blog-infographic-text.test.mjs scripts\blog-infographic-editorial.test.mjs --maxWorkers 1 --pool threads
```

Incluye seleccion y revision obligatoria, reutilizacion, proporciones,
contraste, colisiones, desbordes, glifos espanoles, logo pixel a pixel,
exportacion y decisiones locales. La revision humana del PNG completo y de la
vista movil sigue siendo necesaria: estos controles no certifican calidad
artistica, ortografia contextual ni ubicaciones semanticas.
