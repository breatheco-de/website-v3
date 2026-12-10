# Ejemplo de reporte

Este es el primer reporte real, del 1 de octubre de 2026. Por ser el primero, usa el acumulado del sitio y no una ventana de 24 horas. Úsalo para copiar el formato, el nivel de detalle y el tono. Los datos (IDs, cifras y URLs) son de ese día; en un reporte diario real se reemplazan por los de la ventana.

Se omite la sección final "Cómo generar este reporte", porque es el contenido de `SKILL.md`.

Contenido:

1. Resumen ejecutivo
2. Actividad por agente
3. Aceptado y escrito
4. En espera
5. Bloqueado
6. Rechazado y retirado
7. Ideas aceptadas sin edit
8. Análisis y opinión pieza por pieza
9. Instrucciones de ajuste para los writers
10. Alertas transversales y acciones sugeridas

---

# Reporte diario de agentes de contenido (4geeks.com)

1 oct 2026

## Resumen ejecutivo

Hoy hay 25 ideas aceptadas que ningún writer ha escrito y 37 propuestas bloqueadas, y el último edit terminado es del 29 de septiembre (19:44 UTC). Las cifras son del total acumulado del sitio al 1 de octubre de 2026, porque este es el primer reporte y no hay un corte diario previo.

| Tipo | Abiertas | Terminadas | Rechazadas | Retiradas | Total |
| --- | --- | --- | --- | --- | --- |
| Ideas | 7 | 132 | 17 | 227 | 383 |
| Edits | 32 | 171 | 24 | 77 | 304 |
| Notas | 0 | 13 | 0 | 1 | 14 |
| **Total** | **39** | **316** | **41** | **305** | **701** |

De las 39 abiertas, 37 están bloqueadas, 1 espera re-revisión y 1 no tiene feedback. De las 662 propuestas cerradas (terminadas, rechazadas y retiradas) solo 12 tienen outcome cargado: 7 good y 5 bad. Las otras 650 no tienen revisión humana.

**Tres puntos que requieren decisión**

1. **Escribir las ideas aceptadas.** Hay 12 arreglos de 404 que son solo redirects, y 6 de ellos reciben tráfico de anuncios pagados. Es la deuda más barata de cerrar.
2. **Destrabar los bloqueos por lotes.** 14 de los 30 edits bloqueados son el mismo arreglo de `sections[]` sobrante, y 2 de ellos ya figuran como fallidos.
3. **Cargar outcome en dos ideas que repiten un patrón ya marcado como bad.** La idea `0a5df8f0` (webmaster renombra slugs de landings de ads) y `53fef405` (carne-joven) siguen sin revisión y repiten el patrón de `4907742c`, ya marcada bad.

## Actividad por agente

Los ideators y auditores proponen más rápido de lo que los writers escriben: hay 25 ideas aceptadas sin escribir, frente a 19 edits de contenido terminados entre el 26 de septiembre y el 1 de octubre.

| Agente | Rol y modelo | Qué hizo | Estado hoy |
| --- | --- | --- | --- |
| Ideators de demanda | seo_specialist, Grok (ideator-future-demand, ideator-current-demand, ideator-refresh-tier) | Propusieron los temas de los posts nuevos y refreshes de la semana. El 30 sep sumaron 5 ideas: ChatGPT Dots EN, Muse for Small Business, Sonnet 5.5 ES, Copilot ES, refresh de MCP ES | 5 aceptadas sin escribir. 2 abiertas bloqueadas (ChatGPT Dots ES, Xirp con Pi) |
| Auditor de landings | seo_specialist, xai/grok-4 (source: landing-auditor) | 9 ideas en un solo día (30 sep) sobre mercado, SKU y copy de landings | 8 aceptadas sin edit. 1 abierta bloqueada (carne-joven) |
| Diagnóstico de 404 | seo_specialist y copy_editor, Grok (diagnostics_404_and_runtime_errors) | 15 ideas de URL rotas, varias con tráfico de anuncios pagados (gclid) | 12 aceptadas sin escribir. 3 abiertas bloqueadas |
| Writers TOFU, MOFU y BOFU | copy_editor y seo_specialist, Grok (writer_tofu, writer_mofu, writer-bofu) | 19 edits de contenido terminados: 11 TOFU, 5 BOFU y 3 MOFU | 8 edits abiertos bloqueados |
| Refresh de salarios y frameworks | copy_editor, xai/grok-4 | 2 refreshes terminados (Colombia y España, 26 y 27 sep) | 6 edits abiertos bloqueados |
| Site fixer | layout_editor, Grok (site_fixer) | 7 redirects terminados el 29 sep | 1 redirect bloqueado |
| Mantenimiento SEO | publisher y seo_specialist (Claude Sonnet 4.5 y 5), layout_editor (Sonnet 5) | 19 arreglos terminados el 28 y 29 sep: metas truncados, funnel, autores y sections[] sobrante | 14 arreglos de sections[] bloqueados |
| Traductor | translator, DeepSeek v4.1 flash | 4 refreshes terminados el 27 sep. Al menos 6 ideas legacy rechazadas el 24 y 25 sep | 1 edit y 1 idea abiertos bloqueados |
| Layout editor | layout_editor, Claude Opus 5.5 | 2 edits de la landing `domina-la-ia` (29 sep) | Terminados |
| Editores de landings AI Fluency | content_editor y copy_editor, Claude Sonnet 4.5 | 2 edits abiertos hoy sobre `ai-fluency-resume-vsl` y `ai-fluency-on-resume` | 1 sin feedback y 1 esperando re-revisión |

