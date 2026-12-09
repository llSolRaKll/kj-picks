<div align="center">

<img src="public/img/kj-picks-logo-full.png" alt="KJ Picks · NBA Data & Predictions" width="280">

# KJ Picks

**Estadísticas, líderes y predicciones de la NBA y del fútbol europeo, en tiempo real.**

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?logo=javascript&logoColor=black)
![React Bits](https://img.shields.io/badge/UI-React%20Bits-36c46f)
![Sin dependencias](https://img.shields.io/badge/servidor-sin%20dependencias-0f3d24)

</div>

---

## ✨ Qué es

KJ Picks es una web que reúne las estadísticas de la **NBA** y de las principales competiciones de fútbol (**LaLiga, Premier League, Serie A, Bundesliga, Ligue 1 y Champions League**). Muestra clasificaciones, líderes, la ficha partido a partido de cada jugador y un **algoritmo de predicción** para el próximo partido. Todo se representa con gráficos de barras.

Los datos se actualizan solos: un pequeño servidor en Node.js los obtiene de la API pública de ESPN y los guarda 5 minutos en caché.

## 🚀 Funcionalidades

### Portada
- Panel con el **máximo anotador de la NBA** destacado y los **partidos NBA de hoy**, con marcador en vivo.
- **Pronósticos de fútbol:** los próximos partidos de las 5 grandes ligas con su 1X2, resultado más probable, +2,5 y ambos marcan.
- Top 3 de líderes NBA, el **máximo goleador** de cada liga y el **líder y top 3** de cada competición.

### 🎯 Picks 90% (NBA)
- **Picks de alta probabilidad:** para los partidos de hoy y mañana, la línea más alta ("más de X,5" puntos, rebotes, asistencias, triples o P+R+A) que el modelo **y** el historial del jugador dan como **90% o más**: modelo ≥85%, la superó en ≥85% de sus últimos 15 partidos y la media de las dos ≥90%; la línea no pasa del 70% de lo previsto y los jugadores con minutos irregulares reciben más margen de error.
- **Efecto de las bajas (algoritmo con / sin compañero):** con el **parte de lesiones oficial de ESPN**, cruza los partidos de cada jugador con los de su compañero lesionado y compara su media **con él** y **sin él** (cuantos más partidos sin él, más se fía). Si nunca jugaron separados, reparte el 80% de la producción del ausente entre la rotación. Si la baja ya dura varios partidos, solo aplica el 40% porque la forma reciente ya lo recoge.
- **🚑 Bajas y quién se beneficia:** cada baja importante con los compañeros que más suben (p. ej. "18,1 → 30,5 pts sin él").
- **📈 Seguimiento:** los picks se guardan solos en el navegador y se marcan ✓ / ✗ con el resultado real; además, un **backtest** repite la selección en los últimos 10 partidos de cada jugador (≈92% de acierto en la prueba tras calibrarlo).
- **Rival:** el historial se ajusta por la defensa del rival y la diferencia de nivel entre equipos (±12%), lo que sube el acierto contra buenas defensas de 88,5% a 91,6%.
- **🧩 Combinada sugerida:** los picks más fiables de jugadores y partidos distintos (2, 3 o 4) con su probabilidad conjunta. Por defecto se ve solo el mejor pick de cada jugador, porque en el backtest los picks de un mismo jugador fallan juntos (si falla uno, el otro falla el 38% de las veces).
- **Nivel de exigencia:** Normal (90%+), Alta (92%+) o Máxima (94%+). En el backtest el acierto sube de ~92% a ~93,5% y ~94-95%, a cambio de menos picks.
- Excluye a jugadores de baja o en duda (Day-To-Day) y avisa de que combinar picks multiplica el riesgo.
- Si hoy y mañana no quedan partidos por jugar (parones, jornada ya empezada), busca la siguiente jornada en los 7 días siguientes.

### 🎯 Picks 90% (fútbol)
- Para cada partido de los próximos 10 días, los mercados que el **modelo de Poisson** y el **historial de los dos equipos** (últimos 15 partidos) dan como 90% o más: doble oportunidad (1X, X2), sin empate, más de 1,5 goles, menos de 3,5 / 4,5 goles y marca el local.
- **Calibrado** con 415 partidos de las 5 grandes ligas: con el nivel normal acertó un 92% (125 picks). «Marca el visitante» se descartó porque solo acertaba un 72–75% cuando se esperaba un 90%.
- **Champions:** como cada equipo juega pocos partidos de Champions, usa el historial de su liga (5 grandes) con los goles ajustados a la media de la Champions (backtest: 12 picks, 91,7%). Los partidos con equipos de otras ligas no tienen picks.
- **Picks de jugadores:** para los máximos goleadores y asistentes, al menos 1 tiro, al menos 1 tiro a puerta o 3 tiros o más, con la predicción de tiros y sus últimos 10 partidos. Backtest con 130 jugadores de las 5 grandes ligas: 91% (normal), 93,5% (alta) y 94,6% (máxima). «2 tiros o más» se descartó (82% real). Se resuelven con su registro partido a partido.
- **Calibración con la temporada 2025-26:** con 1.043 partidos de las 5 grandes ligas, la media de modelo e historial resultó optimista (prometía 92,7%, acertaba 85,8%). La probabilidad se corrige con una regresión sobre esos datos (0,102 + 0,846 × media); con ella, los picks de 90%+ acertaron un 94% (85 picks). En los mercados de partido subir la exigencia no mejoraba, así que la exigencia solo cambia los picks de jugador.
- **Cuota justa** (1 ÷ probabilidad) en cada pick, backtest de los últimos 60 días con acierto por mercado, combinada sugerida con partidos distintos y seguimiento real en el navegador (se resuelve con el marcador final).

### Clasificación
- Tabla de cada liga con zonas (playoffs y play-in, Champions, Europa League, descenso).
- **Forma de los últimos 5 partidos** de cada equipo.
- **🔮 Proyección de final de temporada:** 4.000 simulaciones de Monte Carlo del resto de la temporada (con el **calendario real** que le queda a cada equipo; en la Champions, los partidos de la fase liga) con los puntos (o victorias) esperados y la probabilidad de cada equipo de ser campeón, entrar en Champions o descender (en la NBA: 1º de conferencia, playoffs y play-in).
- Gráfico de barras con la métrica que elijas: puntos, % de victorias, goles a favor o en contra…

### Líderes
- **NBA por secciones:** máximos anotadores, asistentes, reboteadores, tapones, robos y pérdidas de balón, más un ranking libre para porcentajes de tiro, triples o minutos.
- **Fútbol por secciones:** goleadores, asistentes, goles + asistencias y sus medias por partido, más un ranking de equipos (ataque, defensa, diferencia de goles, puntos por partido, % de victorias y de empates).

### Equipos y jugadores
- Cada equipo muestra sus **últimos 5 resultados** y su **próximo rival** con fecha y hora.
- **Equipos de fútbol:** predicción del próximo partido (goles esperados, probabilidad de victoria, empate o derrota, resultado más probable, más de 2,5 goles, ambos marcan y portería a cero) y estadísticas de la temporada: goles a favor y en contra, casa vs fuera, rachas y gráfico partido a partido.
- Plantilla agrupada por posición, con buscador.
- **Ficha de jugador:** medias por partido, porcentajes de tiro (en fútbol, precisión, conversión y goles por tiro), **predicción de su próximo partido** (NBA: puntos, rebotes, asistencias y P+R+A; fútbol: tiros a puerta, tiros, goles y asistencias), totales, gráfico **partido a partido** con la línea de la media, y la tabla de todos sus partidos. Se puede filtrar por temporada, fase y últimos 5, 10 o 20 partidos.

### 📅 Partidos
- **NBA:** partidos de los próximos 4 días con puntos esperados de cada equipo, probabilidad de victoria, hándicap, total de puntos y aviso de back-to-back.
- **Fútbol:**
  - Todos los partidos de los próximos 10 días de cada liga, agrupados por día, con resultados en vivo.
  - Predicción de cada partido: goles esperados, probabilidad 1X2, resultado más probable, más de 2,5 goles y ambos marcan.
- En ambos, rankings de los **favoritos más claros** y de los partidos con más puntos o goles esperados.
- **🎯 ¿Acierta el modelo?:** se rehace la predicción de los partidos ya jugados de los últimos días (solo con los datos previos a cada uno) y se muestra el % de aciertos, el acierto en favoritos claros, en +2,5 y ambos marcan (fútbol), el error en el total (NBA), la puntuación Brier y la **calibración** (probabilidad prevista frente a lo que pasó de verdad).

### ⚔️ Comparar equipos
- Elige dos equipos de cualquier liga: predicción del partido si jugaran hoy, estadísticas **cara a cara** con el mejor resaltado, forma de los últimos 5 y enfrentamientos de la temporada.

### 🔮 Predicciones
- **NBA:** puntos, rebotes y asistencias previstos para el próximo partido de los jugadores más destacados, con rango probable, confianza y probabilidad de superar su media.
- **Fútbol (incluida la Champions League):** tiros a puerta, tiros, goles y asistencias previstos para los máximos goleadores y asistentes, con la probabilidad de cada línea (marca gol, doblete, 2+ tiros a puerta…) según un modelo de Poisson, su gráfico de los últimos 10 partidos y el detalle de los últimos 5.

<details>
<summary><b>¿Cómo funciona el algoritmo?</b></summary>

1. **Base:** 40% media de la temporada + 35% últimos 10 partidos + 25% últimos 5.
2. **Rival:** compara lo que encaja el rival con la media de la liga.
3. **Casa o fuera:** usa la diferencia real del jugador en casa y fuera, reducida a la mitad.
4. **Minutos o volumen de tiro:** ajusta la predicción si últimamente juega o tira más o menos de lo habitual.
5. **Descanso:** penaliza los back-to-back y premia los descansos largos.
6. **Historial contra el rival:** si ya se han enfrentado esta temporada, pesa un 15%.

El código está en [`public/predict.js`](public/predict.js) (NBA) y [`public/predict-futbol.js`](public/predict-futbol.js) (fútbol).
</details>

### 🔎 Buscador
- Busca cualquier jugador o equipo de la NBA y de las ligas de fútbol desde la barra lateral (atajo: tecla `/`), con navegación por teclado.

### Diseño
- Paleta verde de la marca, **modo oscuro y modo claro**, y adaptación a móvil.
- Animaciones de [React Bits](https://reactbits.dev): fondo de olas, cifras que suben, foco de luz en las tarjetas y textos con brillo y degradado.
- En las secciones de la NBA, una foto de la pista de fondo, desenfocada.

## 🛠️ Instalación y uso

**Requisito:** [Node.js](https://nodejs.org) 18 o superior. **No hace falta instalar dependencias** para usar la web.

```bash
git clone https://github.com/llSolRaKll/kj-picks.git
cd kj-picks
node server.js
```

Abre **http://localhost:3000** en el navegador.

Para usar otro puerto:

```bash
PORT=8080 node server.js      # macOS / Linux
$env:PORT=8080; node server.js   # Windows PowerShell
```

### ☁️ Publicarla en internet (Render, gratis)

El repositorio incluye `render.yaml`, así que Render la configura solo:

1. Entra en [render.com](https://render.com) con tu cuenta de GitHub.
2. **New → Blueprint** y elige este repositorio (o **New → Web Service** con *Start command* `node server.js`).
3. En unos minutos tendrás un enlace público `https://kj-picks-xxxx.onrender.com`.

En el plan gratuito el servicio se duerme tras 15 minutos sin visitas: la primera carga después tarda unos 30–50 segundos.

## 📁 Estructura

```
kj-picks/
├── server.js              # Servidor: sirve la web y hace de proxy a la API de ESPN (caché, compresión y peticiones compartidas)
├── public/                # La web
│   ├── index.html
│   ├── app.js             # Navegación, clasificaciones, equipos, fichas de jugador
│   ├── home.js            # Portada
│   ├── leaders-nba.js     # Líderes NBA por secciones
│   ├── leaders-futbol.js  # Líderes de fútbol por secciones y ranking de equipos
│   ├── predict.js         # Predicciones NBA (puntos, rebotes, asistencias)
│   ├── predict-futbol.js  # Predicciones de fútbol (tiros a puerta, tiros, goles, asistencias)
│   ├── team-futbol.js     # Estadísticas de equipo y predicción de partido (Poisson)
│   ├── matchday-futbol.js # Partidos de fútbol de los próximos días con predicciones
│   ├── matchday-nba.js    # Partidos NBA de los próximos días con predicciones
│   ├── projection.js      # Proyección de final de temporada (Monte Carlo)
│   ├── backtest.js        # ¿Acierta el modelo? Comprobación con partidos ya jugados
│   ├── safe-picks.js      # 🎯 Picks 90%, efecto de las bajas y seguimiento
│   ├── safe-picks-futbol.js # 🎯 Picks 90% de fútbol (mercados por partido)
│   ├── compare.js         # Comparador de equipos
│   ├── search.js          # Buscador global de jugadores y equipos
│   ├── styles.css · home.css · more.css
│   ├── fx/                # Componentes de React Bits ya compilados
│   └── img/               # Logo, favicon y fondos
└── fx/                    # Proyecto React + Tailwind para compilar los componentes de React Bits
```

## 🎨 Componentes de React Bits

| Componente | Dónde se ve |
|---|---|
| **GradientWaves** | Fondo animado de la portada |
| **CountUp** | Cifras que suben animadas, con coma decimal española |
| **BlurText** | Título de la portada |
| **GradientText** | Nombre «KJ Picks» con degradado verde |
| **ShinyText** | Brillo en los subtítulos |
| **SpotlightCard** | Foco de luz que sigue al ratón en las tarjetas |

Ya están compilados en `public/fx/`. Solo tienes que recompilar si cambias o añades alguno:

```bash
cd fx
npm install
npx shadcn@latest add @react-bits/NombreDelComponente-TS-TW   # para añadir otro
npm run build
```

Cada efecto se registra en [`fx/src/mount.tsx`](fx/src/mount.tsx) y se activa con un atributo `data-fx` en el HTML.

## ⚠️ Aviso

- Los datos proceden de la API pública (no oficial) de **ESPN**. Este proyecto no está afiliado a ESPN, la NBA ni a ninguna liga o club. Los logos y nombres pertenecen a sus respectivos propietarios.
- Las predicciones son **estimaciones estadísticas** con fines informativos. No tienen en cuenta lesiones ni alineaciones de última hora, y **no son consejos de apuestas**.
