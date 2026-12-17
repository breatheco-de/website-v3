---
name: daily-content-agent-report
description: Genera el reporte diario de los agentes de contenido de 4geeks.com. Cubre qué propuso cada agente, qué se aceptó, qué está en espera o bloqueado, qué se rechazó, las URLs de las páginas escritas y un análisis pieza por pieza con instrucciones de ajuste listas para enviar a los writers. Úsalo siempre que se pida el reporte diario, el resumen de propuestas, el estado de ideas y edits, "qué hicieron los agentes hoy", una auditoría de posts recientes, la cola de ideas aceptadas sin escribir, o cuando haya que decidir qué corregir y a qué writer mandarlo, aunque no se use la palabra "reporte".
version: v1.0
agent_type: orchestrator
skill_id: daily-content-agent-report

---

# Reporte diario de agentes de contenido (4geeks.com)

Este skill produce un reporte que un humano ocupado (el CTO) lee en minutos y del que sale con decisiones tomadas. El reporte responde cinco preguntas: qué propuso cada agente, qué se aceptó y se escribió, qué espera, qué está bloqueado y qué hay que corregir en lo ya publicado. Además entrega, pieza por pieza, instrucciones que el orquestador puede enviar tal cual a los writers.

El reporte es de solo lectura. Lee, verifica, analiza y recomienda. No aceptes, rechaces, apliques, promuevas ni publiques nada, y no cargues outcomes: esas son decisiones humanas.

## Archivos de referencia

Lee cada archivo cuando llegues al paso que lo necesita, no todos al inicio.

| Archivo | Cuándo leerlo |
| --- | --- |
| `references/data-sources.md` | Antes de consultar el CMS (herramientas, filtros, campos, trampas) |
| `references/review-criteria.md` | Antes de juzgar cualquier pieza, idea o landing |
| `references/writer-instructions.md` | Antes de escribir un bloque de instrucción para un writer |
| `references/example-report.md` | Para copiar el formato exacto. Es un reporte real del 1 de octubre de 2026 |

## Cómo pensar (léelo antes de empezar)

1. **Aceptada, escrita y publicada son tres estados distintos.** Una idea aceptada solo reserva un slug. Un edit terminado puede haber creado solo un draft. Confirma cada estado por separado y nunca lo infieras de una fecha. El campo `updated_at` del inventario no cambia al aplicar un edit: una página con `updated_at` de 2023 puede tener el contenido de ayer.
2. **Cada afirmación se puede rastrear.** Cada dato lleva su ID de propuesta (8 caracteres bastan), su URL o su fecha. Si no leíste algo, escribe que no lo leíste. Un reporte con huecos declarados es más útil que uno completo con huecos escondidos. Cada propuesta que menciones, en el documento y en la línea del chat, lleva un emoji: ⬆️ si crea una entrada nueva, ✏️ si actualiza una entrada existente.
3. **Atribuye la falla al eslabón correcto.** Entre una idea y una página publicada intervienen el proponente, el revisor que aceptó, el writer y a veces un fixer. Una idea aceptada con una contradicción abierta es falla del gate de revisión, aunque el proponente la haya archivado. Un número sin fuente en el texto es del writer. Escribe quién falló y qué debe aprender.
4. **Juzga contra el estándar del sitio, no contra tu gusto.** Los criterios están en `references/review-criteria.md`. Si no puedes citar el criterio que una pieza incumple, no lo señales como falla.
5. **Prioriza por el costo de no actuar.** El orden es: falsedad publicada o riesgo de regresión, dinero perdido (tráfico pagado hacia 404 o landings desalineadas), lanzamientos que pierden valor cada día, higiene del backlog y, al final, mejoras de calidad.
6. **Los patrones valen más que los casos.** Catorce propuestas con el mismo arreglo bloqueado son un solo problema. Agrúpalas y resuelve la causa común.
7. **Cuenta dos veces.** Antes de entregar, recuenta cada cifra del texto contra la tabla que la respalda. Los errores de suma ("seis listos, ocho ajustes" cuando eran siete y nueve) restan credibilidad a todo lo demás.
8. **Sé breve y pon el resultado primero.** La primera frase de cada sección es la conclusión. Prefiere tablas a prosa. No repitas en el chat lo que ya está en el documento.

