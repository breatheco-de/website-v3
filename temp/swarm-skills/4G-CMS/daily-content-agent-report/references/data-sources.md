# Fuentes de datos y trampas del CMS

Contenido:

1. Herramientas y para qué sirve cada una
2. Filtros útiles de `list_proposals`
3. Campos que debes saber leer
4. Cómo identificar al agente real
5. Estados que parecen iguales y no lo son
6. Cómo construir la URL de una página
7. Trampas conocidas
8. Control de costo de lectura
9. Recetas

Pasa siempre `site: "4geeks.com"` en las llamadas, porque el CMS maneja varios sitios.

## 1. Herramientas

| Necesitas | Herramienta | Notas |
| --- | --- | --- |
| Totales del sitio por estado, tipo, atención y outcome | `list_proposals` sin filtros | Devuelve solo `proposal_stats`. Son cifras del sitio completo, no de la ventana |
| Lista de propuestas con filtros | `list_proposals` con `status`, `kind`, `attention`, `stalled`, `needs_review`, `query`, `sort` | Devuelve filas resumidas (sin ops ni baselines) |
| Detalle de una propuesta | `list_proposals` con `proposal_id` | Trae cierre, bloqueos, `implements_proposal_id`, entradas, diff y el contenido base. Puede ser muy pesado en edits de blog |
| Contenido de una página | `get_entry_content` con `contentType`, `slug`, `locale` | Con `variant=draft` lee el draft. Devuelve `urls`, `funnel`, `seo` y problemas de validación |
| Inventario y categoría | `list_entries` con `contentType` y `detail=true` | La categoría sale de aquí. `updated_at` no es confiable |
| Metadatos SEO y keyword | `list_entry_seo` o `get_entry_seo` | `main_keyword`, volumen, dificultad y `refresh_tier` salen del índice SEO |
| Contrato del tipo de contenido | `get_content_type_info` | Patrón de URL, campos obligatorios y estrategia del tipo |
| Actividad reciente de una página | `get_entry_activity` | Escrituras de los últimos 14 días, útil para detectar churn |
| Hechos del sitio (precios, cifras) | `list_variables` | Fuente única para tasas de contratación, precios y duraciones |

Si una herramienta no está en tu rol, dilo en el reporte y nombra el dato que no pudiste leer.

## 2. Filtros útiles de `list_proposals`

- `status`: `open`, `partial`, `finished`, `rejected`, `withdrawn`.
- `kind`: `idea`, `edits`, `notes`.
- `attention`: `blocked`, `awaiting_rereview`, `no_feedback`, `needs_author`, `escalated`.
- `stalled=true`: ideas aceptadas con página reservada y sin edit de seguimiento abierto, parcial o terminado. Es la cola de "aceptado sin escribir".
- `needs_review=true`: edits abiertos que esperan revisor (re-revisión o sin feedback).
- `sort`: `attention` (por defecto), `created_at`, `updated_at`, `outcome_recent`. Con `sort_dir` `asc` o `desc`.
- `limit`: máximo 200 por página. Con `offset` pagina.
- `query`: hasta 8 términos que deben coincidir en título, resumen, etiquetas, ID o rutas de entradas. El prefijo de un ID funciona.
- `outcome_review`: `good`, `bad`, `bad_open` (bad sin lección) o `none` (cerradas sin revisar).

Sin ningún filtro la herramienta devuelve solo estadísticas. Con filtros devuelve filas resumidas y repite las estadísticas globales con una advertencia: no las uses como conteo del filtro.

## 3. Campos que debes saber leer

| Campo | Qué significa |
| --- | --- |
| `status` | `open`, `partial`, `finished`, `rejected`, `withdrawn` |
| `kind` | `idea` (propuesta de tema), `edits` (cambios a campos), `notes` (hallazgos) |
| `close_reason` | Por qué se cerró: `accepted`, `bad_idea`, `duplicate_weaker`, `abandoned_stale`, `legacy_version`, entre otros |
| `close_note` | Instrucción del revisor para la fase siguiente. Aquí aparecen los locks y las advertencias ("no ejecutar el batch de slugs") |
| `closed_at`, `created_at`, `updated_at` | Epoch en milisegundos, UTC |
| `implements_proposal_id` | En un edit, la idea que implementa |
| `accepted_entry` y `attached_create_entry` | La página que una idea aceptada reservó |
| `open_blocker_count` y `resolved_blocker_count` | Bloqueos abiertos y resueltos |
| `blockers[].body` | El motivo real del bloqueo, con "fixed looks like" cuando el revisor lo dio |
| `entries[].status` | Estado del edit sobre una página: `pending`, `done`, `failed` |
| `outcome_review`, `_note`, `_expected` | Revisión humana posterior: good o bad y por qué. Solo la carga un humano |
| `tags` | `source:*` indica el ideator o writer de origen; `vehicle:new`, `vehicle:refresh`, `vehicle:translation`; `funnel:*`; `product:*` |
| `claim` | Un revisor lo está trabajando. Puede estar vencido |

## 4. Cómo identificar al agente real

`proposer_username` es la cuenta bajo la que actúan los agentes. Es el mismo en casi todo y no identifica a nadie. Usa `proposer_actor`:

