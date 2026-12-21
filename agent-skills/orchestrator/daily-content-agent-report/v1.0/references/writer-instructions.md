# Cómo escribir las instrucciones para los writers

Contenido:

1. Para qué sirve el bloque
2. Formato exacto
3. A qué writer se asigna
4. Reglas para escribir buenos ajustes
5. Qué hacer cuando falta un dato
6. Cuándo no enviar
7. Tres ejemplos completos
8. Errores frecuentes

## 1. Para qué sirve el bloque

Cada pieza con veredicto Ajustar o Corregir lleva un bloque que el orquestador envía al writer sin reescribirlo. El writer no ve el reporte ni la conversación, solo el bloque. Por eso el bloque tiene que bastarse solo: la URL, qué está mal y por qué, qué cambiar exactamente, qué no tocar y cómo se sabe que terminó.

## 2. Formato exacto

```markdown
### <Título de la pieza>

<URL completa> · **Writer:** <TOFU | MOFU | BOFU | traductor>

**Análisis.** <2 a 4 frases. Qué hace bien la pieza y qué falla, con la evidencia.>

**Qué ajustar**

1. <Cambio concreto y verificable.>
2. <Cambio concreto y verificable.>

**No tocar:** <lo que ya funciona y no debe cambiar.>

**Listo cuando:** <criterio de aceptación que se puede comprobar.>
```

Para Corregir añade al título "(corregir)". Para una pieza con alta prioridad añade "(prioridad)" y explica el motivo en el análisis.

## 3. A qué writer se asigna

| Etapa del funnel y tipo | Writer |
| --- | --- |
| Awareness, explainers, guías de herramientas, posts de lanzamiento | TOFU |
| Consideración, comparativas, salarios, guías de decisión técnica | MOFU |
| Decisión, compras, bootcamps, cursos, páginas de dinero | BOFU |
| Reescritura de un bloque que añadió el traductor | TOFU (o el writer del funnel del post) |
| Traducción y sincronización de idiomas | Traductor |
| Bloques o campos de CTA en blog o how-to | Ideator: Conversion (no al writer) |
| Sticky CTA y copy visible del formulario en landing | BOFU |

Usa el funnel de la página (`funnel.stage` en el contenido) como guía. Si el post tiene versión en otro idioma, el bloque incluye "replicar los cambios en la versión ES/EN". Un ajuste de CTA en blog o how-to no se envía al writer: el orquestador lo abre para Conversion.

## 4. Reglas para escribir buenos ajustes

1. **Un ajuste, un cambio.** Cada punto numerado es una acción. No mezcles dos cambios en uno.
2. **Verificable.** Quien lea el punto debe poder comprobar si se hizo. "Mejorar el tono" no sirve. "Quitar la frase X" sí.
3. **Cita lo que está mal.** Pon entre comillas la frase, la columna o el encabezado exacto que debe cambiar para que el writer lo encuentre.
4. **Di el cambio, no solo el problema.** "Reemplazar el guion largo por una coma o un punto" es mejor que "hay un guion largo".
5. **No dictes cifras.** No escribas la cifra correcta de un precio, una tasa o una duración en el ajuste. Indica de dónde salir (variable del sitio, página oficial) y exige fuente.
6. **No inventes hechos del mundo.** Si el ajuste depende de un dato externo (planes de un producto, una versión), pide verificarlo contra la fuente oficial el día de editar, y cita lo que reportó el revisor como dato a confirmar, no como verdad.
7. **Protege lo bueno.** "No tocar" nombra las secciones o estructuras que funcionan, para evitar que un writer reescriba de más.
8. **Criterio de listo comprobable.** Termina con condiciones objetivas ("hay al menos 2 enlaces externos primarios", "no queda ningún guion largo").
9. **Replica idiomas.** Si el post existe en español e inglés, el bloque indica replicar.
10. **Voz del bloque.** Imperativo, sin guiones largos y sin adornos.

## 5. Qué hacer cuando falta un dato

Si el ajuste depende de un dato que solo un humano tiene (por ejemplo la fuente de una cifra propia, o cuál de dos cifras es la vigente):

- No lo resuelvas tú. Escribe en el ajuste: "El orquestador pregunta al dueño del dato por la fuente. Sin fuente, se quita."
- En el reporte, añade la pregunta a las acciones del día con responsable humano.
- Si el writer no puede hacer un cambio por límites de rol, escribe que el orquestador abre el pedido al rol que sí pueda. En blog y how-to, un bloque o campo de CTA (`cta_banner`, `call_to_action`, `cta_secondary`, `cta.*` del FAQ) lo pide a Ideator: Conversion, no al writer. En landing, el sticky CTA y el copy del formulario siguen siendo de BOFU.

## 6. Cuándo no enviar

