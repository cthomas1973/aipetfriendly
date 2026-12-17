// Indice de elementos base aprobados y con licencia verificada del Visual Engine, para planificar infografias.
// Solo incluye recursos reutilizables entre articulos (personajes, objetos y escenarios de estilo); las escenas
// de cada articulo se generan aparte. Mantener en sync con el catalogo maestro cuando se aprueben elementos nuevos.
export const LIBRARY_VERSION = '2026-12-14';

export const CHARACTERS = [
  { id: 'char-dog-canelo-adult', version: '1.0.0', species: 'dog', role: 'identidad de Canelo adulto, pelaje canela y blanco, collar verde y medalla dorada' },
  { id: 'char-dog-canelo-puppy', version: '1.1.0', species: 'dog', stage: 'puppy', role: 'identidad de Canelo cachorro' },
  { id: 'char-dog-canelo-senior', version: '1.1.0', species: 'dog', stage: 'senior', role: 'identidad de Canelo senior' },
  { id: 'char-cat-tabby-adult', version: '1.0.0', species: 'cat', role: 'identidad del gato gris atigrado adulto: pelo corto, rayas oscuras definidas, pecho y hocico claros, ojos verdes, sin collar ni accesorios' },
  { id: 'char-cat-tabby-kitten', version: '1.0.0', species: 'cat', stage: 'kitten', role: 'identidad del gatito atigrado' },
  { id: 'char-cat-tabby-senior', version: '1.0.0', species: 'cat', stage: 'senior', role: 'identidad del gato atigrado senior' },
];

export const PERSON = { id: 'char-human-trainer-young-adult', version: '1.0.0', role: 'identidad de la cuidadora, cabello castaño recogido, suéter oliva y pantalón beige' };

export const OBJECTS = [
  { id: 'obj-treats-default', version: '1.0.0', keywords: ['premio', 'golosina', 'snack', 'recompensa'], role: 'premio pequeño sostenido por los dedos' },
  { id: 'obj-clicker-default', version: '1.0.0', keywords: ['clicker', 'marcador'], role: 'forma y escala del clicker sostenido' },
];

export const BASE_SCENES = [
  { id: 'scene-living-room-default', version: '1.0.0', setting: 'home', role: 'estilo editorial y espacio continuo del living' },
  { id: 'scene-office-default', version: '1.0.0', setting: 'office', role: 'entorno laboral realista con espacio de descanso y circulación libre' },
];

// Recorte aprobado de cada referencia; sin entrada se usa la imagen completa.
const REFERENCE_CROPS = {
  'char-dog-canelo-adult@1.0.0': { left: 0, top: 0, width: 627, height: 627 },
};

export function referenceCrop(id, version) {
  return REFERENCE_CROPS[`${id}@${version}`] ?? null;
}

export function characterFor(species, stage = 'adult') {
  const candidates = CHARACTERS.filter((entry) => entry.species === species);
  return candidates.find((entry) => (entry.stage || 'adult') === stage) || candidates.find((entry) => !entry.stage) || null;
}
