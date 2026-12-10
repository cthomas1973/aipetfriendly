export const BATCH_VERSION = '1.1.0';
export const SCENE_VERSION = '1.0.0';
export const BATCH_ID = 'lote5-20261209';

export const articles = [
  { articleId: '3e081ee9-0c40-4ddf-ad26-6bfdc8b1383c', id: 'infographic-perro-en-el-trabajo',
    name: 'Consejos para llevar a tu perro al trabajo sin complicaciones', title: 'Tu perro en el trabajo',
    subtitle: 'Prepará una jornada tranquila para todos.', scene: 'scene-office-default', dog: 'char-dog-canelo-adult-walking',
    steps: [['Practicá en casa', 'Rutinas simples y calma.'], ['Prepará el viaje', 'Probá el recorrido de a poco.'],
      ['Armá su espacio', 'Agua, descanso y seguridad.']] },
  { articleId: '03a563e3-8ace-4c08-8574-0ee00daeae77', id: 'infographic-como-entrenar-a-tu-perro',
    name: 'Cómo entrenar a tu perro: claves para una convivencia armoniosa', title: 'Entrená con paciencia',
    subtitle: 'Aprender juntos fortalece el vínculo.', scene: 'scene-living-room-default',
    steps: [['Elegí una señal', 'Empezá con algo sencillo.'], ['Premiá el logro', 'Recompensá al instante.'],
      ['Practicá a diario', 'Sesiones cortas y amables.']] },
  { articleId: 'f0c1b058-5f76-47d2-87ca-e6e9345aaef6', id: 'infographic-aprender-a-quedarse',
    name: 'Cómo enseñar a tu perro a quedarse quieto: pasos prácticos', title: 'Aprender a quedarse quieto',
    subtitle: 'Avanzá de a poco, sin apurarlo.', scene: 'scene-living-room-default', dog: 'char-dog-canelo-adult-resting',
    steps: [['Pedile que se acueste', 'Elegí un lugar tranquilo.'], ['Decí «quedate»', 'Esperá un instante y premiá.'],
      ['Sumá distancia', 'Un paso atrás y volvé a premiar.']] },
  { articleId: 'f76b5b42-df8d-4b4d-9129-68c6f99fdc2d', id: 'infographic-introducir-un-marcador',
    name: 'Cómo introducir un marcador en el entrenamiento de tu perro', title: 'Introducí un marcador',
    subtitle: 'Una señal clara para decirle: ¡bien!', scene: 'scene-living-room-default', object: 'obj-clicker-default',
    steps: [['Elegí una señal', 'Una palabra o un clic.'], ['Marcá el logro', 'Justo cuando hace lo pedido.'],
      ['Dale su premio', 'Después, dale un premio.']] },
  { articleId: '102cccfb-8abe-483c-951d-7a2a496da638', id: 'infographic-entrenamiento-positivo',
    name: 'Entrenamiento positivo: cómo recompensar a tu perro con éxito', title: 'Premiá lo que aprende',
    subtitle: 'Entrenamiento positivo, paso a paso.', scene: 'scene-living-room-default', object: 'obj-treats-default',
    steps: [['Elegí su premio', 'Comida, juego o atención.'], ['Observá el logro', 'Buscá una acción sencilla.'],
      ['Premiá el logro', 'Dáselo enseguida.']] },
];

const canelo = { id: 'char-dog-canelo-adult-looking-up', version: SCENE_VERSION, role: 'identidad de Canelo adulto, pelaje canela y blanco, collar verde y medalla dorada' };
const person = { id: 'char-human-trainer-young-adult', version: SCENE_VERSION, role: 'identidad de la cuidadora, cabello castaño recogido, suéter oliva y pantalón beige' };
const home = { id: 'scene-living-room-default', version: SCENE_VERSION, role: 'estilo editorial y espacio continuo del living' };
const office = { id: 'scene-office-default', version: SCENE_VERSION, role: 'entorno laboral realista con espacio de descanso y circulación libre' };
const names = ['oficina', 'entrenamiento', 'espera', 'marcador', 'recompensa'];
const actions = [
  'La cuidadora trabaja sentada ante un escritorio y se inclina suavemente para acariciar a Canelo adulto, que descansa en su cama junto a ella.',
  'La cuidadora arrodillada enseña una señal sencilla a Canelo adulto sentado y atento.',
  'Canelo adulto permanece echado en el mismo lugar mientras la cuidadora mantiene la señal de espera y aumenta gradualmente la distancia.',
  'La cuidadora pulsa un clicker sostenido entre sus dedos justo cuando Canelo adulto está sentado y atento.',
  'La cuidadora ofrece un premio pequeño sostenido entre pulgar e índice a la altura del hocico de Canelo adulto, que lo mira tranquilo.',
];