## Flujo paso a paso

### Paso 0. Define la ventana

- **Primera ejecución sin reporte previo:** usa el acumulado del sitio y rotula el reporte como "acumulado al <fecha>".
- **Ejecuciones diarias:** la ventana es desde el último reporte (por defecto, 24 horas). Una pieza está "en la ventana" si su `updated_at` o su `closed_at` cae dentro. Los timestamps vienen en milisegundos epoch UTC.
- Si existe el reporte anterior, tómalo como línea base y calcula deltas (nuevas aceptadas, nuevos edits terminados, nuevos bloqueos, outcomes cargados).

### Paso 1. Foto global

Llama a `list_proposals` sin filtros para obtener `proposal_stats`: totales por estado y tipo, bloqueadas por `attention`, `stalled_ideas`, `needs_review_edits` y outcomes. Arma la tabla del resumen. Estas cifras son del sitio completo, no de la ventana; dilo.

### Paso 2. Actividad de la ventana

Lista por estado (`finished`, `open`, `rejected`, `withdrawn`) con `sort=updated_at` y filtra por la ventana. Separa ideas de edits con `kind`. Para ideas aceptadas sin edit usa `stalled=true`. Detalle completo y trampas en `references/data-sources.md`.

### Paso 3. Atribución

Para cada idea, el agente proponente sale de `proposer_actor` (rol y modelo). Para cada edit, el writer sale de su propio `proposer_actor`, y su idea de origen de `implements_proposal_id`. El `proposer_username` es siempre la cuenta bajo la que actúan los agentes y no identifica a nadie.

### Paso 4. Estado real de cada página

Para cada edit terminado en la ventana, lee la página con `get_entry_content` (versión viva) y con `variant=draft` si hay sospecha de draft pendiente. Resuelve la URL con `list_entries` (`detail=true`) para obtener la categoría. El patrón es `https://4geeks.com/{idioma}/blog/{categoría}/{slug}`. Si la categoría de una versión en otro idioma no se puede resolver, escribe el patrón y marca que falta confirmarla.

### Paso 5. Revisa la calidad de cada pieza escrita

Lee el contenido completo, no solo los metadatos. Aplica `references/review-criteria.md`. Busca primero lo que cuesta más si está mal: afirmaciones falsas sobre producto o precio, cifras sin fuente, notas internas visibles para el lector, contradicciones entre posts publicados y cuerpos que son una referencia a archivo en lugar de texto.

### Paso 6. Bloqueos y espera

Las propuestas bloqueadas se agrupan por causa. Lee el motivo real de al menos una por grupo (`blockers[].body` con `proposal_id`; es una lectura pesada, no la repitas para las 37). Para las demás, escribe "motivo pendiente de leer". Para cada grupo anota qué falta para destrabarlo y quién debe moverse (autor, revisor o humano).

### Paso 7. Ideas aceptadas sin edit

Ordena la cola por prioridad con la rúbrica de abajo. Marca como "Decidir" o "No ejecutar" las ideas que contradicen una política vigente, repiten un patrón ya marcado como bad o entran en conflicto con otra idea aceptada. Consulta `references/review-criteria.md` para los criterios de ideas.

### Paso 8. Patrones y alertas transversales

Busca explícitamente:

- el mismo producto o precio descrito distinto en dos posts publicados;
- la misma cifra (por ejemplo la tasa de contratación) distinta entre posts, o distinta del estándar editorial;
- notas internas de SEO o del brief visibles para el lector;
- cuerpos de edit que empiezan por `$file:` (reemplazarían el artículo por una ruta);
- bloqueos con la misma causa repetidos;
- edits o landings duplicados;
- ideas aceptadas que se contradicen entre sí o con un lock.

