// Lote del artículo «Cómo elegir y usar un transportador para tu gato»: tres escenas, cada una en horizontal y vertical.
// Misma forma que visual-engine/infographic-batch.mjs; se usa con scripts/generate-infographic-batch.mjs.
export const BATCH_ID = 'transportador-20261214';
export const SCENE_VERSION = '1.0.0';

export const articles = [
  { articleId: '12e58791-46e0-4976-a29f-74fdf9b37ab9', id: 'infographic-transportador-gato',
    name: 'Cómo elegir y usar un transportador para tu gato', title: 'Elegí y usá el transportador',
    subtitle: 'Que tu gato lo sienta como un lugar seguro.', layout: 'steps-with-scenes', footer: 'Viajamos tranquilos',
    steps: [['Elegí el tipo', 'Rígido o blando, según tu gato.'], ['Acostumbralo de a poco', 'Puerta abierta, manta y premios.'],
      ['Viajá con seguridad', 'Cerrado y sujeto con el cinturón.']] },
];
// Una escena por paso, en el orden de los pasos.
export const batchScenes = [
  { horizontal: ['scene-carrier-types-transportador-horizontal', 'scene-carrier-training-transportador-horizontal', 'scene-carrier-travel-transportador-horizontal'],
    vertical: ['scene-carrier-types-transportador-vertical', 'scene-carrier-training-transportador-vertical', 'scene-carrier-travel-transportador-vertical'] },
];

const cat = { id: 'char-cat-tabby-adult', version: SCENE_VERSION, role: 'identidad del gato gris atigrado adulto: pelo corto, rayas oscuras definidas, pecho y hocico claros, ojos verdes, sin collar ni accesorios' };
const person = { id: 'char-human-trainer-young-adult', version: SCENE_VERSION, role: 'identidad de la cuidadora, cabello castaño recogido, suéter oliva y pantalón beige' };
const home = { id: 'scene-living-room-default', version: SCENE_VERSION, role: 'estilo editorial y espacio continuo del living' };
const treats = { id: 'obj-treats-default', version: SCENE_VERSION, role: 'premio pequeño sostenido por los dedos' };

const family = (id, name, characteristics) => ({ id, name, category: 'scenario', species: 'cat', batch: 5, characteristics });
const types = family('scene-carrier-types', 'Transportadores: rígido y blando', ['Dos tipos de transportador comparables, con el gato atigrado adulto presente.']);
const training = family('scene-carrier-training', 'Acostumbrar al gato al transportador', ['La cuidadora deja un premio dentro del transportador abierto mientras el gato se asoma.']);
const travel = family('scene-carrier-travel', 'Viaje seguro con el transportador', ['Transportador cerrado y asegurado en el asiento trasero del auto.']);

export const scenes = [
  { article: 0, kind: 'types', familyId: 'scene-carrier-types', family: types, id: 'scene-carrier-types-transportador-horizontal', format: 'horizontal', references: [cat, home] },
  { article: 0, kind: 'types', familyId: 'scene-carrier-types', family: types, id: 'scene-carrier-types-transportador-vertical', format: 'vertical', references: [cat, home] },
  { article: 0, kind: 'training', familyId: 'scene-carrier-training', family: training, id: 'scene-carrier-training-transportador-horizontal', format: 'horizontal', references: [cat, person, home, treats] },
  { article: 0, kind: 'training', familyId: 'scene-carrier-training', family: training, id: 'scene-carrier-training-transportador-vertical', format: 'vertical', references: [cat, person, home, treats] },
  { article: 0, kind: 'travel', familyId: 'scene-carrier-travel', family: travel, id: 'scene-carrier-travel-transportador-horizontal', format: 'horizontal', references: [cat, person, home] },
  { article: 0, kind: 'travel', familyId: 'scene-carrier-travel', family: travel, id: 'scene-carrier-travel-transportador-vertical', format: 'vertical', references: [cat, person, home] },
];