export function batchBrief(index) {
  const item = articles[index];
  if (!item) throw new Error('Artículo ajeno al lote');
  return {
    editorialContent: [item.name, ...item.steps.map((step) => step.join(': '))].join('. '),
    action: actions[index], participants: 'Un Canelo adulto y una cuidadora adulta con las identidades de las referencias.',
    relationship: index === 0 ? 'Convivencia tranquila en una oficina pet friendly, con descanso y trabajo compatibles.' : 'Aprendizaje amable, sin forzar ni sujetar al perro.',
    gaze: index === 0 ? 'La cuidadora mira a Canelo al acariciarlo; él responde relajado.' : 'La cuidadora orienta cuerpo y mirada hacia Canelo; él atiende a su mano o al estímulo correspondiente.',
    handsAndObjects: index === 3 ? 'El clicker está sujeto por los dedos y el pulgar pulsa su botón; la mano y muñeca se unen naturalmente al brazo.'
      : index === 4 ? 'Un premio pequeño está realmente sujeto entre pulgar e índice, cerca pero sin tocar el hocico; manos anatómicas y sin objetos flotantes.'
        : index === 0 ? 'La mano toca suavemente el lomo de Canelo con brazo anatómico; la otra descansa junto al teclado. Cama, agua y muebles apoyados.'
          : 'La mano de señal está abierta y unida al brazo; la otra descansa. No hay objetos ni premios flotantes.',
    objects: index === 0 ? 'Escritorio, computadora, silla, cama canina y agua lejos de cables y equipos. Pasillo libre, sin riesgos.'
      : index === 3 ? 'Clicker pequeño de la referencia, sin correa ni premios flotantes.' : index === 4 ? 'Premio pequeño de la referencia, sin exagerar su tamaño.' : 'Muebles del living al fondo, apoyados en el mismo suelo.',
    identity: 'Respetar rasgos, tamaño mediano adulto, pelaje canela con blanco, orejas caídas, collar verde oscuro y medalla dorada de Canelo; conservar el estilo de la cuidadora y del entorno.',
    focus: actions[index], proportions: 'Anatomía natural, escala compartida, manos y objetos a la altura y distancia correctas.',
    lighting: 'Luz suave desde la ventana izquierda, coherente en personajes, objetos y sombras.',
    depth: 'Suelo continuo, sombras de contacto, oclusión y profundidad real, sin apariencia de recortes pegados.',
    variation: `Escena de ${names[index]} diferenciada por acción y encuadre; horizontal y vertical son ilustraciones distintas, no recortes de una sola.`,
    specificInstructions: 'Ilustración editorial cálida AiPetFriendly. Solo la escena: no dibujar textos, letras, números, logo ni marcas de agua; se incorporan después. Referencias de identidad, no recortes para pegar. Sin estilos fotográficos ni cambios de personaje.',
    formats: {
      horizontal: {
        framing: index === 2 ? 'Plano general lateral con distancia adicional claramente visible entre ambos.' : index === 0 ? 'Plano general lateral amplio del puesto de trabajo y la cama.' : 'Plano medio abierto que muestre la interacción completa.',
        perspective: index === 0 ? 'Tres cuartos ligeramente elevado del escritorio y el suelo.' : 'Lateral a la altura de Canelo.',
        layout: index === 0 ? 'Cuidadora y escritorio a la derecha, Canelo y su cama a la izquierda sin bloquear circulación.' : 'Canelo a la izquierda y cuidadora a la derecha, con espacio legible entre ambos.',
        textSpace: 'El texto se coloca fuera de la escena, sin invadir la interacción.',
        specificInstructions: index === 2 ? 'Canelo sigue echado, con cuidadora a aproximadamente dos metros, un paso adicional respecto de la escena cercana existente; mostrar ambos completos y el espacio real entre ellos.' : 'Un único momento, sin viñetas ni montajes; patas, manos y pies completos.',
      },
      vertical: {
        framing: index === 2 ? 'Dos escenas completas apiladas en la zona inferior: cerca primero y un paso más lejos después, sin texto ni números.' : index === 3 ? 'Plano medio en tres cuartos que dé protagonismo al clicker y a la atención de Canelo.' : index === 4 ? 'Plano cercano lateral a la altura del hocico; premio sostenido y mano anatómica claramente visibles.' : 'Plano vertical medio abierto del puesto de trabajo y la zona de descanso.',
        perspective: index === 0 ? 'Vista diagonal ligeramente elevada, distinta del horizontal.' : index === 2 ? 'Misma escala y punto de vista lateral en las dos etapas para comparar distancias.' : 'Tres cuartos a la altura de Canelo, distinto del horizontal existente.',
        layout: index === 2 ? 'Primer 25% de pared clara libre. Debajo dos viñetas integrales: arriba cuidadora cerca; abajo se aleja un paso, manteniendo Canelo su lugar y escala.'
          : index === 3 ? 'Cuidadora a la derecha con el clicker entre ambos; Canelo en primer plano izquierdo.' : index === 4 ? 'Canelo en primer plano izquierdo, cuidadora a la derecha a su altura; premio pequeño en el centro de la interacción.' : 'Canelo y su cama abajo a la derecha, cuidadora y escritorio a la izquierda.',
        textSpace: 'Reservar el cuarto superior con pared clara y tranquila para el título que se añadirá después; sin texto generado.',
        specificInstructions: 'Formato vertical 1024x1536. Escena natural y completa en los tres cuartos inferiores, sin cortar caras ni manos. No recortar ni estirar otra imagen.',
      },
    },
  };
}