- Una pieza que un humano marcó "no tocar" o que tiene una decisión pendiente (por ejemplo elegir producto o mercado).
- Una pieza con una propuesta abierta del mismo writer sobre la misma página, mientras no se resuelva el bloqueo. Primero se corrige esa propuesta.
- Una idea cuyo cierre ordena no ejecutarla.

## 7. Tres ejemplos completos

### Ejemplo A. Pieza con cifras sin fuente y notas internas (corregir)

```markdown
### Are Coding Bootcamps Worth It in 2026? (corregir)

https://4geeks.com/en/blog/coding-bootcamp/are-coding-bootcamps-worth-it · **Writer:** BOFU

**Análisis.** La estructura de decisión es clara, pero es la pieza con más problemas. Incluye cifras propias sin fuente ("más de 3.000 entrevistas de admisión" y "el bootcamp es el 25% del resultado y el 75% lo que sigues haciendo"), un rango de precios de la competencia sin cita y una afirmación sobre hilos de HN sin enlace. Deja notas internas visibles: "Older marketing (and older versions of this page)" y la frase sobre búsquedas que "pertenecen a esta misma página, no a otra URL", en el cuerpo y en el FAQ. Usa 84% de contratación frente al 86% del estándar editorial.

**Qué ajustar**

1. Para "más de 3.000 entrevistas" y "25% / 75%": el orquestador pregunta al dueño del dato por la fuente. Sin fuente, se quitan.
2. Reemplazar el 84% por la cifra de la variable del sitio, una vez confirmada la vigente.
3. Citar con enlace el rango de $10.000 a $30.000 y la referencia a HN, o quitarlos.
4. Reescribir "Older marketing (and older versions of this page)..." en voz de lector.
5. Quitar de "Is learning to code still worth it?" y de su respuesta del FAQ la frase que dice que la pregunta pertenece a esta página.

**No tocar:** la sección "When it is worth it", los términos del Job Guarantee y el flujo "How to decide in one sitting".

**Listo cuando:** no queda ninguna cifra sin fuente ni comentario interno, y la tasa de contratación coincide con la variable.
```

### Ejemplo B. Pieza con volumen alto y estructura al revés (ajustar con prioridad)

```markdown
### Learn About Artificial Intelligence (prioridad)

https://4geeks.com/en/blog/ai-tools/learn-about-artificial-intelligence · **Writer:** TOFU

**Análisis.** Apunta a la consulta con más volumen del lote (9.900 al mes, dificultad 50) pero abre con definiciones cuando quien busca quiere un camino. El bloque final cambia de voz y afirma sin fuente ("recomendado por Andrew Ng", "1 a 2 años").

**Qué ajustar**

1. Reordenar: abrir con 3 a 5 pasos concretos para empezar y mover OECD y NIST a una sección corta de definición.
2. Quitar la frase "That is the win:" y reescribir el arranque en segunda persona.
3. En el bloque final, citar con enlace o borrar la mención a Andrew Ng y las cifras de horas y años.
4. Dejar la distinción entre usar y entrenar un modelo en un solo lugar.

**No tocar:** las definiciones citadas con sus enlaces y la tabla "What AI is not".

**Listo cuando:** la primera pantalla responde cómo empezar y todas las cifras tienen fuente o se quitaron.
```

### Ejemplo C. Pieza con contradicción entre posts (ajustar)

```markdown
### Best AI Coding Agents in 2026

https://4geeks.com/en/blog/ai-tools/best-ai-coding-agents · **Writer:** MOFU

**Análisis.** Es el post más honesto del sitio sobre fechas y fuentes. La elegibilidad de Grok Bot es incorrecta (dice solo Cursor Ultra y Teams Premium; el revisor comprobó que la página oficial incluye más planes) y contradice a `how-to-set-up-grok-bot`.

**Qué ajustar**

1. Corregir la elegibilidad de Grok Bot contra la página oficial el día de editar. Quitar "$200/mo (Cursor Ultra)" como único precio de entrada.
2. Añadir Pi a la lista de agentes de Xirp en la tabla, el cuerpo y el changelog, con la fuente de la documentación oficial.
3. Cambiar "As of August 2026" por la fecha vigente y actualizar "Last verified".

**No tocar:** el aviso de que los benchmarks son del proveedor y la nota sobre la diferencia entre 37,6% y 38,0%.

**Listo cuando:** Grok Bot coincide con `how-to-set-up-grok-bot` y Xirp lista cinco agentes.
```

## 8. Errores frecuentes

- Escribir la corrección de una cifra en lugar de pedir la fuente.
- Pedir "mejorar" sin decir qué.
- Olvidar la versión en el otro idioma.
- Dejar un bloque sin "No tocar" y que el writer reescriba una sección que funciona.
- Pasar a un writer una pieza que depende de una decisión humana.
- Citar el reporte ("como dijimos arriba"). El writer solo ve el bloque.