- `role`: `seo_specialist`, `copy_editor`, `layout_editor`, `publisher`, `translator`, `proposal_reviewer`, `content_editor`.
- `model`: la persona suele venir en el modelo, por ejemplo `grokbot/writer_tofu/grok-4`, `grokbot/ideator-future-demand/grok`, `grokbot/site_fixer/grok-4`, `grokbot/diagnostics_404_and_runtime_errors/grok-4`, `claude/sonnet-5`, `deepseek/deepseek-v4.1-flash`.
- Un mismo rol lo usan agentes distintos. `seo_specialist` puede ser ideator, writer MOFU o auditor de landings. Distínguelos por el modelo y por `tags` (`source:landing-auditor`, `source:writer-tofu`, `source:ideator-future`, etc.).

Familias que encontrarás:

- Ideators: `ideator-future-demand`, `ideator-current-demand`, `ideator-refresh-tier` (refresh researcher), diagnóstico de 404, auditor de landings.
- Writers: `writer_tofu`, `writer_mofu`, `writer-bofu`.
- Mantenimiento: `publisher`, `site_fixer` (redirects) y editores de layout.
- Traductor y revisor de propuestas (`proposal_reviewer`).

## 5. Estados que parecen iguales y no lo son

| Parece | Pero puede ser | Cómo distinguirlo |
| --- | --- | --- |
| Idea `finished` | Aceptada sin edit escrito | `stalled=true` la lista; `implements_proposal_id` de ningún edit apunta a ella |
| Edit `finished` | Draft creado sin publicar | Lee la versión viva y `variant=draft`. Una página nueva puede estar solo en draft |
| Página con `updated_at` antiguo | Contenido refrescado hoy | `updated_at` no se actualiza al aplicar. Lee el contenido |
| Edit abierto | Bloqueado, en espera o fallido | `attention` y `entries[].status` |
| Edit con `content` válido | Cuerpo que es la ruta de un archivo | Si `content` empieza por `$file:`, aplicarlo reemplazaría el artículo por texto de ruta |

## 6. Cómo construir la URL de una página

Para blogs: `https://4geeks.com/{idioma}/blog/{categoría}/{slug}`, con idioma `en` o `es`.

- La categoría sale de `list_entries` con `detail=true` o de `get_entry_content`.
- `get_entry_content` devuelve `urls` con `:category` sin resolver. No lo copies tal cual.
- Una versión en otro idioma puede tener categoría distinta (por ejemplo `herramientas-ia` en español frente a `ai-tools` en inglés). Si no puedes confirmarla, entrega el patrón y marca "categoría sin confirmar".
- Algunas páginas tienen slug distinto por idioma. Lee `urls` por idioma.

Para landings, programas y otros tipos, usa `get_content_type_info` y `urls`.

## 7. Trampas conocidas

- **Salida demasiado grande.** Los edits de blog traen el contenido base completo. Una llamada con `proposal_id` puede devolver decenas de miles de caracteres. Pídelo solo para lo que de verdad necesites (un bloqueo, un diff) y no en bucle.
- **Estadísticas globales en listas filtradas.** Ignóralas al contar un filtro.
- **Ideas legacy.** Ideas con `system_version` nulo o `legacy_version` no aceptan bloqueos; su único cierre es el rechazo.
- **Locks entre ideas.** El `close_note` de una idea aceptada puede decir que otra queda bloqueada por una idea previa. Si dos ideas aceptadas se contradicen, repórtalo; no lo resuelvas tú.
- **Claims vencidos.** Un `claim` con `expiresAt` pasado en una propuesta ya cerrada es ruido.
- **Zona horaria.** Convierte epoch ms a UTC. Una propuesta creada "hoy" puede aparecer con la fecha de mañana en otro huso.

## 8. Control de costo de lectura

El reporte diario no puede abrir cada propuesta. Aplica estas reglas:

1. Para ideas y edits de la ventana, usa filas resumidas. Pide detalle solo si vas a juzgar un bloqueo o un diff.
2. Para bloqueados, abre el motivo de una propuesta por grupo y marca las demás "motivo pendiente de leer".
3. Lee el contenido vivo solo de las páginas con edit terminado en la ventana, y el draft solo si hay un edit abierto sobre la misma página.
4. Para el backlog, usa conteos y las cinco más antiguas.

## 9. Recetas

**Cifras globales:** `list_proposals` sin filtros.

**Edits terminados en la ventana:** `list_proposals(status=finished, kind=edits, sort=updated_at, limit=60)` y filtra `updated_at` en la ventana.

**Ideas aceptadas sin escribir:** `list_proposals(stalled=true, sort=created_at, sort_dir=asc, limit=60)`.

**Abiertas y bloqueadas:** `list_proposals(status=open, sort=updated_at, limit=60)` y agrupa por `attention`.

**Rechazos recientes:** `list_proposals(status=rejected, sort=updated_at, limit=6)`.

**Qué escribió un writer y a partir de qué idea:** une cada edit con su idea por `implements_proposal_id`.

**Verificar una página:** `get_entry_content` (vivo) y luego `variant=draft`. Compara el contenido y busca los marcadores de `references/review-criteria.md`.