export const missingScenes = [
  { article: 0, familyId: 'scene-office-interaction', id: 'scene-office-interaction-lote5-horizontal', format: 'horizontal', references: [canelo, person, office] },
  { article: 0, familyId: 'scene-office-interaction', id: 'scene-office-interaction-lote5-vertical', format: 'vertical', references: [canelo, person, office] },
  { article: 2, familyId: 'scene-stay-distance-step', id: 'scene-stay-distance-step-lote5-horizontal', format: 'horizontal', references: [canelo, person, home] },
  { article: 2, familyId: 'scene-stay-interaction', id: 'scene-stay-interaction-lote5-vertical', format: 'vertical', references: [canelo, person, home] },
  { article: 3, familyId: 'scene-marker-interaction', id: 'scene-marker-interaction-lote5-vertical', format: 'vertical',
    references: [canelo, person, home, { id: 'obj-clicker-default', version: SCENE_VERSION, role: 'forma y escala del clicker sostenido' }] },
  { article: 4, familyId: 'scene-reward-interaction', id: 'scene-reward-interaction-lote5-vertical', format: 'vertical',
    references: [canelo, person, home, { id: 'obj-treats-default', version: SCENE_VERSION, role: 'premio pequeño sostenido por los dedos' }] },
];

export const batchScenes = [
  { horizontal: ['scene-office-interaction-lote5-horizontal'], vertical: ['scene-office-interaction-lote5-vertical'] },
  { horizontal: ['scene-training-interaction-default'], vertical: ['scene-training-interaction-vertical-20261209'] },
  { horizontal: ['scene-stay-interaction-default', 'scene-stay-distance-step-lote5-horizontal'], vertical: ['scene-stay-interaction-lote5-vertical'] },
  { horizontal: ['scene-marker-interaction-default'], vertical: ['scene-marker-interaction-lote5-vertical'] },
  { horizontal: ['scene-reward-interaction-default'], vertical: ['scene-reward-interaction-lote5-vertical'] },
];
