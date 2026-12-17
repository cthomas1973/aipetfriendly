// Convierte el plan visual de un borrador (editorial_metadata.infographic_plan) en un lote de generacion de escenas
// con la misma forma que usan scripts/generate-infographic-batch.mjs y los demas lotes del Visual Engine.
export const SCENE_VERSION = '1.0.0';

const SETTINGS = {
  home: 'interior de un hogar luminoso',
  office: 'una oficina tranquila',
  outdoors: 'un exterior cotidiano (calle, plaza o barrio) a la luz del día',
  vehicle: 'el interior de un auto',
  clinic: 'la sala de espera o el mostrador de una veterinaria',
  other: 'un entorno cotidiano coherente con la acción',
};
export const slug = (value) => String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function planToBatch(plan, { articleId, articleName, batchId, consent }) {
  if (plan?.status !== 'proposed' || !Array.isArray(plan.steps) || plan.steps.length < 3) throw new Error('El plan visual no está listo para generar');
  const species = plan.species || 'any';
  const article = { articleId, id: `infographic-${slug(articleName).slice(0, 60)}`, name: articleName, title: plan.title, subtitle: plan.subtitle,
    layout: 'steps-with-scenes', footer: plan.footer, steps: plan.steps.map((step) => [step.heading, step.detail]) };
  const scenes = [];
  for (const [index, step] of plan.steps.entries()) {
    const familyId = `scene-${slug(step.scene.key)}`;
    const family = { id: familyId, name: `${plan.title}: ${step.heading}`, category: 'scenario', species,
      batch: 5, characteristics: [step.scene.action.slice(0, 200)] };
    for (const format of ['horizontal', 'vertical']) {
      scenes.push({ article: 0, kind: step.scene.key, step: index, familyId, family, id: `${familyId}-${slug(batchId)}-${format}`, format, references: step.scene.references });
    }
  }
  const brief = (_articleIndex, scene) => {
    const step = plan.steps[scene.step];
    const { action, setting, needs_person: person, pet_visible: pet, described_objects: described = [], objects = [] } = step.scene;
    const participants = [pet ? 'la mascota con la identidad de la referencia' : null, person ? 'una cuidadora adulta con la identidad de la referencia' : null].filter(Boolean).join(' y ');
    const objectList = [...new Set([...objects, ...described])].join(', ');
    return {
      editorialContent: [articleName, ...plan.steps.map((item) => `${item.heading}: ${item.detail}`)].join('. '),
      action, participants: participants ? `Aparecen ${participants}.` : 'No aparecen personas ni mascotas protagonistas.',
      relationship: 'Escena cotidiana, calma y segura, fiel al paso del artículo que ilustra; sin dramatismo.',
      gaze: 'Las miradas y los cuerpos se orientan hacia la acción principal, de forma natural.',
      handsAndObjects: 'Manos, patas y objetos completos y anatómicamente correctos, apoyados o sostenidos de forma real, sin objetos flotantes.',
      objects: objectList ? `Objetos de la escena: ${objectList}; a escala realista.` : 'Solo los elementos necesarios para la acción, a escala realista.',
      identity: 'Respetar con exactitud la identidad, rasgos, colores y accesorios de los personajes de las referencias; conservar el estilo editorial del entorno.',
      focus: action, proportions: 'Anatomía natural, escala compartida, manos, patas y objetos a la altura y distancia correctas.',
      lighting: 'Luz suave y cálida, coherente en personajes, objetos y sombras.',
      depth: 'Suelo continuo, sombras de contacto, oclusión y profundidad real, sin apariencia de recortes pegados.',
      variation: `Escena «${step.heading}» diferenciada por acción y encuadre; horizontal y vertical son ilustraciones distintas, no recortes de una sola.`,
      specificInstructions: `Ilustración editorial cálida AiPetFriendly. El escenario es ${SETTINGS[setting] || SETTINGS.other}; la imagen de escenario de las referencias es solo guía de estilo, no la reproduzcas si no corresponde. Solo la escena: no dibujar textos, letras, números, logo ni marcas de agua; se incorporan después. Sin estilos fotográficos ni cambios de personaje.`,
      formats: {
        horizontal: { framing: 'Plano general amplio que muestre a todos los participantes y el escenario completos.', perspective: 'Lateral a la altura de los participantes.',
          layout: 'Participantes en el centro con espacio legible entre ellos y los objetos.', textSpace: 'El texto se coloca fuera de la escena, sin invadir la acción.',
          specificInstructions: 'Un único momento, sin viñetas ni montajes; cuerpos, manos y patas completos.' },
        vertical: { framing: 'Plano vertical medio abierto con los protagonistas y la acción en primer plano.', perspective: 'Tres cuartos, distinto del horizontal.',
          layout: 'Protagonistas y objetos abajo y al centro, sin superponerse.', textSpace: 'Reservar el cuarto superior con fondo claro y tranquilo para el título que se añadirá después; sin texto generado.',
          specificInstructions: 'Formato vertical 1024x1536. Escena natural y completa en los tres cuartos inferiores, sin cortar caras ni manos. No recortar ni estirar otra imagen.' },
      },
    };
  };
  const batchScenes = [{ horizontal: scenes.filter((scene) => scene.format === 'horizontal').map((scene) => scene.id),
    vertical: scenes.filter((scene) => scene.format === 'vertical').map((scene) => scene.id) }];
  return { id: batchId, articles: [article], scenes, brief, batchScenes, consent };
}
