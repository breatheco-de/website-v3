# Criterios de revisión

Contenido:

1. Orden de revisión (qué mirar primero)
2. Criterios para posts nuevos
3. Criterios para refreshes
4. Criterios para traducciones
5. Criterios para ideas
6. Criterios para redirects y 404
7. Criterios para landings de anuncios y de mercado
8. Criterios para mantenimiento
9. Coherencia entre posts publicados
10. Estilo y reglas editoriales
11. Cómo atribuir una falla
12. Marcadores de alerta (buscar con texto)

Un criterio sirve solo si puedes citarlo y señalar la evidencia. Cuando señales una falla, escribe el criterio, la evidencia (cita corta o ubicación) y el cambio que lo corrige.

## 1. Orden de revisión

Revisa en este orden. Lo primero es lo que más cuesta si está mal.

1. **Afirmaciones falsas sobre producto, plan o precio** (publicadas y verificables).
2. **Cifras sin fuente** o que contradicen una variable del sitio o el estándar editorial.
3. **Texto interno visible** para el lector (notas del brief, lógica de SEO, historia de versiones).
4. **Contradicciones con otros posts publicados.**
5. **Cuerpo roto**: referencia a archivo en vez de texto, H1 duplicado, secciones vacías.
6. **Estructura y respuesta**: responde la consulta en la primera pantalla.
7. **Fuentes y enlaces**: fuentes primarias, enlaces internos al clúster.
8. **SEO y funnel**: `main_keyword`, volumen con dificultad, `pillar_path`, `refresh_tier`, etapa y producto.
9. **Estilo**.

## 2. Posts nuevos

Un post nuevo cumple si:

- La primera frase del cuerpo responde la pregunta o define el concepto. El lector obtiene el resultado antes que el contexto.
- Cada hecho sobre un producto, una cifra o una fecha tiene fuente primaria enlazada o una variable del sitio. Los hechos que cambian rápido llevan fecha de verificación ("Last verified: …").
- Dice qué no verificó cuando aplica (por ejemplo "no probamos estas herramientas").
- Para decisiones de compra o de herramienta, incluye "mejor si / evitar si" o un equivalente.
- Enlaza a al menos dos posts del mismo clúster y al hub cuando existe. Un post sin enlaces a hermanos está aislado.
- Cita fuentes externas cuando la consulta está dominada por documentación de proveedores. Un explainer sin fuentes externas rara vez gana autoridad.
- El FAQ tiene al menos 5 preguntas con respuestas concretas y vigentes.
- En blog y how-to, el writer no es responsable de bloques o campos de CTA (`cta_banner`, `call_to_action`, `cta_secondary`, `cta.*` del FAQ). Un borrador de writer sin esos bloques no es una falla. El bloque CTA se juzga en propuestas `source:conversion-agent` (o en la página cuando Conversion ya pasó): debe corresponder a la etapa del funnel y al producto del post.
- `seo.main_keyword` está definido. Si hay volumen, aparece con dificultad. Si el volumen es nulo, el post no inventa uno. `refresh_tier` está definido para temas que cambian rápido.
- Declara `pillar_path` si pertenece a un hub, o su ausencia es intencional.

Señales de que un post nuevo es más pitch de programa que respuesta: la mayoría de las secciones giran alrededor del programa, hay dos cierres que invitan a ver programas, o no cita ninguna fuente ajena.

## 3. Refreshes

Además de los criterios de posts nuevos:

- El refresh corrige lo que la idea decía. Compara con el `close_note` de la idea.
- Lo que se añadió mantiene la voz y el nivel de evidencia del resto del post. Un bloque agregado por otro agente que cambia de registro o afirma sin fuente es una regresión aunque la idea fuera buena.
- No elimina información verificada por error ni deja fechas desfasadas (por ejemplo "As of August" en un post verificado en septiembre).
- La fecha de verificación se actualizó.
- Si el post es un pilar o tiene mucho volumen, el refresh mejora la respuesta a la consulta y no solo el copy.

