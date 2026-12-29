# NBA Manager

Juego de gestión de la NBA en el navegador: modo carrera (GM y entrenador) y modo simulador, con los planteles reales de la temporada 2026-27.

## Cómo jugarlo

```bash
npm install
npm run dev      # abre http://localhost:5173
```

Para una versión estática: `npm run build` y servir la carpeta `dist/`.

La partida se guarda en el navegador (botón **Guardar partida**, y también al volver al menú).

## Qué trae

- **Datos reales**: 439 jugadores con contrato de los 30 equipos, sacados de Basketball-Reference (estadísticas 2025-26 y 2026-27 → atributos, nivel, potencial y tendencias; contratos reales). La clase del draft 2027 sale del big board de Tankathon; las siguientes se generan.
- **Motor de partido** posesión a posesión: tiros por zona, faltas y bonus, rebotes, robos, tapones, cansancio, rotaciones según minutos objetivo, tiempos muertos, alargues y lesiones. Promedios de liga calibrados (≈113 puntos, 90 tiros de campo, 36 triples por equipo).
- **Partido en vivo**: marcador estilo transmisión, cancha 2D animada, jugada a jugada, box score y estadísticas de equipo en directo, cambios, tiempos muertos y tácticas (ritmo, enfoque, defensa) durante el partido.
- **Temporada completa**: calendario de 82 partidos con la fórmula de la NBA, clasificación por conferencia y división, play-in, playoffs al mejor de 7 (2-2-1-1-1), premios (MVP, DPOY, ROY, 6MOY, MIP, All-NBA, MVP de las Finales).
- **Draft completo**: scouting con puntos (rangos de nivel y potencial que se afinan), lotería con las probabilidades de 2019 y revelación animada, noche del draft con reloj y elecciones de la IA, dos rondas, contratos de novato.
- **Economía realista simplificada**: tope salarial, impuesto de lujo por tramos, primer y segundo apron, excepción de nivel medio, mínimos y máximos según experiencia, derechos Bird, reglas de salario en traspasos (125 % + 0,25 M; 110 % sobre el 1.er apron; sin recibir más sobre el 2.º).
- **Mercado**: traspasos con la IA (evalúa valor, edad, contrato y picks; botón “¿Qué pedirían?”), fecha límite, renovaciones, 12 días de agencia libre con ofertas rivales, fichajes y cortes durante la temporada, traspasos entre equipos de la IA.
- **Modo carrera**: objetivos de la directiva con prioridad alta/media/baja, confianza que se mueve partido a partido, despidos (al cierre o a mitad de temporada), renuncia, reputación y vacantes en otros equipos.
- **Modo simulador**: la IA maneja a los 30 equipos; sigues a uno, cambias cuando quieras y puedes ver en vivo cualquier partido de la jornada.
- **Finanzas**: entradas con estimación de asistencia y recaudación, TV, tienda, salarios, operación e impuesto de lujo.
- Progresión y retiro de jugadores con la liga normalizada para que el nivel no se infle con los años.

## Tests

```bash
npm test
```

## Estructura

- `src/data/` — equipos, jugadores reales, prospectos 2027 y nombres para generar
- `src/sim/` — motor de partido, liga, draft, mercado, carrera y traspasos
- `src/render/court.ts` — cancha animada (canvas)
- `src/ui/` — interfaz (menú, pantallas, partido en vivo, guardado)