const content = {
  types: {
    action: 'Un transportador rígido de plástico con puerta de rejilla y un transportador blando de tela con paneles de malla están cerrados y apoyados en el suelo del living, uno junto al otro con espacio claro entre ambos; el gato atigrado adulto, sentado delante, los observa tranquilo.',
    participants: 'Un gato atigrado adulto con la identidad de la referencia y dos transportadores; no hay personas.',
    relationship: 'Comparación visual de dos opciones de transporte, sin favorecer a una; el gato las explora con curiosidad.',
    gaze: 'El gato mira con calma hacia los transportadores, con orejas relajadas.',
    handsAndObjects: 'No hay manos. Los transportadores están completos, con asa, puerta de rejilla o cierre con cremallera visible y apoyados sobre sus bases, sin objetos flotantes.',
    objects: 'Transportador rígido con puerta metálica y ranuras de ventilación; transportador blando de tela con malla lateral y asa; ambos a escala realista respecto del gato.',
    horizontal: { framing: 'Plano general lateral amplio donde se ven ambos transportadores y el gato completos.', perspective: 'Lateral a la altura del gato.',
      layout: 'Transportador rígido a la izquierda, blando a la derecha y el gato en el centro delante, con espacio legible entre los tres.', textSpace: 'El texto se coloca fuera de la escena, sin invadir los objetos.',
      specificInstructions: 'Un único momento sin viñetas; mostrar los dos transportadores enteros y la silueta del gato completa.' },
    vertical: { framing: 'Plano vertical medio abierto con los dos transportadores apilados en profundidad y el gato en primer plano.', perspective: 'Tres cuartos ligeramente elevado, distinto del horizontal.',
      layout: 'Gato abajo a la izquierda, transportador rígido al centro y transportador blando arriba a la derecha, sin superponerse.', textSpace: 'Reservar el cuarto superior con pared clara y tranquila para el título que se añadirá después; sin texto generado.',
      specificInstructions: 'Formato vertical 1024x1536. Escena natural y completa en los tres cuartos inferiores, sin cortar los objetos. No recortar ni estirar otra imagen.' },
  },
  training: {
    action: 'La cuidadora, arrodillada en el living, deja con los dedos un premio pequeño dentro de un transportador rígido abierto que tiene una manta suave en el interior; el gato atigrado adulto se asoma con curiosidad hacia la puerta abierta, sin que nadie lo empuje.',
    participants: 'Un gato atigrado adulto y una cuidadora adulta con las identidades de las referencias.',
    relationship: 'Acostumbramiento amable y sin forzar: el transportador es un lugar con premios.',
    gaze: 'La cuidadora mira el interior del transportador y al gato; el gato mira el premio con interés tranquilo.',
    handsAndObjects: 'Un premio pequeño está realmente sujeto entre pulgar e índice o recién apoyado sobre la manta; mano y muñeca unidas anatómicamente al brazo; la puerta del transportador está abierta y fija.',
    objects: 'Transportador rígido de la escena, con puerta abierta y manta suave; premio pequeño de la referencia, sin exagerar su tamaño.',
    horizontal: { framing: 'Plano medio abierto que muestre a la cuidadora, el transportador abierto y el gato completos.', perspective: 'Lateral a la altura del gato.',
      layout: 'Cuidadora a la derecha, transportador en el centro y gato a la izquierda asomándose, con espacio legible entre ambos.', textSpace: 'El texto se coloca fuera de la escena, sin invadir la interacción.',
      specificInstructions: 'Un único momento, sin viñetas ni montajes; patas, manos y rodillas completas.' },
    vertical: { framing: 'Plano cercano vertical a la altura del transportador, con premio, manta y hocico del gato claramente visibles.', perspective: 'Tres cuartos a la altura del gato, distinto del horizontal.',
      layout: 'Transportador abierto en el centro, gato en primer plano izquierdo y la cuidadora a la derecha detrás del transportador.', textSpace: 'Reservar el cuarto superior con pared clara y tranquila para el título que se añadirá después; sin texto generado.',
      specificInstructions: 'Formato vertical 1024x1536. Escena natural y completa en los tres cuartos inferiores, sin cortar caras ni manos. No recortar ni estirar otra imagen.' },
  },
  travel: {
    action: 'Dentro de un auto, de día, un transportador rígido cerrado está asegurado en el asiento trasero con el cinturón de seguridad; el gato atigrado adulto se ve tranquilo a través de la rejilla de la puerta mientras la cuidadora termina de ajustar el cinturón.',
    participants: 'Un gato atigrado adulto dentro de un transportador y una cuidadora adulta con las identidades de las referencias.',
    relationship: 'Viaje seguro: el transportador viaja cerrado y sujeto, con el gato calmo y vigilado.',
    gaze: 'La cuidadora mira el cinturón y luego al gato; el gato mira hacia ella desde la rejilla.',
    handsAndObjects: 'La mano sujeta la hebilla del cinturón que cruza realmente sobre el transportador; manos anatómicas; la puerta del transportador está cerrada con su cierre.',
    objects: 'Asiento trasero de un auto, cinturón de seguridad, transportador rígido cerrado; todo apoyado y a escala, sin objetos flotantes.',
    horizontal: { framing: 'Plano general lateral del asiento trasero con el transportador, la cuidadora y el gato completos.', perspective: 'Lateral desde la puerta del auto, a la altura del asiento.',
      layout: 'Transportador asegurado en el centro del asiento y la cuidadora a la derecha ajustando el cinturón, con el gato visible a la izquierda de la rejilla.', textSpace: 'El texto se coloca fuera de la escena, sin invadir la interacción.',
      specificInstructions: 'Un único momento, sin viñetas ni montajes; mostrar el cinturón cruzando de forma plausible y sin atravesar objetos.' },
    vertical: { framing: 'Plano vertical medio del asiento trasero con el transportador en primer plano y la cuidadora de medio cuerpo.', perspective: 'Tres cuartos desde la puerta abierta, distinto del horizontal.',
      layout: 'Transportador abajo en el centro con el gato visible tras la rejilla; cuidadora arriba a la derecha sujetando el cinturón.', textSpace: 'Reservar el cuarto superior con pared clara y tranquila para el título que se añadirá después; sin texto generado.',
      specificInstructions: 'Formato vertical 1024x1536. Escena natural y completa en los tres cuartos inferiores, sin cortar caras ni manos. No recortar ni estirar otra imagen.' },
  },
};