## 4. Traducciones

- Mantiene el significado, las cifras y las fuentes del original. Una cifra distinta entre versiones es una falla.
- Usa el vocabulario local del brief, no un calco.
- Las fuentes primarias se citan de nuevo; no se copian cifras de terceros sin etiqueta.
- Los cambios del original posterior a la traducción se replican. Cuando el EN cambia, el ES también.
- La URL de la versión en el otro idioma tiene categoría confirmada.
- Cuando la traducción corrige algo que el original aún tiene mal, repórtalo para que el original se corrija.

## 5. Ideas

Una idea aceptable cumple:

- **Problema o demanda con evidencia.** Citas literales de las páginas afectadas, o demanda medida (volumen con dificultad) o demanda anticipada declarada como tal ("anticipated_demand") sin inventar un número.
- **Distinta de lo que ya existe.** Verificó duplicados y canibalización con páginas vivas.
- **Línea de corte medible.** "Kill if" con una condición observable (por ejemplo "sin consultas sostenidas a 90 días"), no una preferencia.
- **Funnel y producto claros.** Etapa, persona y producto.
- **Fuente primaria.** Para temas de producto o lanzamiento, la fuente oficial está citada.
- **Compatible con lo ya aceptado.** No contradice un lock, una política ni otra idea aceptada.
- **Baseline cuando toca páginas con tráfico pagado.** Para landings de anuncios, datos de rendimiento (conversión, rebote, CTR) y los keywords que las alimentan, y una revisión de coherencia entre el anuncio y el título de la landing.

Banderas rojas en una idea:

- volumen asignado a una frase distinta de la que se mide;
- cifra sin fuente en el brief;
- rationale y documentación vacíos en una idea que cambia páginas con tráfico;
- propone renombrar slugs de rutas pagadas;
- `close_note` que contradice otra idea aceptada;
- tema de lanzamiento sin kill line ni demanda declarada.

## 6. Redirects y 404

- El destino existe y responde 200 (verifícalo con la herramienta, no asumas).
- La intención del destino coincide con la del origen. Un redirect a una página "qué es" para un origen "cómo convertirse" no cumple.
- Se corrigió el enlace interno que originó el 404 cuando hay referer interno.
- Si hay tráfico pagado (gclid, utm de anuncios), el destino de los anuncios se actualizó o la acción está asignada a marketing.
- No se recrea una página que solo necesita un redirect, salvo que no exista equivalente.
- Los redirects no apuntan a páginas reservadas por otra idea aceptada.

## 7. Landings de anuncios y de mercado

- **Una sola señal de mercado.** El slug, `locations[0]`, `phone.default_country` y el copy visible indican el mismo país. Un desacuerdo envía leads al mercado equivocado.
- **Producto coherente.** `programs[]` y el campo de producto del formulario corresponden al producto real. Para `*-ads-*`, el producto real es AI Engineering y el tema original es el puente.
- **El slug no se toca.** Las rutas `*-ads-*` son destinos de anuncios pagados.
- **El copy visible sigue el puente.** Título, meta, hero y form_card prometen el puente hacia AI Engineering sin vender un producto que no se ofrece.
- **Datos consistentes con el catálogo.** Una duración o un precio en el schema y en el hero deben coincidir y salir del catálogo (por ejemplo la duración de AI Engineering).
- **Regionalismos del mercado correcto.** El copy usa el español del país del slug.
- **Sin inglés residual** en formularios de landings en español.
- **CTA de landing.** El sticky CTA y el copy visible del formulario corresponden a la promesa, al mercado y al producto. Eso lo escribe Writer: BOFU; Conversion no toca landings.

## 8. Mantenimiento

Los arreglos de estructura (por ejemplo `sections[]` sobrante, ATTACHED_DRAFT_STRUCTURE, metas truncados, funnel fuera de `_common.yml`) son correctos si:

