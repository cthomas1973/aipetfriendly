export const EDITORIAL_REVISIONS = {
  '3e081ee9-0c40-4ddf-ad26-6bfdc8b1383c': {
    meta_description: 'Prepará a tu perro para ir al trabajo: practicá en casa, organizá el viaje y acordá con tus compañeros un espacio tranquilo para descansar.',
    cover_alt: 'Perro en la oficina, en un espacio de trabajo',
    replacements: [
      ['Esto no solo ayudará a que tu perro se comporte adecuadamente, sino que también le dará confianza en un nuevo entorno.', 'Practicá estas señales con calma, en un ambiente conocido.'],
      ['Esto garantizará que tu perro esté bien atendido y que vos podás concentrarte en tus tareas.', 'Acordá de antemano quién puede acompañarlo durante una reunión y cómo organizar una vuelta a casa si la jornada no resulta cómoda para él.'],
    ],
    evidence: [
      { claim: "Comenzá por enseñarle comandos básicos como 'sentado' y 'quieto'.",
        quote: 'Teaching your dog basic skills, as well as getting them used to sitting or lying quietly while you work', source_id: 'dogs-trust' },
      { claim: 'Hablá con ellos sobre las necesidades y límites de tu mascota.',
        quote: 'Make sure to have clear and open communication with your colleagues and agreements in advance', source_id: 'dogs-trust' },
    ],
    resolved: ['Meta truncada y texto alternativo demasiado corto', 'Cita sobre compañeros asociada por error a cables y objetos', 'Promesa de resultados y forma verbal no rioplatense'],
  },
  'f0c1b058-5f76-47d2-87ca-e6e9345aaef6': {
    replacements: [
      ['Ten a mano', 'Tené a mano'],
      ['Recuerda que', 'Recordá que'],
    ],
    evidence: [
      { claim: 'Comenzá pidiéndole a tu perro que se acueste.',
        quote: "You'll need your dog to be well practised at lying down on command", source_id: 'rspca' },
      { claim: 'Podés dar un paso atrás y luego volver a su lado para recompensarlo.',
        quote: 'Start by only taking one step back before giving them the reward', source_id: 'rspca' },
      { claim: 'Si parece que está a punto de levantarse, recompensalo antes de que lo haga.',
        quote: "Look out for signs that your dog is going to break the 'stay' and reward him before he does", source_id: 'rspca' },
    ],
    resolved: ['Tuteo en Ten y Recuerda', 'La evidencia de distancia citaba solo el requisito de acostarse', 'Correspondencia con acostarse, esperar y aumentar distancia en la infografía'],
  },
  'f76b5b42-df8d-4b4d-9129-68c6f99fdc2d': {
    replacements: [
      ['asegúrate de que', 'asegurate de que'],
      ['Si notas que', 'Si notás que'],
      ['ofrécele una golosina', 'ofrecele una golosina'],
      ['Al comenzar a entrenar, es útil tener a mano algunas golosinas que tu perro adore. Cuando uses el marcador, asegurate de que la recompensa siga inmediatamente después. Por ejemplo, si estás enseñando a tu perro a sentarse, cuando lo haga, decile "¡bien!" y dale una golosina. Esto refuerza la conexión entre el comportamiento y la recompensa.',
        'Antes de pedirle una conducta, asociá el marcador con un premio: hacé la señal y dale la recompensa enseguida. Repetí esa secuencia varias veces. Cuando empiece a esperar el premio después del marcador, podés usarlo para señalar una conducta ya realizada, como sentarse. ([Dogs Trust](https://www.dogstrust.org.uk/dog-advice/training/techniques/introducing-a-marker))'],
      ['Con el tiempo, tu perro comenzará a ofrecer la pata al escuchar el marcador, buscando la recompensa.',
        'El marcador no es la orden de dar la pata: señala la acción que tu perro acaba de realizar y anuncia el premio. ([Dogs Trust](https://www.dogstrust.org.uk/dog-advice/training/techniques/introducing-a-marker))'],
    ],
    evidence: [
      { claim: 'Un marcador es una señal que le permite a tu perro saber que ha hecho algo bien.',
        quote: 'A marker is a clear signal used in dog training.', source_id: 'dogs-trust' },
      { claim: 'Este dispositivo hace un sonido de clic cuando lo presionás, y es fácil de usar.',
        quote: 'a handheld device that makes a click sound when pressed', source_id: 'dogs-trust' },
      { claim: 'Antes de pedirle una conducta, asociá el marcador con un premio',
        quote: 'Start by making the marker sound or signal. Then give them a treat', source_id: 'dogs-trust' },
    ],
    resolved: ['Citas de introducción que no definían el marcador ni el clicker', 'Faltaba la asociación inicial marcador-premio', 'Se confundía el marcador con una orden de dar la pata', 'Voseo en asegurate, notás y ofrecele'],
  },
  '102cccfb-8abe-483c-951d-7a2a496da638': {
    replacements: [
      ['un pelotita', 'una pelotita'],
      ['No olvides que', 'No te olvides de que'],
      ['Esto aumenta la probabilidad de que repita la acción en el futuro, creando un ciclo de aprendizaje positivo.',
        'La recompensa queda asociada con esa acción y puede favorecer que la repita.'],
    ],
    evidence: [
      { claim: 'La recompensa queda asociada con esa acción y puede favorecer que la repita.',
        quote: "They’ll be more likely to repeat the behaviour in future.", source_id: 'dogs-trust' },
      { claim: 'Las recompensas pueden variar según las preferencias de tu perro.',
        quote: 'All dogs are different, so they will find different things rewarding.', source_id: 'dogs-trust' },
    ],
    resolved: ['Concordancia en una pelotita', 'Redacción causal sin prometer resultados', 'Citas específicas sobre repetición de conductas y preferencias de recompensas'],
  },
};

export function prepareEditorialRevision(post) {
  const plan = EDITORIAL_REVISIONS[post.id];
  if (!plan) throw new Error('Articulo ajeno a las cuatro correcciones');
  let content = post.content;
  for (const [before, after] of plan.replacements) {
    if (content.split(before).length !== 2) throw new Error(`El borrador cambio; revisar antes de aplicar: ${before}`);
    content = content.replace(before, after);
  }
  const proposed = { ...post.editorial_metadata, content, title: post.title,
    meta_description: plan.meta_description ?? post.meta_description,
    cover_alt: plan.cover_alt ?? post.editorial_metadata.cover_alt, evidence: plan.evidence };
  delete proposed.vet_review;
  delete proposed.validation_snapshot;
  delete proposed.visual_infographic;
  proposed.factual_review_done = false;
  proposed.quality = { ready: false, humanEditorialReviewRequired: true, reason: 'Revision local pendiente de validacion factual y semantica vigente' };
  proposed.infographic_validation = { valid: false, reason: 'Requiere vincular y revisar el nuevo hash editorial, sin regenerar imagenes' };
  return proposed;
}