El usuario `alesanchezr` aparece como proponente de todo porque los agentes actúan bajo su cuenta. Para saber quién es el agente real hay que leer `proposer_actor` (rol, modelo y cliente).

## Aceptado y escrito

Entre el 26 de septiembre y el 1 de octubre se escribieron 17 posts: 7 nuevos y 10 refreshes, todos con contenido en vivo, aunque el campo `updated_at` del inventario no lo refleje. Siete están listos para dejarse como están, nueve necesitan ajustes (uno con prioridad) y uno necesita corrección.

| Pieza | Tipo | Idea propuesta por | Escrita por | Veredicto |
| --- | --- | --- | --- | --- |
| [What Is RAG?](https://4geeks.com/en/blog/ai-tools/what-is-rag) | Nuevo EN, 29 sep | ideator-current-demand | writer TOFU | Ajustar |
| [Claude Sonnet 5.5: Everyday Work](https://4geeks.com/en/blog/ai-tools/claude-sonnet-5-5-everyday-work) | Nuevo EN, 29 sep | ideator-future-demand | writer BOFU | Publicar |
| [Review AI generated code](https://4geeks.com/en/blog/ai-engineer/review-verify-ai-generated-code) | Nuevo EN, 29 sep | ideator-future-demand | writer MOFU | Publicar |
| [AI Agent Memory](https://4geeks.com/en/blog/ai-tools/ai-agent-memory-how-it-works) | Nuevo EN y ES, 29 sep | ideator-future-demand | writer TOFU | Ajustar |
| [Gemini text to speech](https://4geeks.com/en/blog/ai-tools/gemini-3-8-flash-tts-voice-agents) | Nuevo EN y ES, 29 sep | ideator-future-demand | writer TOFU | Publicar |
| [AI Automation Course](https://4geeks.com/en/blog/ai-tools/ai-automation-course) | Nuevo EN 28 sep, ES 29 sep | ideator-future-demand | writer BOFU | Ajustar |
| [ChatGPT prompts for work](https://4geeks.com/en/blog/ai-tools/chatgpt-prompts-for-work) | Nuevo EN, 28 sep | ideator-current-demand | writer TOFU | Publicar |
| [CopilotKit OpenBot](https://4geeks.com/en/blog/ai-tools/what-is-copilotkit-openbot) | Refresh EN, 29 sep | refresh-researcher | writer TOFU | Publicar |
| [Senior full stack developer salary](https://4geeks.com/en/blog/full-stack-developer/senior-full-stack-developer-salary) | Refresh EN, 29 sep | refresh-researcher | writer MOFU | Publicar |
| [Best online coding bootcamp](https://4geeks.com/en/blog/online-coding-bootcamp/best-online-coding-bootcamp) | Refresh EN, 28 sep | ideator-current-demand | writer BOFU | Ajustar |
| [Are coding bootcamps worth it](https://4geeks.com/en/blog/coding-bootcamp/are-coding-bootcamps-worth-it) | Refresh EN, 28 sep | ideator-future-demand | writer BOFU | Corregir |
| [Best AI coding agents](https://4geeks.com/en/blog/ai-tools/best-ai-coding-agents) | Refresh EN, 29 sep | ideator-future-demand | writer MOFU | Ajustar |
| [How to set up Grok Bot](https://4geeks.com/en/blog/ai-tools/how-to-set-up-grok-bot) | Refresh EN, 29 sep | refresh-researcher | writer TOFU | Ajustar |
| [What is a full stack developer](https://4geeks.com/en/blog/full-stack-developer/full-stack-developer) | Refresh EN, 29 sep | refresh-researcher | writer TOFU | Publicar |
| [What is an MCP server](https://4geeks.com/en/blog/ai-tools/what-is-an-mcp-server) | Refresh EN, 29 sep | ideator-current-demand | writer TOFU | Ajustar |
| [Learn about artificial intelligence](https://4geeks.com/en/blog/ai-tools/learn-about-artificial-intelligence) | Refresh EN, 27 sep | traductor (Claude Sonnet 4.5) | traductor (DeepSeek) | Ajustar con prioridad |
| [Qué es Xirp, de Spotify](https://4geeks.com/es/blog/herramientas-ia/que-es-xirp-spotify) | Refresh ES, 29 sep | refresh-researcher | writer TOFU | Ajustar |

Las versiones en español de memoria de agentes, Gemini y el curso de automatización existen, pero la herramienta no resolvió su categoría en la URL (`/es/blog/{categoría}/{slug}`). Hay que confirmarla antes de enlazarlas.

**Otros edits terminados sin post nuevo.** El site fixer cerró 7 redirects el 29 sep: `ai-engineering-new` hacia el programa AI Engineering, el slug duplicado de Buzz, `blog-en-espanol` hacia la página del blog, `course/full-stack-web-development` hacia el programa Full Stack, `geekpal-new`, tres rutas de Santiago hacia `location/santiago-chile` y un landing de México hacia `4geeks-others-mexico`. El layout editor (Opus 5.5) creó y reordenó la landing `domina-la-ia`. El mantenimiento SEO cerró 19 arreglos de metas, funnel, autores y `sections[]`.

## En espera

Solo 2 edits esperan revisión sin bloqueos, y los dos son landings de AI Fluency creadas hoy con el mismo guion de video.

| Propuesta | Página | Agente | Estado | Creada |
| --- | --- | --- | --- | --- |
| `0007b55b` | Landing `ai-fluency-resume-vsl` (EN) | content_editor, Claude Sonnet 4.5 | Sin feedback | 1 oct, 15:04 UTC |
| `7d21cd51` | Landing `ai-fluency-on-resume` (EN) | copy_editor, Claude Sonnet 4.5 | Esperando re-revisión | 1 oct, 14:38 UTC |

Ambos títulos dicen "Populate ... (José/career-pivot VSL)" sobre dos slugs distintos. Puede ser una duplicación de landing, y conviene que el revisor confirme cuál es la canónica antes de aplicar cualquiera de las dos.

## Bloqueado

Hay 37 propuestas bloqueadas (30 edits y 7 ideas) y casi la mitad de los edits son un mismo arreglo repetido 14 veces. Solo pude leer el motivo de un bloqueo en esta ronda, así que el resto va marcado como pendiente de lectura.

| Grupo | Cantidad | Propuestas | Motivo conocido | Qué falta |
| --- | --- | --- | --- | --- |
| Arreglos de estructura de draft (`sections[]` sobrante y ATTACHED_DRAFT_STRUCTURE) | 14 | `777c8d33`, `38c83cdd`, `fb68ab61`, `9db62c89`, `30248371`, `ca208fe5`, `bc844a00`, `ac13d53c`, `08024d13`, `86771050`, `f7a4bce8`, `805f3142`, `7147b565`, `b0c2e024` | Pendiente de leer. Dos figuran como fallidos (`777c8d33` y `b0c2e024`) y tres tienen 2 bloqueos abiertos | Leer un bloqueo y resolver el lote completo. El mismo arreglo se cerró bien el 28 sep, así que la causa debe ser común |
| Posts nuevos de writers | 5 | `5c17aa31` (ES prompt Gemini), `97540e4f` (ES cursos de IA gratis), `f3d5cd2c` (EN free AI courses), `02a94a67` (Copilot EN), `79aed0d6` (AI teammates, 2 bloqueos) | Pendiente de leer | Que el autor revise y pase a re-revisión |
| Refreshes de contenido | 5 | `ab21d770` (best-ai-coding-agents), `d4efb0f7` (OpenBot ES, 2 bloqueos), `4a5e3599` (junior salary BLS), `81db5c9d` (máster IA), `6e0dde6f` (redirect cursos-de-ia) | `ab21d770`: el cuerpo del draft es el texto literal de una ruta de archivo, no el artículo, y repite la elegibilidad errónea de Grok Bot. Los otros, pendientes | `ab21d770`: pegar el markdown real y corregir Grok Bot contra la página oficial |
| Refreshes de salarios y frameworks | 6 | `cf12d886` (Argentina), `4b5daac5` y `892fa8c5` (España), `e849ef4e` (México), `e8a4ce46` (Alemania), `95f872a5` (frameworks frontend) | Pendiente de leer. Tres tienen un bloqueo ya resuelto | Que el autor revise las fuentes (CESSI, Randstad, Computrabajo, Stepstone, Tecnoempleo) |
| Ideas abiertas | 7 | `3168c311` (AI Bootcamp), `e6c5dd27` (carne-joven, solo writer), `e949eb65` (ChatGPT Dots ES), `4e6bc30b` (landing coding-school), `191278f0` (ejercicio de requests), `bf9f385b` (redirect data-science), `6dac0830` (Pi en Xirp EN) | Pendiente de leer | Aceptar, reescribir o rechazar |

**Un bloqueo que ya afecta lo publicado.** La versión viva de `best-ai-coding-agents` dice que Grok Bot solo se incluye con Cursor Ultra y Teams Premium. El revisor comprobó que la página oficial lo incluye también con SuperGrok y los planes Cursor Pro, Pro+ y Teams Standard, y `how-to-set-up-grok-bot` ya dice lo segundo. Hoy las dos páginas publicadas se contradicen.

## Rechazado y retirado

No hay rechazos nuevos desde el 25 de septiembre. Las 6 más recientes son ideas legacy del traductor (DeepSeek) cerradas ese día por flojedad de diferenciación, y dos de ellas citaban cifras mal atribuidas.

| Idea | Motivo | Por qué se cerró |
| --- | --- | --- |
| Structured outputs para LLM | bad_idea | El SERP son docs oficiales de OpenAI, Claude y LangChain, y el borrador no tenía un activo propio |
| Seguridad en el desarrollo de IA 2026 (ES) | bad_idea | La consulta era "desarrollo ia" pero el título y el slug hablaban de seguridad. El dato del 82% no tenía fuente |
| AI Engineering Degree | bad_idea | El SERP son universidades que otorgan el título y no hay un activo que no puedan copiar |
| Best AI tools para tu presupuesto | duplicate_weaker | Ya existían tres páginas hermanas del mismo clúster |
| Cloudflare AI Tools | bad_idea | Asignaba 40.500 búsquedas mensuales a una frase que no las tiene (el volumen era de "ai tools") |
| Why becoming a software developer | duplicate_weaker | Duplicaba el pilar de full stack y sus hermanos |

El total de rechazadas es 41 (17 ideas y 24 edits). De las 305 retiradas no leí el motivo en esta ronda. En los reportes siguientes conviene mostrar cuántas se cerraron cada día y por qué razón (`close_reason`).

## Ideas aceptadas sin edit

De las 25 ideas aceptadas que nadie ha escrito, 6 afectan tráfico pagado o anuncios rotos, 2 son lanzamientos que pierden valor cada día y 4 necesitan una decisión antes de que un writer las toque. El resto es trabajo directo. Las visitas son del contador de 7 días de cada brief.

| Prioridad | Idea | Página o pieza | Acción pendiente | Aceptada |
| --- | --- | --- | --- | --- |
| Alta | `2e826ed9` | `/landing/tech-coding-bootcamps-financing` | Redirect a `/en/financing` y cambiar el destino de los ads de Facebook y Google (6 visitas) | 25 sep |
| Alta | `43b8ecbf` | `/self-paced` | Redirect al programa AI Flex (29 visitas) | 29 sep |
| Alta | `de652d8a` | `/es/blog/landing/aprende-a-programar-mexico` | Redirect a la landing de México y cambiar el anuncio de Google (4 visitas con gclid) | 29 sep |
| Alta | `8a162cc6` | Descargable `guia-de-python` (ES) | Crear el lead magnet, redirect y retargetear ads (8 visitas con gclid) | 29 sep |
| Alta | `613a51b1` | Landing `coding-course` (EN) | Crear landing de decisión para full stack (7 visitas con gclid) | 30 sep |
| Alta | `5d53d4a2` | `/en/blog/ai-tools/ai-tools-guide` | Redirect al hub y corregir el enlace en `cumora` (17 visitas) | 29 sep |
| Alta | `8d305cab` | Post ChatGPT Dots (EN) | Escribir el explainer mientras dure el lanzamiento | 30 sep |
| Alta | `be9e8763` | Post Muse for Small Business (EN) | Escribir el spoke mientras dure el lanzamiento | 30 sep |
| Media | `8806fbfe` | ES `ai-engineer-jobs` | Redirect a la versión EN | 28 sep |
| Media | `cf04104d` | `how-much-does-a-full-stack-developer-earn` | Redirect a `salary-2024` y corregir enlace | 30 sep |
| Media | `3897e4f8` | `why-becoming-a-software-developer` | Redirect al post de buena decisión y corregir enlace | 30 sep |
| Media | `fc8cbd76` | ES `ai-software-engineer` | Redirect a la versión EN y corregir enlace | 30 sep |
| Media | `34b913bb` | ES `ai-engineer` | Redirect a la versión EN | 30 sep |
| Media | `2af41c52` | Post ES `como-convertirse-en-desarrollador-full-stack` | Crear el post y luego el redirect (10 visitas) | 30 sep |
| Media | `a77debe4` | ES `que-es-y-como-funciona-el-model-context-protocol` | Reescribir para "qué es un mcp" (1.000 búsquedas al mes, competencia baja según OpenRush) | 28 sep |
| Media | `90f3908b` | Copilot Home, Code y Autopilot (ES) | Escribir. El padre EN sigue sin publicarse | 30 sep |
| Media | `84e34e9b` | Sonnet 5.5 (ES) | Escribir, citando de nuevo la fuente de Anthropic | 30 sep |
| Media | `3bf00cb8` | Landing `4geeks-others-chile` | Webmaster: cambiar `locations` a Chile | 30 sep |
| Media | `25dc4df4` | Landing `data-science-ml-argentina` | Elegir mercado (Argentina o España) y alinear ubicación y copy | 30 sep |
| Media | `250fd7ec` | Landing `ai-engineering-program-ad-mx` | `locations` a México y duración a 24 semanas, que es la del catálogo | 30 sep |
| Baja | `1bc30c5d` | Landing `ai-engineering-bootcamp-mexico` | Writer: cambiar chilenismos por español de México | 30 sep |
| Decidir | `53fef405` | Landing `carne-joven` | Elegir producto (Full Stack o AI Engineering). Mismo patrón que `4907742c`, ya marcada bad | 30 sep |
| No ejecutar | `4907742c` | Landing `full-stack-ads-es` | Outcome bad: renombrar el slug rompe los anuncios. Rehacer como ticket de writer sobre title y meta | 30 sep |
| No ejecutar | `0a5df8f0` | Landings de ads de Ciber y Python-SQL | Pide renombrar slugs, lo que la nota de outcome de `4907742c` dice que rompe los anuncios. Retirar o reemplazar | 30 sep |
| Decidir | `ba04641d` | Landings de ads de Ciber y Python-SQL (writer) | Ya marcada bad. Resolver antes la contradicción con `0a5df8f0`, que bloquea `ciberseguridad-ads-es` | 30 sep |

## Análisis y opinión pieza por pieza

Ninguna de las 17 piezas es un desastre y solo una necesita corrección antes de dejarse como está: "Are coding bootcamps worth it". Sugiero good para 6, bad para 1 y dejar las otras 10 sin outcome mientras el writer aplica los ajustes. Los 10 veredictos Ajustar o Corregir tienen su instrucción para el writer en la sección siguiente. Leí el contenido vivo de cada una; las cifras de proveedores (Anthropic, Google, Veracode, SpaceXAI) las toman los posts de fuentes que yo no verifiqué.

| Pieza | Qué hace bien | Qué falla | Veredicto | Outcome sugerido |
| --- | --- | --- | --- | --- |
| What Is RAG? | Define primero y el paso del eval set es lo mejor | Casi sin fuentes externas, y una frase suelta tras el CTA | Ajustar | Sin outcome |
| Claude Sonnet 5.5: Everyday Work | Tabla Sonnet contra Opus, fuente primaria y fecha de verificación | Falta `refresh_tier: fast`, que la idea pedía | Publicar | Good |
| Review AI generated code | Marco de 5 checks y avisa que no probó las herramientas | Volumen de 1.300 sin dificultad. Los ejemplos de HN envejecen primero | Publicar | Good |
| AI Agent Memory | Analogía clara y plan de 7 pasos | No enlaza a RAG ni MCP, cierre duplicado, sin fuentes | Ajustar | Sin outcome |
| Gemini text to speech | Guía práctica con límites y restricciones por región | Puente débil con AI Fluency y vida corta del tema | Publicar | Sin outcome |
| AI Automation Course | Comparación honesta con "wrong when" por opción | Un guion largo en el texto, encabezado "Cost (verified)" con celdas "re-check" y precios de terceros que envejecen | Ajustar | Sin outcome |
| ChatGPT prompts for work | Receta de 5 partes y 12 prompts por rol | Consulta saturada y sin nada que la diferencie | Publicar como apoyo | Sin outcome |
| CopilotKit OpenBot | Corrige a Alpha y plantilla con el costo real de correrlo | Fuentes sin enlace y estado `PUBLISHED` en mayúsculas | Publicar | Good |
| Senior full stack developer salary | Quitó la tabla sin fuente y explica por qué difieren las cifras | Volumen de 110 sin dificultad | Publicar | Good |
| Best online coding bootcamp | Tablas y "wrong when" de cada opción | Solo 3 competidores, un FAQ que expone la lógica de canibalización y un 84% por verificar | Ajustar | Sin outcome |
| Are coding bootcamps worth it | Estructura clara de decisión | "Más de 3.000 entrevistas" y "25% / 75%" sin fuente, texto interno visible y 84% frente al 86% del estándar | Corregir | Bad |
| Best AI coding agents | Honesto con fechas y señala que dos fuentes dan cifras distintas | Elegibilidad de Grok Bot incorrecta y un refresh más nuevo bloqueado | Ajustar | Sin outcome |
| How to set up Grok Bot | Práctico, con errores reales de usuarios | Sin fecha de verificación y contradice al post anterior | Ajustar | Sin outcome |
| What is a full stack developer | Pilar claro, BLS con fecha y hub completo | Sin volumen ni dificultad | Publicar | Good |
| What is an MCP server | Argumento propio, código y datos de primera mano | "97 millones de descargas" y "10.000 servidores" sin fuente, y el PDF del CTA es una URL pública | Ajustar | Good |
| Learn about artificial intelligence | La mitad superior se apoya en OECD y NIST | El bloque añadido por el traductor es genérico y afirma sin fuente (Andrew Ng, "1 a 2 años"). Apunta a 9.900 búsquedas pero abre con definiciones | Ajustar con prioridad | Sin outcome |
| Qué es Xirp, de Spotify (ES) | Desmonta cifras virales con datos | H1 duplicado, "encontré", una frase del brief en el texto y lista de agentes distinta a la comparativa EN | Ajustar | Sin outcome |

**Las ideas del día.** ChatGPT Dots (`8d305cab`) está bien documentada, con fuentes primarias, kill line y demanda anticipada declarada, y ya tiene outcome good. La idea de ads `ba04641d` quedó bad por no traer baseline de rendimiento. La nota de `4907742c` (bad) fija la política: IA es el producto, Full Stack es el puente y los slugs no se tocan. Con esa regla, `0a5df8f0` y `53fef405` repiten el patrón y conviene frenarlas antes de que un fixer las ejecute.

## Instrucciones de ajuste para los writers

Las 10 piezas con veredicto Ajustar o Corregir llevan aquí su análisis y los cambios exactos, escritos para que el orquestador envíe cada bloque tal cual al writer indicado. En todos los casos, una cifra entra al texto solo con fuente enlazada o desde una variable del sitio; si no hay ninguna de las dos, se quita.

### What Is RAG?

https://4geeks.com/en/blog/ai-tools/what-is-rag · **Writer:** TOFU

**Análisis.** La definición y el recorrido de 5 pasos son correctos y el paso del eval set es lo más valioso. El problema es que el post gira casi por completo alrededor del programa y su monorepo, y no cita ninguna fuente externa, así que le cuesta ganar autoridad frente a la documentación de los proveedores. Antes de editar, revisar el SERP actual de la consulta.

**Qué ajustar**

1. Añadir 2 o 3 fuentes primarias con enlace (documentación de un proveedor y una guía técnica) para la definición y para la comparación con fine-tuning.
2. Añadir un párrafo corto con un ejemplo concreto de chunking, embeddings y recuperación que funcione sin depender del programa.
3. Enlazar a `ai-agent-memory-how-it-works` y a `what-is-an-mcp-server`.
4. Borrar la frase suelta "Want a structured path with someone to guide you?" que aparece después del CTA, y dejar un solo enlace al comparador de programas.

**No tocar:** el recorrido de 5 pasos, el paso del golden eval set y la tabla RAG contra fine-tuning.

**Listo cuando:** hay al menos 2 enlaces externos primarios y 2 internos, y no queda ninguna frase repetida.

### AI Agent Memory

https://4geeks.com/en/blog/ai-tools/ai-agent-memory-how-it-works · **Writer:** TOFU

**Análisis.** Es una guía muy clara (la analogía de la hoja de papel y el plan de 7 pasos funcionan), pero está aislada: no enlaza a posts hermanos, cierra con dos frases casi idénticas que invitan a ver los programas y no cita ninguna fuente, aunque nombra herramientas como Mem0, Zep, Letta y Cognee.

**Qué ajustar**

1. Enlazar a `what-is-rag` y a `what-is-an-mcp-server` desde los párrafos donde se habla de búsqueda por significado y de herramientas.
2. Enlazar la documentación oficial de Mem0, Zep, Letta y Cognee donde se nombran.
3. Dejar un solo cierre hacia los programas y borrar el duplicado.
4. Añadir un ejemplo mínimo de la tabla de notas (usuario, nota, fecha) como bloque de código.
5. Replicar los cambios en la versión ES (`/es/blog/{categoría}/ai-agent-memory-how-it-works`).

**No tocar:** la analogía de la hoja de papel, las dos clases de memoria y el plan de 7 pasos.

**Listo cuando:** el post enlaza a RAG y MCP, cita fuentes de las herramientas nombradas y tiene un solo cierre.

### AI Automation Course: Worth It?

https://4geeks.com/en/blog/ai-tools/ai-automation-course · **Writer:** BOFU

**Análisis.** Es una buena comparación, con "wrong when" por opción y una salida honesta hacia AI Engineering. Tiene cuatro defectos de forma: un guion largo en la frase "region—re-check", el encabezado "Cost (verified)" sobre celdas que dicen "re-check", el título interno "Thinner searches this page also answers" y el precio de AI Fluency escrito a mano en el cuerpo, que se desfasa de la página del programa.

**Qué ajustar**

1. Reemplazar el guion largo por una coma o un punto.
2. Renombrar la columna "Cost (verified)" a "Cost (checked 2026-09-28)" y dejar las celdas de Coursera y Udemy como "Varies by plan".
3. Renombrar el H2 "Thinner searches this page also answers" por un título pensado para el lector, por ejemplo "Related questions".
4. Tomar el precio de AI Fluency de la variable del sitio y no escribirlo a mano. Si no existe esa variable, pedir al orquestador una nota para crearla.
5. Añadir al pie la fecha en que hay que revisar los precios de terceros (30 días).
6. Replicar los cambios en la versión ES.

**No tocar:** la estructura de tres caminos, los "wrong when" y la ruta hacia AI Engineering.

**Listo cuando:** no hay guiones largos, ninguna columna dice "verified" sobre celdas sin verificar y el precio de AI Fluency sale de la variable.

### Best Online Coding Bootcamp in 2026

https://4geeks.com/en/blog/online-coding-bootcamp/best-online-coding-bootcamp · **Writer:** BOFU

**Análisis.** Compara con tablas y dice cuándo 4Geeks no es la opción. Es corto para la consulta: solo FreeCodeCamp, Fullstack Academy y Flatiron. Una pregunta del FAQ ("Where should I go for how to choose criteria vs best lists?") explica la lógica de canibalización con otra página, que es una nota interna visible al lector. Además el 84% de contratación no coincide con la cifra del estándar editorial (86%).

**Qué ajustar**

1. Borrar esa pregunta del FAQ y mantener el enlace a `choosing-coding-bootcamp` dentro del cuerpo.
2. Confirmar la tasa de contratación con el dueño del dato y tomarla de la variable del sitio; no dejar un 84% escrito a mano.
3. Ampliar la tabla de 3 a 5 o 6 programas, cada uno con fuente y fecha de verificación. Si un precio no es público, decirlo en la celda; no estimarlo.
4. Replicar en el FAQ la misma cifra de contratación.

**No tocar:** los cinco criterios de "best", la sección "Who each path suits" y los términos del Job Guarantee.

**Listo cuando:** no hay notas internas, la cifra de contratación coincide con la variable y la tabla tiene al menos 5 programas con fuente.

### Best AI Coding Agents in 2026

https://4geeks.com/en/blog/ai-tools/best-ai-coding-agents · **Writer:** MOFU

**Análisis.** Es el post más honesto del sitio sobre fechas y fuentes, y hasta señala que dos fuentes dan cifras distintas (37,6% y 38,0%). Tiene tres problemas. La elegibilidad de Grok Bot es incorrecta: dice que solo viene con Cursor Ultra y Teams Premium, y el revisor comprobó que la página oficial incluye más planes. Xirp aparece con cuatro agentes y la documentación oficial lista cinco con Pi. Y el arranque dice "As of August 2026" cuando el resto del post está verificado hasta septiembre. La propuesta abierta `ab21d770` ya intenta un refresh, pero su cuerpo es el texto de una ruta de archivo y no el artículo, y el revisor la bloqueó.

**Qué ajustar**

1. Reenviar `ab21d770` con el markdown completo dentro del edit; el campo `content` no puede empezar por `$file:`.
2. Corregir Grok Bot contra la página oficial el día de editar: el revisor reportó SuperGrok, SuperGrok Plus, SuperGrok Heavy, Cursor Pro, Pro+, Ultra y Cursor Teams Standard y Premium. Quitar "$200/mo (Cursor Ultra)" como único precio de entrada.
3. Añadir Pi a Xirp en la tabla, el cuerpo y el changelog, con la fuente de la documentación oficial.
4. Cambiar "As of August 2026" por la fecha vigente y actualizar "Last verified".
5. Mantener las novedades de `ab21d770` (GPT-6.1 Sol, Sonnet 5.5 para código y Android Studio) solo si cada dato tiene fuente primaria.

**No tocar:** el aviso de que los benchmarks son del proveedor y la nota de la diferencia entre 37,6% y 38,0%.

**Listo cuando:** Grok Bot coincide con `how-to-set-up-grok-bot`, Xirp lista cinco agentes y el cuerpo del edit es texto real.

### How to Set Up Grok Bot

https://4geeks.com/en/blog/ai-tools/how-to-set-up-grok-bot · **Writer:** TOFU

**Análisis.** Es práctico: empieza con un solo bot, usa errores reales de usuarios con sus fuentes y trae tres prompts listos. Es el único post de la serie sin fecha de verificación, y su elegibilidad de planes contradice a la de `best-ai-coding-agents`.

**Qué ajustar**

1. Añadir una nota "Last verified" con la fecha, como en los otros posts de la serie.
2. Confirmar la elegibilidad de planes contra la página oficial y dejar el texto idéntico al de `best-ai-coding-agents` una vez corregido.
3. Comprobar contra la documentación oficial las versiones mínimas de iOS, iPadOS y Android que menciona, o quitarlas.

**No tocar:** el consejo de empezar con un solo bot, la sección de cinco errores y los tres prompts.

**Listo cuando:** tiene fecha de verificación y los dos posts dicen lo mismo sobre los planes.

### What Is an MCP Server?

https://4geeks.com/en/blog/ai-tools/what-is-an-mcp-server · **Writer:** TOFU

**Análisis.** Es el post con más aporte propio: argumenta que el valor está en las reglas entre funciones, incluye código y usa datos de primera mano. Tiene tres cosas por resolver. Dos cifras externas sin fuente ("más de 10.000 servidores públicos" y "97 millones de descargas mensuales"). El CTA del descargable devuelve la URL pública del PDF en `success.url`, así que cualquiera puede saltarse el formulario. Y el SEO no tiene `refresh_tier`.

**Qué ajustar**

1. Enlazar una fuente primaria con fecha para las dos cifras externas, o quitarlas del cuerpo y del FAQ.
2. Cambiar el CTA para que el PDF se envíe por correo y la página no exponga su URL. Si el writer no puede cambiarlo, el orquestador abre el pedido para el rol que sí pueda.
3. Definir `seo.refresh_tier` (hoy vacío). Sugiero `fast`, porque el protocolo cambia rápido.

**No tocar:** el argumento central, el ejemplo de código y el caso empresarial con sus cifras propias (606 URL, 229 issues verificados, 4,4% reabiertos).

**Listo cuando:** cada cifra externa tiene fuente o se quitó, el PDF no se ve en la configuración pública y el tier está definido.

### Learn About Artificial Intelligence (prioridad)

https://4geeks.com/en/blog/ai-tools/learn-about-artificial-intelligence · **Writer:** TOFU (reescribe el bloque que añadió el traductor)

**Análisis.** Apunta a la consulta con más volumen de todo el lote (9.900 al mes, dificultad 50) pero está construido al revés. Abre con definiciones de OECD y NIST cuando quien busca "learn about AI" quiere un camino, y la parte práctica queda al final. Ese bloque final, "How Do I Learn Artificial Intelligence?", cambia de voz y afirma sin fuente: "recomendado por Andrew Ng", "10 a 20 horas por semana" y "1 a 2 años". Además repite cuatro veces la distinción entre usar un modelo y entrenarlo.

**Qué ajustar**

1. Reordenar: respuesta primero. Abrir con 3 a 5 pasos concretos para empezar, y mover las definiciones de OECD y NIST a una sección corta de definición.
2. Quitar la frase "That is the win:" y reescribir el arranque en segunda persona.
3. En el bloque del traductor, citar con enlace o borrar la mención a Andrew Ng y las cifras de horas y años.
4. Dejar la distinción entre usar un modelo y entrenarlo en un solo lugar, no en cuatro.
5. Unificar la voz de todo el post con la de la mitad superior.

**No tocar:** las definiciones citadas de OECD y NIST con sus enlaces, la tabla "What AI is not" y la lista "Start here / Skip or wait".

**Listo cuando:** la primera pantalla responde cómo empezar, todas las cifras tienen fuente o se quitaron, y el tono es uniforme.

### Qué es Xirp, el entorno de desarrollo agéntico de Spotify (ES)

https://4geeks.com/es/blog/herramientas-ia/que-es-xirp-spotify · **Writer:** TOFU

**Análisis.** Desmonta con datos las cifras virales (el "99% a diario" y la diferencia entre 1.300 y "miles" de ingenieros), y esa es su mayor virtud. Tiene tres rastros del proceso de escritura que el lector no debería ver: un H1 dentro del cuerpo que duplica el título, la frase "encontré un solo comentario" y la frase "El escepticismo que originó este artículo, sorpresa y confusión ante que Spotify haga un entorno de desarrollo agéntico...", que viene del brief.

**Qué ajustar**

1. Borrar el H1 (`# Qué es Xirp...`) del inicio del cuerpo.
2. Cambiar "encontré un solo comentario" por una redacción impersonal, por ejemplo "el único comentario de uso real que consta".
3. Borrar la frase "El escepticismo que originó este artículo..." y conservar el resto del párrafo.

**No tocar:** la comprobación de las cifras de adopción, la sección de arquitectura (tmux y git worktree) y la tabla de alternativas.

**Listo cuando:** no queda H1 duplicado ni ninguna frase del brief en el texto.

### Are Coding Bootcamps Worth It in 2026? (corregir)

https://4geeks.com/en/blog/coding-bootcamp/are-coding-bootcamps-worth-it · **Writer:** BOFU

**Análisis.** Tiene una estructura de decisión clara, pero es la pieza con más problemas. Incluye cifras propias sin fuente ("más de 3.000 entrevistas de admisión" y "el bootcamp es el 25% del resultado y el 75% lo que sigues haciendo"), un rango de precios de la competencia sin cita y una afirmación sobre hilos de HN sin enlace. Deja notas internas a la vista: "Older marketing (and older versions of this page)" y la frase sobre las búsquedas delgadas que "pertenecen a esta misma página, no a otra URL", tanto en el cuerpo como en el FAQ. Y usa 84% de contratación frente al 86% del estándar editorial.

**Qué ajustar**

1. Para "más de 3.000 entrevistas" y "25% / 75%": el orquestador pregunta al dueño del dato por la fuente. Sin fuente, se quitan.
2. Reemplazar el 84% por la cifra de la variable del sitio, una vez confirmada la vigente; revisar también el 55% de aumento salarial.
3. Citar con enlace el rango de $10.000 a $30.000 y la referencia a HN, o quitarlos.
4. Reescribir "Older marketing (and older versions of this page)..." en voz de lector, por ejemplo "Some sources still say no reputable bootcamp offers a job guarantee. 4Geeks offers an optional one...".
5. En la sección "Is learning to code still worth it?", quitar la frase "Thin searches for ... belong on this same decision page, not as a separate URL" y conservar el resto. Hacer lo mismo con la frase equivalente en la respuesta del FAQ ("That thinner question belongs on this same decision page, not a separate URL").

**No tocar:** la sección "When it is worth it", los términos del Job Guarantee y el flujo "How to decide in one sitting".

**Listo cuando:** no queda ninguna cifra sin fuente ni comentario interno, y la tasa de contratación coincide con la variable.

## Alertas transversales y acciones sugeridas

Hay cinco alertas que cruzan varias piezas y seis acciones para hoy, ordenadas por lo que cuesta no hacerlas.

**Alertas**

1. **Notas internas en el texto del lector.** Aparecen en `are-coding-bootcamps-worth-it`, `best-online-coding-bootcamp` y `que-es-xirp-spotify`: lógica de canibalización de SEO, historia de versiones y una frase del brief.
2. **Dos cifras de contratación.** Los posts de bootcamps dicen 84% y el estándar editorial usa 86%. Hay que confirmar cuál está vigente en la página del programa y unificarlo.
3. **Grok Bot se contradice entre dos posts publicados.** `best-ai-coding-agents` limita el plan a Cursor Ultra y Teams Premium; `how-to-set-up-grok-bot` lo amplía. El revisor ya confirmó que la segunda es la correcta.
4. **El borrador de `ab21d770` reemplazaría el artículo por una ruta de archivo.** El revisor lo bloqueó, pero es un riesgo que el orquestador debe vigilar en todos los edits cuyo campo `content` empiece por `$file:`.
5. **`updated_at` del inventario no es prueba de publicación.** `full-stack-developer` figura como actualizado en 2023 y tiene datos de mayo de 2025.

**Acciones sugeridas**

1. Asignar a un writer los 6 redirects y recreaciones con tráfico pagado (sección Ideas aceptadas sin edit).
2. Retirar o reemplazar `0a5df8f0` y decidir `53fef405` antes de que un fixer las ejecute.
3. Leer un bloqueo de `sections[]` y resolver los 14 arreglos del lote.
4. Corregir `are-coding-bootcamps-worth-it` (cifras sin fuente y texto interno) y confirmar el 84% frente al 86%.
5. Reconciliar Grok Bot en `ab21d770` y en `how-to-set-up-grok-bot` con la página oficial.
6. Cargar los outcomes sugeridos: 6 good y 1 bad.

**Sobre el outcome de piezas mixtas.** El sistema solo acepta good o bad en la revisión. Para una pieza que ni es mala ni es del todo buena, la opción más honesta es dejarla sin outcome y mandar la corrección concreta al writer. Reservar bad para cuando hay una lección de proceso que el agente debe aprender, como ocurrió con `ba04641d`.