// Cada escena tiene su propio plan; el formato (horizontal/vertical) lo define el encuadre.
export function brief(articleIndex, scene) {
  const item = articles[articleIndex];
  const c = content[scene?.kind];
  if (!item || !c) throw new Error('Escena ajena al lote');
  return {
    editorialContent: [item.name, ...item.steps.map((step) => step.join(': '))].join('. '),
    action: c.action, participants: c.participants, relationship: c.relationship, gaze: c.gaze,
    handsAndObjects: c.handsAndObjects, objects: c.objects,
    identity: 'Respetar el pelo corto gris atigrado, las rayas oscuras definidas, el pecho y hocico claros y los ojos verdes del gato adulto, sin collar ni accesorios; conservar el estilo de la cuidadora y del entorno.',
    focus: c.action, proportions: 'Anatomía natural, escala compartida, manos, patas y objetos a la altura y distancia correctas.',
    lighting: 'Luz suave y cálida desde una ventana a la izquierda, coherente en personajes, objetos y sombras.',
    depth: 'Suelo continuo, sombras de contacto, oclusión y profundidad real, sin apariencia de recortes pegados.',
    variation: `Escena «${scene.kind}» diferenciada por acción y encuadre; horizontal y vertical son ilustraciones distintas, no recortes de una sola.`,
    specificInstructions: 'Ilustración editorial cálida AiPetFriendly. Solo la escena: no dibujar textos, letras, números, logo ni marcas de agua; se incorporan después. Referencias de identidad, no recortes para pegar. Sin estilos fotográficos ni cambios de personaje.',
    formats: { horizontal: c.horizontal, vertical: c.vertical },
  };
}

export const batch = { id: BATCH_ID, articles, scenes, brief,
  consent: 'Autorización expresa del administrador del 14 de diciembre de 2026 para generar seis escenas del artículo del transportador (tres escenas, horizontal y vertical) con gpt-image-2.6-sunburst, una llamada por escena y sin reintentos ni aprobación automática de imágenes o licencias.' };