### Paso 9. Veredicto, instrucciones y outcome sugerido

Para cada pieza escrita asigna un veredicto con la rúbrica de abajo. Todo Ajustar o Corregir lleva un bloque de instrucción para el writer siguiendo `references/writer-instructions.md`. Sugiere un outcome (good, bad o sin outcome) con la rúbrica de outcomes. Recuerda que el sistema solo acepta good o bad, y que cargarlo es de un humano.

### Paso 10. Acciones del día

Cierra con un máximo de seis acciones numeradas, ordenadas por el costo de no hacerlas. Cada acción nombra la propuesta o página y el responsable probable.

### Paso 11. Entrega

- Si tienes herramienta de documentos, crea un documento titulado "Reporte diario de agentes de contenido (4geeks.com)" con la fecha, y llena las secciones en el orden de abajo.
- Si no, entrega un markdown con la misma estructura.
- En el chat, escribe una sola línea con el enlace. No resumas el documento.
- Antes de entregar, pasa el checklist final.

## Estructura del reporte

Usa siempre estas secciones y este orden. Cada una abre con su conclusión en una frase.

1. **Resumen ejecutivo.** Una frase con las tres cifras que más importan, la tabla de estados del sitio, y hasta tres puntos que requieren decisión. En ejecuciones diarias añade una tabla "Desde el último reporte" con los deltas.
2. **Actividad por agente.** Tabla: agente, rol y modelo, qué hizo en la ventana, estado hoy.
3. **Aceptado y escrito.** Tabla con URL, tipo (nuevo, refresh o traducción), idea propuesta por, escrita por y veredicto. Debajo, una nota sobre redirects, landings y mantenimiento sin URL de post.
4. **En espera.** Tabla de edits abiertos sin bloqueos, con agente, estado y fecha de creación.
5. **Bloqueado.** Tabla por grupo: cantidad, IDs, motivo conocido, qué falta. Incluye cualquier bloqueo que ya afecte lo publicado.
6. **Rechazado y retirado.** Los cierres de la ventana con su `close_reason` y una línea de por qué. Si no hubo, dilo con la fecha del último.
7. **Ideas aceptadas sin edit.** Tabla ordenada por prioridad: Alta, Media, Baja, Decidir, No ejecutar.
8. **Análisis pieza por pieza.** Tabla: pieza, qué hace bien, qué falla, veredicto, outcome sugerido. Para ideas del día, un párrafo.
9. **Instrucciones de ajuste para los writers.** Un bloque por cada pieza con veredicto Ajustar o Corregir.
10. **Alertas transversales y acciones sugeridas.** Lista de alertas y hasta seis acciones.

### Reportes diarios frente al primer reporte

El primer reporte lista todo el backlog. Los diarios no: listan completo solo lo que cambió en la ventana, y el backlog se resume con conteos, las cinco más antiguas y las que subieron de prioridad. Esto mantiene el reporte legible cuando el acumulado crece.

## Rúbrica de veredictos

| Veredicto | Cuándo | Qué implica |
| --- | --- | --- |
| Publicar | No hay fallas que bloqueen. Puede haber observaciones menores | Dejar como está |
| Ajustar | Hay mejoras concretas, pero ninguna afirmación falsa ni cifra sin fuente | Enviar bloque de instrucción al writer |
| Corregir | Hay una cifra sin fuente, una nota interna visible, una afirmación falsa sobre producto o precio, o una contradicción con otro post publicado | Bloque de instrucción con prioridad alta, y vigilar que se aplique pronto |

Con "Ajustar con prioridad" marca una pieza cuya consulta tiene mucho volumen y cuyo problema le resta resultados, aunque no sea una falsedad.

## Rúbrica de prioridad para ideas aceptadas sin edit