- cambian solo el campo que dicen cambiar;
- no tocan el cuerpo ni el SEO de la página;
- el mismo arreglo se aplica igual a todas las páginas afectadas.

Si varios arreglos iguales quedan bloqueados, trátalos como un lote con causa común: lee un bloqueo y propón resolverlo para todos.

## 9. Coherencia entre posts publicados

Compara estos puntos entre posts que hablan de lo mismo. Cualquier diferencia es un hallazgo transversal:

- elegibilidad y precio de un producto (por ejemplo qué planes incluyen una herramienta);
- la lista de agentes o versiones que soporta una herramienta;
- cifras de resultados del programa (contratación, aumento salarial);
- fechas de verificación;
- descripciones de un mismo programa.

Cuando dos posts se contradicen, no elijas tú el correcto. Señala cuál tiene la fuente más reciente y qué verificó el revisor, y propone que el writer reconcilie contra la página oficial.

## 10. Estilo y reglas editoriales

- Sin guiones largos.
- Segunda persona y voz activa.
- Resultado primero.
- Ninguna métrica sin verificar. Solo cifras con fuente enlazada o variable del sitio.
- Estadísticas de resultados: solo verificadas de 2025. El estándar editorial vigente usa 86% de contratación y 55% de aumento salarial. Un post que diga otra cifra debe reconciliarse.
- Volumen de búsqueda siempre junto a dificultad.
- Etiquetas de afirmaciones de terceros: "según el proveedor" cuando la cifra viene del lanzamiento del propio proveedor.

## 11. Cómo atribuir una falla

| La falla es | El responsable es | Ejemplo |
| --- | --- | --- |
| Una idea sin baseline o con contradicción abierta | Proponente y también el revisor que aceptó | Idea de ads aceptada sin datos y con un lock vigente |
| Un número sin fuente en el texto | Writer | "3.000 entrevistas de admisión" sin fuente |
| Un bloque o campo de CTA incorrecto en blog o how-to | Ideator: Conversion | CTA de apply en un post TOFU, o un `cta_banner` que no coincide con el producto |
| Un sticky CTA o copy de formulario incorrecto en una landing | Writer: BOFU | Sticky genérico en una landing de AI Engineering |
| Un bloque agregado con otra voz | Quien lo agregó (el traductor o el writer) | Sección de preguntas genérica agregada a un post sólido |
| Una instrucción que rompe anuncios | Quien la aceptó | `close_note` que pide renombrar slugs de rutas pagadas |
| Un edit que se queda sin aplicar | El gate de despacho | Idea aceptada que nadie recogió |

El texto del outcome debe nombrar el eslabón y la lección. Un buen outcome dice qué salió mal, qué debió pasar y qué regla debe aprender el agente.

## 12. Marcadores de alerta (búsqueda por texto)

Busca estos patrones en el contenido vivo y en los drafts:

- `$file:` al inicio del campo `content`;
- "older versions of this page", "versiones anteriores de esta página";
- "belong on this same decision page", "not as a separate URL", "pertenece a esta misma página";
- "Nth piece in our … cluster", "companion pieces", "Recent cluster updates";
- "That is the win:" y otras frases de relleno que repiten el brief;
- una primera persona del redactor sobre su proceso ("encontré", "I found") en un post que habla en nombre del sitio;
- un H1 (`# `) dentro del cuerpo cuando el título ya lo da la plantilla;
- "re-check" o "varies" en una columna que dice "verified";
- una columna o frase de "verified" sin fecha;
- cifras redondas sin fuente ("más de 3.000", "97 millones") y proporciones sin fuente ("25% / 75%");
- afirmaciones sobre qué "recomienda" una persona o una fuente sin enlace;
- `success.url` de un descargable apuntando a la URL pública del archivo (permite saltarse el formulario);
- `refresh_tier` vacío en temas de movimiento rápido;
- doble cierre hacia los programas en un mismo post.
