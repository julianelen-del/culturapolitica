import fs from "fs";
import path from "path";

const API_KEY = process.env.GEMINI_API_KEY;
const FORCE_RUN = process.env.FORCE_RUN === "true";

if (!API_KEY) {
  console.error("Falta la variable GEMINI_API_KEY en los Secretos de GitHub.");
  process.exit(1);
}

const hoy = new Date().toISOString().split("T")[0];
const MODELOS = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
const ESPERAS_MS = [10000, 20000, 40000];

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function llamarGemini(prompt) {
  let ultimoError = new Error("No se pudo conectar con Gemini API");

  for (let ronda = 0; ronda <= ESPERAS_MS.length; ronda++) {
    for (const modelo of MODELOS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${API_KEY}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.9 }
          })
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error?.message || `HTTP ${res.status}`);
        }

        const texto = data.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim();
        return JSON.parse(texto);
      } catch (err) {
        ultimoError = err;
        console.warn(`Aviso (${modelo}, intento ${ronda + 1}): ${err.message}`);
      }
    }

    if (ronda < ESPERAS_MS.length) {
      console.log(`Servidores ocupados. Esperando ${ESPERAS_MS[ronda] / 1000}s para reintentar...`);
      await esperar(ESPERAS_MS[ronda]);
    }
  }

  throw ultimoError;
}

async function actualizarArchivo(rutaRelativa, construirPrompt) {
  const ruta = path.join(process.cwd(), rutaRelativa);
  const lista = JSON.parse(fs.readFileSync(ruta, "utf8"));

  if (!FORCE_RUN && lista.some((e) => e.fecha === hoy)) {
    console.log(`[${rutaRelativa}] Ya existe entrada para ${hoy}. Saltando.`);
    return;
  }

  const temasPrevios = lista.map((e) => e.titulo).join("; ");
  console.log(`[${rutaRelativa}] Generando entrada para ${hoy}...`);

  const nueva = await llamarGemini(construirPrompt(temasPrevios));
  nueva.fecha = hoy;
  lista.push(nueva);

  fs.writeFileSync(ruta, JSON.stringify(lista, null, 2), "utf8");
  console.log(`[${rutaRelativa}] Guardada: ${nueva.titulo}`);
}

const promptVanguardias = (previos) => `Eres un historiador del arte, curador y crítico literario experto.
Genera UNA entrada diaria rigurosa sobre una vanguardia o corriente artística o literaria (europea, latinoamericana, asiática, clásica o de posguerra: Fluxus, Estridentismo, Gutai, Arte Povera, Surrealismo, Oulipo, Constructivismo, CoBrA, Expresionismo, Tropicalismo, Ultraísmo, Situacionismo, etc.).

REGLA CRÍTICA: NO repitas ninguno de estos temas ya publicados: [${previos}].

Responde EXCLUSIVAMENTE con un JSON válido con esta estructura exacta:
{
  "corriente": "Categoría y años (ej: Neo-vanguardia · 1954–1972)",
  "titulo": "Nombre del movimiento y título evocador",
  "subtitulo": "Síntesis histórica o estética de una línea",
  "wikiImgs": [
    { "query": "Título exacto de artículo existente en Wikipedia sobre el movimiento", "caption": "Pie de foto descriptivo" },
    { "query": "Título exacto de artículo en Wikipedia sobre un artista, obra o libro clave", "caption": "Pie de foto descriptivo" }
  ],
  "historicoSocial": "Párrafo detallado (120-160 palabras) con contexto histórico, crisis políticas y condiciones sociales.",
  "teorico": "Párrafo detallado (120-160 palabras) con manifiestos, postulados filosóficos y rupturas formales.",
  "obrasClave": "Lista comentada de 3 o 4 obras pictóricas o libros fundamentales con autor y año.",
  "citasYCuriosidades": [
    { "tipo": "Cita", "texto": "Cita textual célebre de un manifiesto o protagonista del movimiento.", "fuente": "Autor y año o texto" },
    { "tipo": "Curiosidad", "texto": "Anécdota histórica llamativa, escándalo de estreno, detalle curioso de alguna obra o dato poco conocido.", "fuente": "Contexto breve" }
  ],
  "referencias": {
    "cine": "1 o 2 películas vinculadas con director y año.",
    "libros": "1 o 2 libros de ensayo, manifiestos o novelas clave.",
    "musica": "1 o 2 discos o composiciones vinculadas."
  }
}`;

const promptPolitico = (previos) => `Eres un historiador contemporáneo, politólogo y sociólogo académico.
Redacta UN expediente histórico-analítico riguroso, estrictamente objetivo y enciclopédico (sin apología ni sensacionalismo) sobre un grupo armado, clandestino o terrorista clásico o contemporáneo de extrema izquierda o extrema derecha (alterna espectros y geografías: Brigadas Rojas, Ordine Nuovo, Weather Underground, Acción Directa, Ejército Rojo Japonés, OAS, Naródnaya Volia, Sendero Luminoso, Tupamaros, Irgun, Combat 18, Nuclei Armati Rivoluzionari, etc.).

REGLA CRÍTICA: NO repitas ninguno de estos grupos ya archivados: [${previos}].

Responde EXCLUSIVAMENTE con un JSON válido con esta estructura exacta:
{
  "espectro": "Corriente ideológica (ej: Extrema Derecha · Neofascismo o Extrema Izquierda · Marxismo-Leninismo)",
  "periodo": "Años de actividad · País o región",
  "titulo": "Nombre oficial de la organización",
  "subtitulo": "Síntesis analítica de una línea sobre su origen y significado histórico",
  "wikiImgs": [
    { "query": "Título exacto de artículo en Wikipedia sobre la organización o evento clave", "caption": "Pie de foto histórico" },
    { "query": "Título exacto de artículo en Wikipedia sobre su fundador, ideólogo o contexto", "caption": "Pie de foto descriptivo" }
  ],
  "historicoSocial": "Párrafo académico (120-160 palabras) explicando condiciones socioeconómicas, tensiones geopolíticas o crisis estatales.",
  "teorico": "Párrafo analítico (120-160 palabras) explicando referentes ideológicos, documentos doctrinales, lógica estratégica y desenlace.",
  "documentos": "Lista de 2 o 3 manifiestos, comunicados, textos teóricos o procesos judiciales clave.",
  "citasYCuriosidades": [
    { "tipo": "Cita", "texto": "Cita documental histórica relevante (de un texto doctrinal, testimonio judicial o análisis de un pensador contemporáneo al hecho), con enfoque estrictamente histórico.", "fuente": "Autor, documento o proceso y año" },
    { "tipo": "Curiosidad", "texto": "Dato singular histórico, paradoja política, detalle de inteligencia/investigación o hecho poco conocido de la época.", "fuente": "Contexto histórico" }
  ],
  "referencias": {
    "cine": "1 o 2 películas o documentales reconocidos que analicen el fenómeno.",
    "libros": "1 o 2 libros de historia, sociología o novelas vinculadas.",
    "musica": "1 o 2 discos o referencias musicales que capturen el clima de esa época."
  }
}`;

await actualizarArchivo("data/vanguardias.json", promptVanguardias);
await actualizarArchivo("data/politico.json", promptPolitico);