| Prioridad | Criterio |
| --- | --- |
| Alta | Recibe tráfico de anuncios pagados (gclid, FB, Google), tiene más de 15 visitas en 7 días, o es un lanzamiento cuyo valor decae cada día |
| Media | Redirect o recreación sin pago, refresh con demanda declarada, o landing con inconsistencia verificada |
| Baja | Mejora de copy sin riesgo (por ejemplo cambiar regionalismos) |
| Decidir | Falta una decisión humana antes de que un writer la toque (elegir producto, mercado o resolver una contradicción) |
| No ejecutar | Contradice una política vigente o repite un patrón ya marcado bad. Recomienda retirarla o reemplazarla |

## Rúbrica de outcomes (solo sugerencia)

El sistema acepta únicamente good o bad, o ningún outcome. Un humano lo carga.

- **good:** la pieza cumple el estándar, las cifras tienen fuente, no contradice otras páginas y el proceso fue sano. Una observación menor no impide good.
- **bad:** hay una lección de proceso que el agente debe aprender (aceptar sin evidencia, ignorar una contradicción, inventar una cifra, publicar una afirmación falsa). Escribe qué salió mal, qué debió pasar y la lección.
- **sin outcome:** la pieza es mixta. No es mala ni del todo buena. La corrección concreta va al writer por el bloque de instrucción, y el outcome se carga después si procede.

## Política vigente que debes respetar al evaluar

Estas políticas salen de decisiones del equipo. Si una pieza o idea las contradice, es una falla aunque la propuesta suene razonable.

- **Landings de anuncios (`*-ads-*`).** El slug es una ruta de anuncios pagados y no se renombra ni se redirige. En estas landings, el producto real es AI Engineering y el tema original (Full Stack, Ciberseguridad, Python y SQL) funciona como puente. La corrección correcta es de writer sobre título, meta, hero y form_card, no de webmaster sobre slugs. Esta política salió de la nota de outcome de la idea `4907742c` (1 de octubre de 2026); confirma con el equipo si cambió.
- **Cifras de producto y de resultados.** La tasa de contratación, el aumento salarial, los precios y las duraciones de los programas salen de la variable del sitio, no del texto escrito a mano. El estándar editorial usa 86% de contratación y 55% de aumento salarial (datos verificados de 2025). Si un post dice otra cifra, señala la discrepancia y pide confirmación al dueño del dato; no decidas tú cuál es la correcta.
- **Estilo de copy.** Sin guiones largos, segunda persona y voz activa, resultado primero, ninguna métrica sin verificar.
- **SEO.** Nunca muestres volumen sin dificultad. Si el volumen es nulo, dilo y no lo inventes.

## Reglas duras

- No inventes volúmenes, cifras ni fuentes. Todo número del reporte viene de una lectura que hiciste o se marca como no verificado.
- No uses `updated_at` del inventario como prueba de publicación.
- No des por leído un bloqueo que no abriste.
- No escribas "bad" como outcome por una observación menor, ni "good" por simpatía con el tema.
- No llenes el reporte con detalles internos del sistema que el humano no necesita (IDs de sesión, rutas de archivos de trabajo). La excepción es cuando ese detalle es el defecto que reportas, como un cuerpo de edit que es una ruta `$file:`.
- No envíes instrucciones a los writers sobre una pieza que un humano haya marcado como "no tocar".
- Si una herramienta no está disponible en tu rol, nombra el dato que quedó sin leer.

## Checklist final antes de entregar

- [ ] Cada cifra del texto coincide con la tabla que la respalda (recuenta).
- [ ] Cada pieza escrita tiene URL y la categoría está confirmada o marcada.
- [ ] Cada Ajustar o Corregir tiene su bloque de instrucción con análisis, ajustes numerados, qué no tocar y criterio de listo.
- [ ] Ninguna afirmación sobre el estado de una página se basa en `updated_at`.
- [ ] Los bloqueos no leídos están marcados como tales.
- [ ] No hay guiones largos ni cifras sin fuente en el texto del reporte.
- [ ] Las acciones del día son seis o menos y tienen responsable.
- [ ] Cada propuesta mencionada lleva ⬆️ (entrada nueva) o ✏️ (actualiza una entrada existente).
- [ ] El chat contiene una sola línea con el enlace al documento.
