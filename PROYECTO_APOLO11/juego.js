'use strict';
/* =================================================================
   APOLO 11: MISIÓN INTEGRAL — juego web (HTML + CSS + JavaScript)
   NASA Space Apps · equipo Off The Map

   El jugador es el Director de Vuelo y vive las 6 etapas:
   1 Preparación · 2 Despegue y viaje · 3 Órbita lunar
   4 Alunizaje · 5 Caminata lunar · 6 Regreso
   ================================================================= */

// ---------------------------------------------------------------
// UTILIDADES
// ---------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const ANCHO = 960;
const ALTO = 540;
const lienzo = $('lienzo');
const ctx = lienzo.getContext('2d');
const PRUEBA = new URLSearchParams(location.search).has('prueba'); // juega solo (para probar)
const VEL_TIEMPO = PRUEBA ? 3 : 1;

const azar = (a, b) => a + Math.random() * (b - a);
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const suave = (a) => a * a * (3 - 2 * a);
const lerp = (a, b, t) => a + (b - a) * t;
const elegirAzar = (lista) => lista[Math.floor(Math.random() * lista.length)];
const pct = (v) => Math.round(v * 100) + '%';

function mezclarColor(c1, c2, t) {
  const a = parseInt(c1.slice(1), 16);
  const b = parseInt(c2.slice(1), 16);
  const r = Math.round(lerp(a >> 16, b >> 16, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

// Generador con semilla: el terreno lunar es siempre igual
function semilla(s) {
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------
// ENTRADA (teclado, mouse y pantalla táctil)
// ---------------------------------------------------------------
const teclas = {};
const pulsos = new Set();
let accion = false;
const GRUPOS = {
  arriba: ['ArrowUp', 'KeyW'],
  abajo: ['ArrowDown', 'KeyS'],
  izq: ['ArrowLeft', 'KeyA'],
  der: ['ArrowRight', 'KeyD'],
  usar: ['KeyE'],
};
const abajoTecla = (g) => GRUPOS[g].some((c) => teclas[c]);
function pulso(g) {
  for (const c of GRUPOS[g]) {
    if (pulsos.has(c)) { pulsos.delete(c); return true; }
  }
  return false;
}
function consumirAccion() {
  if (accion) { accion = false; return true; }
  return false;
}
function limpiarEntrada() { accion = false; pulsos.clear(); }

addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) {
    pulsos.add(e.code);
    if (e.code === 'Space') accion = true;
    // Atajos 1-2-3 en las decisiones
    if (!$('decision').classList.contains('oculto') && /^Digit[1-9]$/.test(e.code)) {
      const b = $('decOpciones').children[Number(e.code.slice(5)) - 1];
      if (b) b.click();
    }
  }
  teclas[e.code] = true;
});
addEventListener('keyup', (e) => { teclas[e.code] = false; });
addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; });
lienzo.addEventListener('pointerdown', () => { accion = true; });
document.querySelectorAll('[data-tecla]').forEach((b) => {
  const c = b.dataset.tecla;
  const on = (e) => { e.preventDefault(); teclas[c] = true; pulsos.add(c); if (c === 'Space') accion = true; };
  const off = (e) => { e.preventDefault(); teclas[c] = false; };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointerleave', off);
  b.addEventListener('pointercancel', off);
});

// ---------------------------------------------------------------
// SONIDO (pitidos sintetizados, sin archivos)
// ---------------------------------------------------------------
let audio = null;
function sonido(freq, dur = 0.12, tipo = 'square', vol = 0.04) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = tipo;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + dur);
  } catch (e) { /* sin sonido */ }
}
function alarma() { sonido(980, 0.15); setTimeout(() => sonido(980, 0.15), 220); }
function exito() { sonido(660, 0.1, 'sine', 0.06); setTimeout(() => sonido(880, 0.18, 'sine', 0.06), 120); }

// ---------------------------------------------------------------
// BUCLE PRINCIPAL Y TIEMPO
// ---------------------------------------------------------------
let escena = null;
const tareasCuadro = new Set();
let ultimo = performance.now();

function bucle(ahora) {
  const dt = Math.min(0.05, (ahora - ultimo) / 1000) * VEL_TIEMPO;
  ultimo = ahora;
  for (const t of [...tareasCuadro]) t(dt);
  if (escena) {
    if (escena.actualizar) escena.actualizar(dt);
    escena.dibujar(ctx);
  } else {
    ctx.fillStyle = '#02030a';
    ctx.fillRect(0, 0, ANCHO, ALTO);
    dibujarEstrellas(ctx, 1);
  }
  requestAnimationFrame(bucle);
}

// Corre fn(dt) en cada cuadro hasta que devuelva true
function cadaCuadro(fn) {
  return new Promise((resolver) => {
    const t = (dt) => { if (fn(dt)) { tareasCuadro.delete(t); resolver(); } };
    tareasCuadro.add(t);
  });
}
function siguienteCuadro() {
  return new Promise((resolver) => {
    const t = (dt) => { tareasCuadro.delete(t); resolver(dt); };
    tareasCuadro.add(t);
  });
}
function animar(dur, fn) {
  let t = 0;
  return cadaCuadro((dt) => {
    t += dt;
    const a = Math.min(1, t / dur);
    fn(a);
    return a >= 1;
  });
}
const esperar = (seg) => animar(seg, () => {});
const ponerEscena = (e) => { escena = e; };

// ---------------------------------------------------------------
// INTERFAZ: radio, títulos, fundido, decisiones
// ---------------------------------------------------------------
const colaRadio = [];
let radioOcupada = false;
function radio(quien, texto) {
  colaRadio.push([quien, texto]);
  if (!radioOcupada) siguienteRadio();
}
function siguienteRadio() {
  const m = colaRadio.shift();
  if (!m) { $('radio').classList.add('oculto'); radioOcupada = false; return; }
  radioOcupada = true;
  $('radioQuien').textContent = '📻 ' + m[0];
  $('radioTexto').textContent = m[1];
  $('radio').classList.remove('oculto');
  sonido(1400, 0.04, 'sine', 0.03);
  setTimeout(siguienteRadio, limitar(m[1].length * 65, 3500, 9500) / VEL_TIEMPO);
}

let turnoTitulo = 0;
function titulo(texto, seg = 3) {
  const mio = ++turnoTitulo;
  $('titulo').textContent = texto;
  $('titulo').classList.remove('oculto');
  setTimeout(() => { if (turnoTitulo === mio) $('titulo').classList.add('oculto'); }, (seg * 1000) / VEL_TIEMPO);
}

async function fundido(aNegro, seg = 0.8) {
  const f = $('fundido');
  f.style.transition = `opacity ${seg / VEL_TIEMPO}s`;
  f.style.opacity = aNegro ? 1 : 0;
  await esperar(seg);
}

function mostrarEtapa(etapa, tarea) {
  $('etapa').innerHTML = `${etapa}<small>${tarea || ''}</small>`;
}

function mostrarDecision(def) {
  return new Promise((resolver) => {
    $('decQuien').textContent = 'DECISIÓN DEL DIRECTOR · ' + (def.quien || '');
    $('decTitulo').textContent = def.titulo;
    $('decTexto').textContent = def.texto;
    const cont = $('decOpciones');
    cont.innerHTML = '';
    def.opciones.forEach((op, i) => {
      const b = document.createElement('button');
      b.className = 'opcion';
      const t = document.createElement('b');
      t.textContent = `${i + 1}. ${op.texto}`;
      const d = document.createElement('span');
      d.textContent = op.detalle || '';
      b.append(t, d);
      b.onclick = () => {
        if ($('decision').classList.contains('oculto')) return;
        $('decision').classList.add('oculto');
        b.blur();
        limpiarEntrada();
        resolver(i);
      };
      cont.appendChild(b);
    });
    $('decision').classList.remove('oculto');
    sonido(620, 0.1, 'sine', 0.05);
    if (PRUEBA) setTimeout(() => cont.children[ELECCION_PRUEBA(def.opciones.length)].click(), 250);
  });
}
// En modo prueba: ?prueba elige la opción 1; ?prueba&malas elige la última
const ELECCION_PRUEBA = (n) => (new URLSearchParams(location.search).has('malas') ? n - 1 : 0);

// ---------------------------------------------------------------
// ESTADO DE LA MISIÓN Y RECURSOS
// ---------------------------------------------------------------
class Falla extends Error {}

const estadoInicial = () => ({
  recursos: { combustible: 100, soporteVital: 100, energia: 100, casco: 100, estres: 10 },
  carga: 'EQUILIBRADA',
  zona: 'B',
  calidades: { nav: [], problemas: [] },
  demoras: 0,
  reintentos: 0,
  aterrizo: false,
  emergenciaO2: false,
  banderas: {},
  registro: [],
  objetivos: {},
  objetivosIniciados: false,
  ciencia: 0,
  cienciaMax: 1,
});
let st = estadoInicial();

const RECURSOS = [
  ['combustible', 'Combustible'],
  ['soporteVital', 'Soporte vital'],
  ['energia', 'Energía'],
  ['casco', 'Casco / escudo'],
  ['estres', 'Estrés', true],
];
function construirPanelRecursos() {
  const p = $('filasRecursos');
  p.innerHTML = '';
  for (const [k, nombre] of RECURSOS) {
    p.insertAdjacentHTML('beforeend', `<div class="fila"><span>${nombre}</span><div class="barra"><div id="barra_${k}"></div></div><b id="valor_${k}">100</b></div>`);
  }
}
function actualizarRecursos() {
  for (const [k, , inverso] of RECURSOS) {
    const v = st.recursos[k];
    const bueno = inverso ? 100 - v : v;
    const b = $('barra_' + k);
    b.style.width = v + '%';
    b.style.background = bueno > 50 ? 'var(--verde)' : bueno > 25 ? 'var(--naranja)' : 'var(--rojo)';
    $('valor_' + k).textContent = Math.round(v);
  }
}
function aplicar(efectos) {
  if (!efectos) return;
  for (const [k, v] of Object.entries(efectos)) {
    if (k in st.recursos) st.recursos[k] = limitar(st.recursos[k] + v, 0, 100);
    else if (k === 'demora') st.demoras += v;
  }
  actualizarRecursos();
}
function verificar() {
  const r = st.recursos;
  if (r.combustible <= 0) throw new Falla('Se agotó el combustible.');
  if (r.soporteVital <= 0) throw new Falla('Se agotó el soporte vital de la tripulación.');
  if (r.casco <= 0) throw new Falla('La nave sufrió daños estructurales irreparables.');
}
// El estrés aumenta el margen de error de los minijuegos (como pide el documento)
const dificultad = () => 1 + st.recursos.estres / 100;

async function decidir(def) {
  const i = await mostrarDecision(def);
  const op = def.opciones[i];
  aplicar(op.efectos);
  if (op.calidad !== undefined) st.calidades.problemas.push(op.calidad);
  st.registro.push(`${def.titulo}: ${op.texto}`);
  verificar();
  return op;
}

// ---------------------------------------------------------------
// DECISIONES (datos históricos del documento; alternativas = juego)
// ---------------------------------------------------------------
const DEC = {
  CARGA: {
    titulo: 'Carga útil', quien: 'INGENIERÍA DE CARGA',
    texto: 'Cada kilo extra consume combustible en el despegue. ¿Qué llevamos a la Luna?',
    opciones: [
      { texto: 'Equipo científico completo + 2 contenedores extra de muestras', detalle: 'Más ciencia posible, menos margen de combustible.', efectos: { combustible: -10, estres: 5 }, calidad: 0.75, carga: 'COMPLETA' },
      { texto: 'Carga equilibrada (como la misión real)', detalle: 'PSEP, LRRR, SWC, cámara de TV y herramientas de muestreo.', efectos: { combustible: -4 }, calidad: 1, carga: 'EQUILIBRADA' },
      { texto: 'Solo lo indispensable', detalle: 'Más combustible de reserva, pero sin sismómetro ni retrorreflector.', efectos: { combustible: 6 }, calidad: 0.6, carga: 'MINIMA' },
    ],
  },
  GONOGO: [
    {
      titulo: 'Encuesta GO / NO-GO', quien: 'METEOROLOGÍA',
      texto: 'Hay una tormenta eléctrica a 30 km de la plataforma. Un rayo podría dañar la electrónica del cohete.',
      opciones: [
        { texto: 'Esperar una hora a que se aleje', detalle: 'Más seguro, pero perdemos tiempo de la ventana de lanzamiento.', efectos: { demora: 1, estres: -5 }, calidad: 1 },
        { texto: 'Lanzar igual', detalle: 'Ahorramos tiempo, pero arriesgamos la nave.', efectos: { casco: -20, energia: -10, estres: 10 }, calidad: 0.2 },
      ],
    },
    {
      titulo: 'Encuesta GO / NO-GO', quien: 'PROPULSIÓN',
      texto: 'Una válvula de hidrógeno tiene una fuga leve en la plataforma.',
      opciones: [
        { texto: 'Mandar al equipo a ajustarla', detalle: 'La cuenta regresiva se detiene un rato.', efectos: { demora: 1 }, calidad: 1 },
        { texto: 'Seguir con la cuenta regresiva', detalle: 'Perdemos algo de combustible.', efectos: { combustible: -8, estres: 5 }, calidad: 0.4 },
      ],
    },
    {
      titulo: 'Encuesta GO / NO-GO', quien: 'S-II',
      texto: 'Un sensor de la segunda etapa marca una lectura rara de vibración.',
      opciones: [
        { texto: 'Revisarlo antes de lanzar', detalle: 'Demora, pero sabremos si es real.', efectos: { demora: 1 }, calidad: 1 },
        { texto: 'Ignorarlo: probablemente es el sensor', detalle: 'Si era real, lo vamos a sentir en la separación del S-II.', efectos: { estres: 5 }, calidad: 0.3, bandera: 'riesgoSII' },
      ],
    },
  ],
  VIAJE: [
    {
      titulo: '¡Problema a bordo!', quien: 'EECOM',
      texto: 'Baja la presión de un tanque de oxígeno del Módulo de Servicio. Estamos a mitad de camino.',
      opciones: [
        { texto: 'Aislar el tanque y pasar al de reserva', detalle: 'Perdemos parte del oxígeno y energía, pero controlado.', efectos: { soporteVital: -15, energia: -10 }, calidad: 1 },
        { texto: 'Acelerar el viaje con un encendido extra', detalle: 'Llegamos antes, pero gastamos combustible.', efectos: { combustible: -15, soporteVital: -5 }, calidad: 0.6 },
        { texto: 'Ignorarlo y seguir', detalle: 'Riesgoso: la fuga puede empeorar.', efectos: { soporteVital: -35, estres: 15 }, calidad: 0.1 },
      ],
    },
    {
      titulo: '¡Problema a bordo!', quien: 'EECOM',
      texto: 'Un panel eléctrico pierde voltaje: uno de los buses de energía falla.',
      opciones: [
        { texto: 'Reparar desde el Columbia', detalle: 'Collins trabaja un rato en el panel.', efectos: { energia: -10, demora: 1 }, calidad: 1 },
        { texto: 'Apagar sistemas no esenciales', detalle: 'Ahorramos energía, pero la tripulación pasa frío.', efectos: { energia: -5, estres: 8 }, calidad: 0.7 },
        { texto: 'Ignorarlo', detalle: 'Peligroso para la computadora de navegación.', efectos: { energia: -30, estres: 15 }, calidad: 0.1 },
      ],
    },
  ],
  CORRECCION: {
    titulo: 'Corrección de trayectoria', quien: 'FIDO',
    texto: 'El plan permite hasta 4 correcciones a mitad de camino. La trayectoria se ve bastante bien.',
    opciones: [
      { texto: 'Hacer la corrección', detalle: 'Gasta un poco de combustible, llegamos exactos.', efectos: { combustible: -3 }, calidad: 1 },
      { texto: 'Saltearla', detalle: 'Ahorramos combustible si la trayectoria realmente es buena.', efectos: {}, calidad: 0.8, azar: true },
    ],
  },
  ZONA: {
    titulo: 'Zona de alunizaje', quien: 'FIDO / GEOLOGÍA',
    texto: 'Elegí la zona de alunizaje. Ojo: el piloto automático tiene un pequeño error y apunta a un campo de rocas cercano.',
    opciones: [
      { texto: 'Zona A: junto al cráter Oeste', detalle: 'Riesgo ALTO: muchas rocas grandes.', efectos: { estres: 10 }, calidad: 0.3, zona: 'A' },
      { texto: 'Zona B: Tranquility Base (la del plan)', detalle: 'Riesgo MENOR: terreno despejado.', efectos: {}, calidad: 1, zona: 'B' },
      { texto: 'Zona C: llanura irregular', detalle: 'Riesgo MEDIO: cráteres chicos.', efectos: { estres: 4 }, calidad: 0.7, zona: 'C' },
    ],
  },
  FIN_EVA: {
    titulo: '¿Terminar la caminata?', quien: 'CAPCOM',
    texto: 'Todavía quedan objetivos sin completar. ¿Vuelven al Eagle?',
    opciones: [
      { texto: 'Sí, volver a la cabina', detalle: 'Se pierden los objetivos pendientes.' },
      { texto: 'No, seguir explorando', detalle: 'Vigilá el oxígeno.' },
    ],
  },
};

// Consumo de recursos al empezar cada etapa (el tiempo pasa)
const CONSUMO = {
  VIAJE: { soporteVital: -6, energia: -6 },
  LOI: { soporteVital: -2, energia: -3 },
  ALUNIZAJE: { energia: -3 },
  EVA: { soporteVital: -4 },
  ACOPLE_RV: { energia: -3 },
  TEI: { soporteVital: -3, energia: -3 },
  REINGRESO: { soporteVital: -4, energia: -5 },
};

// ---------------------------------------------------------------
// DIBUJO: colores, formas y vehículos (en metros, eje Y hacia arriba)
// ---------------------------------------------------------------
const COL = {
  blanco: '#ecebe4', negro: '#1d1d20', gris: '#7d8086', grisC: '#c4c5c9', grisO: '#45474c',
  plata: '#cfd2d6', oro: '#d4a537', bronce: '#8f6538', rojo: '#b22234', azulB: '#3c3b6e', naranja: '#f07a1e',
};

function poli(c, pts, col) {
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fill();
}
function trap(c, x, y, h, w1, w2, col) {
  poli(c, [x - w1 / 2, y, x + w1 / 2, y, x + w2 / 2, y + h, x - w2 / 2, y + h], col);
}
function caja(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x - w / 2, y, w, h); }
function linea(c, x1, y1, x2, y2, col, ancho) {
  c.strokeStyle = col;
  c.lineWidth = ancho;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

// Cada pieza se dibuja con origen en su base, apuntando hacia arriba
const PIEZA = {
  sic(c) {
    for (const x of [-3.3, 0, 3.3]) trap(c, x, 0, 5.8, 3.4, 1.5, COL.grisO);
    caja(c, 0, 5.8, 10.1, 36.3, COL.blanco);
    caja(c, -2.525, 5.8, 5.05, 7, COL.negro);
    caja(c, 0, 24, 10.1, 3, COL.negro);
    poli(c, [-5.05, 5.8, -7.6, 5.8, -5.05, 10.5], COL.negro);
    poli(c, [5.05, 5.8, 7.6, 5.8, 5.05, 10.5], COL.negro);
  },
  sii(c) {
    for (const x of [-3, 0, 3]) trap(c, x, -2.6, 2.6, 2.2, 1, COL.grisO);
    caja(c, 0, 0, 10.1, 24.9, COL.blanco);
    caja(c, 0, 5.2, 10.1, 1.2, COL.negro);
  },
  sivb(c, conAdaptador) {
    let y = 0;
    if (conAdaptador) { trap(c, 0, 0, 3, 10.1, 6.6, COL.blanco); y = 3; } else trap(c, 0, -3.4, 3.4, 2.1, 1, COL.grisO);
    caja(c, 0, y, 6.6, 14.8, COL.blanco);
    caja(c, 0, y, 6.6, 3, COL.negro);
    caja(c, 0, y + 14.8, 6.6, 0.9, COL.grisC);
  },
  sla(c) { trap(c, 0, 0, 8.5, 6.6, 3.9, COL.plata); },
  sm(c) {
    trap(c, 0, -2.6, 2.6, 2.5, 1, COL.grisO);
    caja(c, 0, 0, 3.9, 4.9, COL.plata);
    caja(c, 0, 2.4, 3.95, 1.3, COL.blanco);
  },
  cm(c, y = 0) {
    caja(c, 0, y, 3.9, 0.3, COL.bronce);
    trap(c, 0, y + 0.3, 2.5, 3.9, 0.85, COL.plata);
    caja(c, 0, y + 2.8, 0.8, 0.4, COL.grisO);
    c.fillStyle = COL.negro;
    c.fillRect(-0.95, y + 1.3, 0.45, 0.4);
    c.fillRect(0.5, y + 1.3, 0.45, 0.4);
  },
  csm(c) { PIEZA.sm(c); PIEZA.cm(c, 4.9); },
  les(c) {
    trap(c, 0, 0, 3.25, 4.05, 0.95, COL.blanco);
    linea(c, -0.5, 3.2, -0.3, 5.5, COL.grisO, 0.15);
    linea(c, 0.5, 3.2, 0.3, 5.5, COL.grisO, 0.15);
    caja(c, 0, 5.5, 0.66, 4.7, COL.blanco);
    trap(c, 0, 10.2, 1.3, 0.66, 0.1, COL.negro);
  },
  // Módulo lunar Eagle. op: { plegado, soloAscenso, soloDescenso, escalera }
  lm(c, op = {}) {
    const R = op.plegado ? 2.7 : 4.7;
    if (!op.soloAscenso) {
      for (const s of [-1, 1]) {
        linea(c, s * 2.1, 2.8, s * R, 0.35, COL.oro, 0.22);
        linea(c, s * 1.4, 1.5, s * (2.1 + (R - 2.1) * 0.55), 2.8 + (0.35 - 2.8) * 0.55, COL.grisC, 0.12);
        caja(c, s * R, 0, 0.94, 0.3, COL.oro);
      }
      trap(c, 0, 0.3, 1.2, 1.5, 0.8, COL.grisO);
      caja(c, 0, 1.5, 4.2, 1.7, COL.oro);
      caja(c, 0, 1.4, 4.0, 0.15, COL.negro);
      if (op.escalera) {
        linea(c, 2.3, 3.2, 4.4, 1.0, COL.grisC, 0.08);
        linea(c, 2.7, 3.2, 4.8, 1.0, COL.grisC, 0.08);
        for (let i = 1; i <= 9; i++) {
          const t = i / 10;
          linea(c, lerp(2.3, 4.4, t), lerp(3.2, 1.0, t), lerp(2.7, 4.8, t), lerp(3.2, 1.0, t), COL.grisC, 0.06);
        }
        caja(c, 2.6, 3.15, 1.1, 0.08, COL.grisC);
      }
    }
    if (!op.soloDescenso) {
      const y = 3.2;
      caja(c, 0, y, 3.2, 2.6, COL.grisC);
      caja(c, -1.9, y + 0.4, 0.8, 1.8, COL.negro);
      poli(c, [1.6, y + 1.5, 0.9, y + 2.3, 1.6, y + 2.3], COL.negro);
      caja(c, 0, y + 2.6, 0.85, 0.5, COL.grisO);
      linea(c, -1.2, y + 2.6, -1.5, y + 3.6, COL.grisC, 0.07);
      linea(c, 1.0, y + 2.4, 1.8, y + 3.1, COL.grisC, 0.07);
      caja(c, 1.8, y + 3.05, 0.7, 0.08, COL.blanco);
    }
  },
};

// Dibuja una pieza en (x, y) de pantalla. ang = giro horario (0 = hacia arriba). S = píxeles por metro
function dibujarPieza(c, tipo, x, y, ang, S, op, alfa = 1) {
  c.save();
  c.globalAlpha = alfa;
  c.translate(x, y);
  c.rotate(ang);
  c.scale(S, -S);
  PIEZA[tipo](c, op);
  c.restore();
}
// Punto de pantalla a "h" metros sobre la base de una pieza girada
function puntoEje(x, y, ang, h, S) { return [x + Math.sin(ang) * h * S, y - Math.cos(ang) * h * S]; }

// Estrellas fijas
const ESTRELLAS = (() => {
  const r = semilla(7);
  return Array.from({ length: 170 }, () => ({ x: r() * ANCHO, y: r() * ALTO, t: 0.4 + r() * 1.4 }));
})();
function dibujarEstrellas(c, alfa) {
  if (alfa <= 0) return;
  c.fillStyle = '#fff';
  for (const e of ESTRELLAS) {
    c.globalAlpha = alfa * (0.4 + (e.t / 1.8) * 0.6);
    c.fillRect(e.x, e.y, e.t, e.t);
  }
  c.globalAlpha = 1;
}
function dibujarTierra(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, '#5aa0ff');
  g.addColorStop(1, '#1a3f8f');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.save();
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip();
  c.fillStyle = '#3f8f4a';
  for (const [dx, dy, rr] of [[-0.35, -0.1, 0.32], [0.25, 0.25, 0.25], [0.1, -0.45, 0.18]]) {
    c.beginPath(); c.ellipse(x + dx * r, y + dy * r, rr * r, rr * r * 0.7, 0.5, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = 'rgba(255,255,255,0.75)';
  c.lineWidth = Math.max(1, r * 0.05);
  for (const [dy, a0] of [[-0.25, 0.2], [0.1, 1.2], [0.45, 2.4]]) {
    c.beginPath(); c.arc(x, y + dy * r, r * 0.7, a0, a0 + 1); c.stroke();
  }
  c.restore();
  c.strokeStyle = 'rgba(140,190,255,0.5)';
  c.lineWidth = Math.max(1, r * 0.04);
  c.beginPath(); c.arc(x, y, r * 1.02, 0, Math.PI * 2); c.stroke();
}
function dibujarLuna(c, x, y, r) {
  c.fillStyle = '#a8a59d';
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.save();
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip();
  c.fillStyle = '#86837c';
  for (const [dx, dy, rr] of [[-0.3, -0.2, 0.25], [0.2, -0.35, 0.18], [0.1, 0.15, 0.3], [-0.45, 0.3, 0.12], [0.45, 0.1, 0.1]]) {
    c.beginPath(); c.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

// Partículas (fuego, humo, polvo, agua)
class Particulas {
  constructor() { this.l = []; }
  emitir(x, y, vx, vy, vida, tam, color, disp = 0) {
    this.l.push({ x, y, vx: vx + azar(-disp, disp), vy: vy + azar(-disp, disp), vida, max: vida, tam, color });
  }
  actualizar(dt, gravedad = 0) {
    for (const p of this.l) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += gravedad * dt;
      p.vida -= dt;
    }
    this.l = this.l.filter((p) => p.vida > 0);
  }
  dibujar(c, conv = (x, y) => [x, y], escala = 1) {
    for (const p of this.l) {
      const t = p.vida / p.max;
      const [sx, sy] = conv(p.x, p.y);
      c.globalAlpha = t;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(sx, sy, Math.max(0.5, p.tam * escala * (1.6 - t * 0.6)), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------
// ESCENA: KENNEDY Y LANZAMIENTO (mundo en metros)
// ---------------------------------------------------------------
class EscenaLanzamiento {
  constructor() {
    this.S = 2.4;
    this.x = 0; this.y = 0; this.v = 0; this.pitch = 0; this.tl = 0;
    this.despego = false;
    this.acelerando = true;
    this.motor = null;
    this.fuegoLES = 0;
    this.brazos = 0;
    this.camX = 0; this.camY = 0;
    this.fuego = new Particulas();
    this.humo = new Particulas();
    this.piezas = [
      { tipo: 'sla', off: 85.7 }, { tipo: 'csm', off: 94.2 }, { tipo: 'les', off: 99.1 },
      { tipo: 'sivb', off: 67, op: true }, { tipo: 'sii', off: 42.1 }, { tipo: 'sic', off: 0 },
    ].map((p) => ({ ...p, unida: true, x: 0, y: p.off, ang: 0, vx: 0, vy: 0, va: 0 }));
  }
  pieza(tipo) { return this.piezas.find((p) => p.tipo === tipo); }
  eje() { return [Math.sin(this.pitch), Math.cos(this.pitch)]; }
  separar(tipo, empuje, giro) {
    const p = this.pieza(tipo);
    const [ex, ey] = this.eje();
    p.unida = false;
    p.vx = ex * this.v + empuje[0];
    p.vy = ey * this.v + empuje[1];
    p.va = giro;
  }
  pantalla(x, y) { return [ANCHO / 2 + (x - this.camX) * this.S, ALTO - 70 - (y - this.camY) * this.S]; }
  actualizar(dt) {
    if (this.despego) {
      this.tl += dt;
      if (this.acelerando) this.v += (3 + 0.6 * this.tl) * dt;
      this.pitch = limitar((this.tl - 8) * 0.021, 0, 0.7);
      const [ex, ey] = this.eje();
      this.x += ex * this.v * dt;
      this.y += ey * this.v * dt;
    }
    const [ex, ey] = this.eje();
    for (const p of this.piezas) {
      if (p.unida) {
        p.x = this.x + ex * p.off;
        p.y = this.y + ey * p.off;
        p.ang = this.pitch;
      } else {
        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.ang += p.va * dt;
      }
    }
    if (this.motor) {
      const p = this.pieza(this.motor);
      const base = this.motor === 'sic' ? -1 : this.motor === 'sii' ? -2.6 : 0;
      const fx = p.x + Math.sin(p.ang) * base;
      const fy = p.y + Math.cos(p.ang) * base;
      const tam = this.motor === 'sic' ? 4.5 : this.motor === 'sii' ? 3.2 : 2;
      const n = this.motor === 'sic' ? 7 : 4;
      const vx = Math.sin(p.ang) * this.v;
      const vy = Math.cos(p.ang) * this.v;
      for (let i = 0; i < n; i++) {
        this.fuego.emitir(fx + azar(-tam, tam) * Math.cos(p.ang), fy, vx - ex * 70, vy - ey * 70, 0.45, tam, i % 2 ? '#ffd27a' : '#ff7a2a', 10);
      }
      if (this.y < 80 && this.motor === 'sic') {
        for (const s of [-1, 1]) this.humo.emitir(s * azar(8, 20), -8, s * azar(15, 40), azar(2, 10), 3, 6, '#d8d8d8', 4);
      }
    }
    if (this.fuegoLES > 0) {
      this.fuegoLES -= dt;
      const p = this.pieza('les');
      this.fuego.emitir(p.x + Math.sin(p.ang) * 5.5, p.y + Math.cos(p.ang) * 5.5, p.vx - Math.sin(p.ang) * 50, p.vy - Math.cos(p.ang) * 50, 0.3, 1.2, '#ffb050', 4);
    }
    this.fuego.actualizar(dt);
    this.humo.actualizar(dt, 1);
    this.camY = Math.max(0, this.y + 55 - (ALTO / 2 - 70) / this.S);
    this.camX = lerp(this.camX, this.x, Math.min(1, dt * 3));
  }
  dibujar(c) {
    const t = limitar(this.y / 2500, 0, 1);
    const g = c.createLinearGradient(0, 0, 0, ALTO);
    g.addColorStop(0, mezclarColor('#3d7fd1', '#000005', t));
    g.addColorStop(1, mezclarColor('#cfe8ff', '#070b1a', t));
    c.fillStyle = g;
    c.fillRect(0, 0, ANCHO, ALTO);
    dibujarEstrellas(c, limitar((this.y - 900) / 1500, 0, 1));
    const conv = (x, y) => this.pantalla(x, y);

    const [, sueloY] = this.pantalla(0, -8);
    if (sueloY < ALTO + 50) {
      // VAB a lo lejos
      const [vx, vy] = this.pantalla(-230, -8);
      c.fillStyle = '#a9adb3';
      c.fillRect(vx - 45 * this.S, vy - 120 * this.S, 90 * this.S, 120 * this.S);
      c.fillStyle = COL.rojo; c.fillRect(vx - 35 * this.S, vy - 105 * this.S, 22 * this.S, 13 * this.S);
      c.fillStyle = COL.azulB; c.fillRect(vx - 35 * this.S, vy - 105 * this.S, 9 * this.S, 7 * this.S);
      c.fillStyle = '#868a91'; c.fillRect(vx + 5 * this.S, vy - 100 * this.S, 22 * this.S, 100 * this.S);
      // suelo y plataforma
      c.fillStyle = '#5e7a3e';
      c.fillRect(0, sueloY, ANCHO, ALTO - sueloY + 10);
      const [px, py] = this.pantalla(-40, -8);
      c.fillStyle = '#b4b0a6';
      c.fillRect(px, py - 2, 80 * this.S, 6);
      const [mx, my] = this.pantalla(-28, 0);
      c.fillStyle = COL.grisO;
      c.fillRect(mx, my, 56 * this.S, 8 * this.S);
      // torre umbilical
      const [tx, ty] = this.pantalla(-16, 0);
      const anchoT = 6 * this.S;
      const altoT = 125 * this.S;
      c.strokeStyle = '#b8402c';
      c.lineWidth = 2;
      c.strokeRect(tx, ty - altoT, anchoT, altoT);
      c.beginPath();
      for (let h = 0; h < 125; h += 8) {
        const y1 = ty - h * this.S;
        const y2 = ty - (h + 8) * this.S;
        c.moveTo(tx, y1); c.lineTo(tx + anchoT, y2);
        c.moveTo(tx, y2); c.lineTo(tx + anchoT, y2);
      }
      c.stroke();
      c.fillStyle = '#b8402c';
      for (const h of [38, 62, 82, 101]) {
        const largo = (16 - 6 - 3) * this.S * (1 - this.brazos);
        c.fillRect(tx + anchoT, ty - h * this.S, largo, 4);
      }
      c.fillRect(tx - 10, ty - altoT - 6, anchoT + 50, 5);
    }
    this.humo.dibujar(c, conv, this.S);
    for (const p of this.piezas) {
      const [sx, sy] = this.pantalla(p.x, p.y);
      if (sx > -400 && sx < ANCHO + 400 && sy > -400 && sy < ALTO + 600) dibujarPieza(c, p.tipo, sx, sy, p.ang, this.S, p.op);
    }
    this.fuego.dibujar(c, conv, this.S);
  }
}

// ---------------------------------------------------------------
// ESCENA: ESPACIO (transposición, viaje, órbita, reencuentro)
// ---------------------------------------------------------------
class EscenaEspacio {
  constructor(fondo) {
    this.fondo = fondo;
    this.S = 6;
    this.objetos = [];
    this.ventana = null;
    this.fuego = new Particulas();
    this.t = 0;
  }
  agregar(o) { this.objetos.push({ alfa: 1, ...o }); return this.objetos[this.objetos.length - 1]; }
  actualizar(dt) {
    this.t += dt;
    for (const o of this.objetos) {
      if (o.motor) {
        const S = o.S || this.S;
        const [nx, ny] = puntoEje(o.x, o.y, o.ang, -2.8, S);
        const dx = -Math.sin(o.ang), dy = Math.cos(o.ang);
        for (let i = 0; i < 3; i++) this.fuego.emitir(nx, ny, dx * 160, dy * 160, 0.3, 4, i % 2 ? '#ffd27a' : '#7ab8ff', 25);
      }
    }
    this.fuego.actualizar(dt);
  }
  dibujar(c) {
    c.fillStyle = '#02030a';
    c.fillRect(0, 0, ANCHO, ALTO);
    dibujarEstrellas(c, 1);
    if (this.fondo === 'tierra') dibujarTierra(c, 150, 560, 280);
    else if (this.fondo === 'luna') dibujarLuna(c, ANCHO / 2, ALTO + 820, 950);
    else if (this.fondo === 'viaje') { dibujarTierra(c, 110 - this.t * 2, 420, 55 - this.t * 0.6); dibujarLuna(c, 860, 120, 30 + this.t * 0.5); }
    else if (this.fondo === 'regreso') { dibujarLuna(c, 820, 470, 230); dibujarTierra(c, 120, 110, 24); }
    for (const o of this.objetos) {
      if (o.alfa <= 0) continue;
      if (o.dibujar) o.dibujar(c, o);
      else dibujarPieza(c, o.tipo, o.x, o.y, o.ang, o.S || this.S, o.op, o.alfa);
    }
    this.fuego.dibujar(c);
    if (this.ventana) this.ventana(c);
  }
}

// Los 2 pétalos visibles del adaptador SLA (se abren como una flor)
function dibujarPetalos(c, o) {
  c.save();
  c.globalAlpha = o.alfa;
  c.translate(o.x, o.y);
  c.rotate(Math.PI / 2);
  c.scale(6, -6);
  for (const s of [-1, 1]) {
    const pts = [0, 0, 3.3, 0, 1.95, 8.5, 0, 8.5];
    const fuera = [];
    const a = -s * o.giro;
    for (let i = 0; i < pts.length; i += 2) {
      const px = s * pts[i] - s * 3.3;
      const py = pts[i + 1];
      fuera.push(px * Math.cos(a) - py * Math.sin(a) + s * 3.3 + s * o.desp, px * Math.sin(a) + py * Math.cos(a) - o.desp * 0.3);
    }
    poli(c, fuera, COL.plata);
    c.strokeStyle = '#9a9ea4';
    c.lineWidth = 0.1;
    c.stroke();
  }
  c.restore();
}

// ---------------------------------------------------------------
// MINIJUEGO: medidor de separación (momento justo)
// ---------------------------------------------------------------
async function medidor(tituloTxt, ayuda, dur) {
  const m = $('minijuego');
  m.innerHTML = `<div class="panelMini"><h2>${tituloTxt}</h2><p>${ayuda}</p><div class="medidor"><div class="zonaVerde"></div><div class="aguja" id="aguja"></div></div></div>`;
  m.classList.remove('oculto');
  limpiarEntrada();
  let t = 0, q = 0, ok = false;
  await cadaCuadro((dt) => {
    t += dt;
    const p = t / dur;
    $('aguja').style.left = Math.min(100, p * 100) + '%';
    if (PRUEBA && p >= 0.5) accion = true;
    if (consumirAccion()) { q = limitar(1 - Math.abs(p - 0.5) / 0.5, 0, 1); ok = true; return true; }
    return p >= 1;
  });
  m.classList.add('oculto');
  if (ok) exito(); else sonido(180, 0.3);
  titulo(ok ? `Separación con ${pct(q)} de precisión` : '¡Tarde! Separación automática: se desperdició impulso', 2.5);
  return q;
}

// ---------------------------------------------------------------
// MINIJUEGO: acople visto desde la ventana del Columbia
// ---------------------------------------------------------------
async function minijuegoAcople(esc, dif, nombre) {
  const v = { d: 20, vel: 1, dx: azar(-1.5, 1.5), dy: azar(-1.5, 1.5), vx: 0, vy: 0, intentos: 1 };
  const tol = 0.6 / dif;
  const m = $('minijuego');
  m.innerHTML = `<div class="panelMini"><h2>ACOPLE CON ${nombre.toUpperCase()}</h2><p>Flechas / W A S D: alinear la cruz verde con la mira blanca · E: acelerar · Q: frenar</p><p id="datosAcople" class="reloj" style="font-size:1.1em"></p></div>`;
  m.classList.remove('oculto');
  esc.ventana = (c) => {
    c.fillStyle = '#010208';
    c.fillRect(0, 0, ANCHO, ALTO);
    c.save();
    c.translate(-v.dx * 6, v.dy * 6);
    dibujarEstrellas(c, 1);
    c.restore();
    const f = 380 / Math.max(v.d, 0.6);
    const tx = ANCHO / 2 - v.dx * f;
    const ty = ALTO / 2 + v.dy * f;
    // la otra nave vista de frente
    c.fillStyle = COL.grisC;
    c.fillRect(tx - 1.7 * f, ty - 1.4 * f, 3.4 * f, 2.8 * f);
    c.fillStyle = COL.oro;
    c.fillRect(tx - 2.1 * f, ty + 1.4 * f, 4.2 * f, 0.6 * f);
    c.fillStyle = COL.grisO;
    c.beginPath(); c.arc(tx, ty, 0.45 * f, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#50dc78';
    c.lineWidth = Math.max(2, 0.08 * f);
    c.beginPath();
    c.moveTo(tx - 0.35 * f, ty); c.lineTo(tx + 0.35 * f, ty);
    c.moveTo(tx, ty - 0.35 * f); c.lineTo(tx, ty + 0.35 * f);
    c.stroke();
    // mira fija
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(ANCHO / 2 - 50, ALTO / 2); c.lineTo(ANCHO / 2 + 50, ALTO / 2);
    c.moveTo(ANCHO / 2, ALTO / 2 - 50); c.lineTo(ANCHO / 2, ALTO / 2 + 50);
    c.stroke();
    c.beginPath(); c.arc(ANCHO / 2, ALTO / 2, 22, 0, Math.PI * 2); c.stroke();
    // marco de la ventana
    c.fillStyle = '#16181f';
    c.beginPath();
    c.rect(0, 0, ANCHO, ALTO);
    if (c.roundRect) c.roundRect(70, 30, ANCHO - 140, ALTO - 60, 60);
    else c.rect(70, 30, ANCHO - 140, ALTO - 60);
    c.fill('evenodd');
  };
  limpiarEntrada();
  let calidad = 0;
  await cadaCuadro((dt) => {
    v.vx += azar(-1, 1) * 0.6 * dif * dt;
    v.vy += azar(-1, 1) * 0.6 * dif * dt;
    const corr = 1.1 * dt;
    if (abajoTecla('izq')) v.vx -= corr;
    if (abajoTecla('der')) v.vx += corr;
    if (abajoTecla('arriba')) v.vy += corr;
    if (abajoTecla('abajo')) v.vy -= corr;
    if (PRUEBA) { v.vx -= (v.dx * 2 + v.vx * 2) * dt; v.vy -= (v.dy * 2 + v.vy * 2) * dt; v.vel = 0.9; }
    v.vx *= 1 - 0.6 * dt;
    v.vy *= 1 - 0.6 * dt;
    v.dx = limitar(v.dx + v.vx * dt, -5, 5);
    v.dy = limitar(v.dy + v.vy * dt, -5, 5);
    if (teclas.KeyE) v.vel = Math.min(3, v.vel + 0.8 * dt);
    if (teclas.KeyQ) v.vel = Math.max(0.2, v.vel - 0.8 * dt);
    v.d -= v.vel * dt;
    const des = Math.hypot(v.dx, v.dy);
    $('datosAcople').textContent = `Distancia ${Math.max(0, v.d).toFixed(1)} m · Velocidad ${v.vel.toFixed(2)} m/s · Desalineación ${des.toFixed(2)} m · Intento ${v.intentos}/4`;
    if (v.d <= 0) {
      if ((des <= tol && v.vel <= 1.2) || v.intentos >= 4) {
        calidad = des > tol ? 0.15 : limitar(1 - (des / tol) * 0.4 - (v.vel / 1.2) * 0.2 - (v.intentos - 1) * 0.2, 0.1, 1);
        return true;
      }
      v.intentos++;
      titulo(v.vel > 1.2 ? '¡Choque demasiado rápido! Retroceso y nuevo intento' : '¡Contacto desalineado! Retroceso y nuevo intento', 3);
      sonido(160, 0.35);
      v.d = 8;
      v.vel = 0.8;
    }
    return false;
  });
  esc.ventana = null;
  m.classList.add('oculto');
  exito();
  titulo(`¡Acople firme! Calidad ${pct(calidad)}`, 3);
  return { calidad, intentos: v.intentos };
}

function registrarAcople(r, que) {
  st.calidades.nav.push(r.calidad);
  aplicar({ combustible: -(2 + 3 * (r.intentos - 1)) });
  st.registro.push(`Acople (${que}): ${pct(r.calidad)} en ${r.intentos} intento(s)`);
}

// ---------------------------------------------------------------
// ESCENA: MAPA DE ZONAS DE ALUNIZAJE
// ---------------------------------------------------------------
class EscenaMapa {
  dibujar(c) {
    c.fillStyle = '#8f8c84';
    c.fillRect(0, 0, ANCHO, ALTO);
    const r = semilla(3);
    for (let i = 0; i < 60; i++) {
      const x = r() * ANCHO, y = r() * ALTO, rr = 4 + r() * 22;
      c.fillStyle = '#7b7870';
      c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#a7a49b'; c.lineWidth = 2; c.stroke();
    }
    c.fillStyle = '#6f6c65';
    c.beginPath(); c.arc(250, 270, 110, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 15px system-ui'; c.fillText('Cráter Oeste', 205, 275);
    const zonas = [['A', 365, 300, '#f0463c', 'Riesgo alto'], ['B', 560, 260, '#50dc78', 'Riesgo menor'], ['C', 760, 330, '#f0aa32', 'Riesgo medio']];
    for (const [z, x, y, col, txt] of zonas) {
      c.strokeStyle = col; c.lineWidth = 4;
      c.beginPath(); c.arc(x, y, 50, 0, Math.PI * 2); c.stroke();
      c.fillStyle = col; c.font = 'bold 30px system-ui'; c.fillText(z, x - 10, y + 10);
      c.font = 'bold 14px system-ui'; c.fillText(txt, x - 40, y + 72);
    }
    c.fillStyle = '#4b4943';
    for (let i = 0; i < 30; i++) { c.beginPath(); c.arc(345 + azarFijo(i) * 50, 280 + azarFijo(i + 50) * 45, 3, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#fff'; c.font = 'bold 18px system-ui';
    c.fillText('MAR DE LA TRANQUILIDAD — mapa de zonas', 30, ALTO - 30);
  }
}
function azarFijo(i) { return (Math.sin(i * 12.9898) * 43758.5453) % 1; }

// ---------------------------------------------------------------
// TERRENO LUNAR para el alunizaje (en metros)
// ---------------------------------------------------------------
const TERRENO = (() => {
  const r = semilla(1969);
  const crateres = [{ x: 690, r: 60, p: 12 }];
  for (let i = 0; i < 45; i++) {
    const x = r() * 2400;
    if (Math.abs(x - 1300) < 70) continue;
    crateres.push({ x, r: 3 + r() * 14, p: 1 + r() * 4 });
  }
  for (let i = 0; i < 6; i++) crateres.push({ x: 1800 + (r() - 0.5) * 60, r: 3 + r() * 4, p: 1 + r() * 1.5 });
  const rocas = [];
  for (let i = 0; i < 34; i++) rocas.push({ x: 800 + (r() - 0.5) * 90, r: 0.6 + r() * 2.6 });
  for (const cx of [1235, 1735]) for (let i = 0; i < 16; i++) rocas.push({ x: cx + (r() - 0.5) * 26, r: 0.8 + r() * 2.2 });
  for (let i = 0; i < 50; i++) {
    const x = r() * 2400;
    if (Math.abs(x - 1300) > 30) rocas.push({ x, r: 0.2 + r() * 0.5 });
  }
  const zonas = { A: 800, B: 1300, C: 1800 };
  const peligro = { A: 800, B: 1235, C: 1735 };
  function suelo(x) {
    let y = Math.sin(x * 0.05) * 0.6 + Math.sin(x * 0.013 + 1) * 1.5;
    if (Math.abs(x - 1300) < 30) y *= Math.abs(x - 1300) / 30;
    for (const c of crateres) {
      const d = Math.abs(x - c.x);
      if (d < c.r * 1.5) {
        if (d < c.r) y -= c.p * (1 - (d / c.r) ** 2);
        y += c.p * 0.18 * Math.exp(-(((d - c.r) / (c.r * 0.25)) ** 2));
      }
    }
    return y;
  }
  return { crateres, rocas, zonas, peligro, suelo };
})();

class EscenaAlunizaje {
  constructor(zona) {
    this.Z = 6;
    this.zona = zona;
    this.L = null;
    this.fuego = new Particulas();
    this.polvo = new Particulas();
    this.camX = 0;
    this.camY = 0;
    this.estado = 'vuelo';
    this.inclin = 0;
  }
  pantalla(x, y) { return [ANCHO / 2 + (x - this.camX) * this.Z, ALTO * 0.45 - (y - this.camY) * this.Z]; }
  actualizar(dt) {
    const L = this.L;
    if (!L) return;
    this.camX = L.x;
    this.camY = L.y;
    this.inclin = lerp(this.inclin, this.estado === 'choque' ? 1.3 : L.rcs * 0.12, Math.min(1, dt * 4));
    if (L.motor && this.estado === 'vuelo') {
      for (let i = 0; i < 3; i++) this.fuego.emitir(L.x + azar(-0.4, 0.4), L.y + 0.3, L.vx, L.vy - 18, 0.35, 0.5, i % 2 ? '#ffd27a' : '#ff8a3a', 1.5);
      const alt = L.y - TERRENO.suelo(L.x);
      if (alt < 18) {
        const sy = TERRENO.suelo(L.x);
        for (const s of [-1, 1]) this.polvo.emitir(L.x + s * azar(0, 3), sy + 0.2, s * azar(8, 20) * (1 - alt / 18), azar(0, 1.5), 1, 0.6, '#9c9890', 1);
      }
    }
    this.fuego.actualizar(dt);
    this.polvo.actualizar(dt);
  }
  dibujar(c) {
    c.fillStyle = '#02030a';
    c.fillRect(0, 0, ANCHO, ALTO);
    dibujarEstrellas(c, 1);
    dibujarTierra(c, 820, 90, 34);
    const conv = (x, y) => this.pantalla(x, y);
    // terreno
    const x0 = this.camX - ANCHO / 2 / this.Z - 2;
    const x1 = this.camX + ANCHO / 2 / this.Z + 2;
    c.fillStyle = '#8a8780';
    c.beginPath();
    let [sx, sy] = this.pantalla(x0, TERRENO.suelo(x0));
    c.moveTo(sx, ALTO + 10);
    for (let x = x0; x <= x1; x += 0.5) {
      [sx, sy] = this.pantalla(x, TERRENO.suelo(x));
      c.lineTo(sx, sy);
    }
    c.lineTo(sx, ALTO + 10);
    c.closePath();
    c.fill();
    // zonas
    for (const [z, zx] of Object.entries(TERRENO.zonas)) {
      if (zx < x0 - 40 || zx > x1 + 40) continue;
      const col = z === 'A' ? '#f0463c' : z === 'B' ? '#50dc78' : '#f0aa32';
      const [ax] = this.pantalla(zx - 25, 0);
      const [bx] = this.pantalla(zx + 25, 0);
      const [, zy] = this.pantalla(zx, TERRENO.suelo(zx));
      c.fillStyle = col;
      c.globalAlpha = 0.35;
      c.fillRect(ax, zy - 3, bx - ax, 6);
      c.globalAlpha = 1;
      c.fillRect((ax + bx) / 2 - 1, zy - 60, 2, 60);
      c.font = 'bold 16px system-ui';
      c.fillText('ZONA ' + z + (z === this.zona ? ' (elegida)' : ''), (ax + bx) / 2 + 5, zy - 48);
    }
    // rocas
    c.fillStyle = '#5f5c56';
    for (const r of TERRENO.rocas) {
      if (r.x < x0 - 5 || r.x > x1 + 5) continue;
      const [rx, ry] = this.pantalla(r.x, TERRENO.suelo(r.x));
      c.beginPath();
      c.ellipse(rx, ry, r.r * this.Z, r.r * this.Z * 0.65, 0, Math.PI, 0);
      c.fill();
    }
    this.polvo.dibujar(c, conv, this.Z);
    if (this.L) {
      const [lx, ly] = this.pantalla(this.L.x, this.L.y);
      dibujarPieza(c, 'lm', lx, ly, this.inclin, this.Z, {});
    }
    this.fuego.dibujar(c, conv, this.Z);
  }
}

// ---------------------------------------------------------------
// ESCENA: CAMINATA LUNAR (vista lateral, en píxeles)
// ---------------------------------------------------------------
const EVA = {
  P: 30,              // píxeles por metro
  ancho: 2400,
  eagleX: 320,
  g: 1.62 * 30,       // gravedad lunar
};
EVA.porche = { x0: EVA.eagleX + 2.05 * EVA.P, x1: EVA.eagleX + 3.2 * EVA.P, y: 3.2 * EVA.P };
EVA.escaleraX = EVA.eagleX + 4.6 * EVA.P;
function sueloEVA(x) {
  let y = 8 * Math.sin(x * 0.004) + 4 * Math.sin(x * 0.013);
  y *= limitar(Math.abs(x - EVA.eagleX) / 260, 0, 1);
  const d = Math.abs(x - 2150);
  if (d < 110) y -= 45 * (1 - (d / 110) ** 2);
  else if (d < 150) y += 8 * Math.exp(-(((d - 115) / 20) ** 2));
  return y;
}

const OBJ = {
  primerpaso: { nombre: 'Dar el primer paso en la Luna', puntos: 10, obligatorio: true },
  contingencia: { nombre: 'Muestra de contingencia (bolsa)', puntos: 20, herramienta: 'bolsa', obligatorio: true, x: 470, tipo: 'recolectar', accion: 'Recolectar con la bolsa' },
  bandera: { nombre: 'Plantar la bandera', puntos: 10, x: 540, tipo: 'instalar', accion: 'Plantar la bandera' },
  camara: { nombre: 'Instalar la cámara de TV', puntos: 10, x: 150, tipo: 'instalar', accion: 'Colocar la cámara de TV' },
  swc: { nombre: 'Colector de viento solar (SWC)', puntos: 20, x: 640, tipo: 'instalar', accion: 'Desplegar el colector SWC' },
  psep: { nombre: 'Sismómetro (PSEP)', puntos: 30, x: 860, tipo: 'instalar', accion: 'Instalar el sismómetro PSEP' },
  lrrr: { nombre: 'Retrorreflector láser (LRRR)', puntos: 30, x: 970, tipo: 'instalar', accion: 'Instalar el retrorreflector LRRR' },
  granel: { nombre: 'Muestra a granel (pala)', puntos: 25, herramienta: 'pala', x: 720, tipo: 'recolectar', accion: 'Recolectar con la pala' },
  doc1: { nombre: 'Muestra documentada 1', puntos: 15, herramienta: 'pinzas', foto: true, x: 1160, tipo: 'recolectar' },
  doc2: { nombre: 'Muestra documentada 2', puntos: 15, herramienta: 'pinzas', foto: true, x: 1340, tipo: 'recolectar' },
  doc3: { nombre: 'Muestra documentada 3', puntos: 15, herramienta: 'pinzas', foto: true, x: 1540, tipo: 'recolectar' },
  doc4: { nombre: 'Muestra documentada 4', puntos: 15, herramienta: 'pinzas', foto: true, x: 1760, tipo: 'recolectar' },
};
const ORDEN_OBJ = ['primerpaso', 'contingencia', 'bandera', 'camara', 'swc', 'psep', 'lrrr', 'granel', 'doc1', 'doc2', 'doc3', 'doc4'];
const CARGAS = {
  COMPLETA: [],
  EQUILIBRADA: ['doc3', 'doc4'],
  MINIMA: ['psep', 'lrrr', 'doc3', 'doc4'],
};
const HERRAMIENTAS = { bolsa: 'Bolsa de contingencia', pala: 'Pala', pinzas: 'Pinzas', camara: 'Cámara Hasselblad' };

class EscenaEVA {
  constructor() {
    this.modo = 'caminar';
    this.A = { x: EVA.eagleX + 2.6 * EVA.P, y: EVA.porche.y, vx: 0, vy: 0, enSuelo: true, dir: 1, fase: 0 };
    this.camX = this.A.x;
    this.herramienta = 'bolsa';
    this.flash = 0;
    this.ascY = 0;
    this.ascX = 0;
    this.motorAsc = false;
    this.banderaAng = 0;
    this.fuego = new Particulas();
  }
  pantalla(x, y) { return [ANCHO / 2 + (x - this.camX), ALTO - 95 - y]; }
  actualizar(dt) {
    if (this.modo === 'caminar') this.camX = limitar(lerp(this.camX, this.A.x, Math.min(1, dt * 4)), ANCHO / 2, EVA.ancho - ANCHO / 2);
    if (this.motorAsc) {
      const x = EVA.eagleX + this.ascX;
      const y = sueloEVA(EVA.eagleX) + 3.2 * EVA.P + this.ascY;
      for (let i = 0; i < 4; i++) this.fuego.emitir(x + azar(-8, 8), y, 0, -260, 0.35, 7, i % 2 ? '#ffd27a' : '#ff8a3a', 30);
    }
    this.fuego.actualizar(dt);
    this.flash = Math.max(0, this.flash - dt * 3);
  }
  dibujar(c) {
    c.fillStyle = '#02030a';
    c.fillRect(0, 0, ANCHO, ALTO);
    dibujarEstrellas(c, 1);
    dibujarTierra(c, 790, 95, 42);
    // colinas lejanas
    c.fillStyle = '#5d5a54';
    c.beginPath();
    c.moveTo(0, ALTO);
    for (let x = 0; x <= ANCHO; x += 20) c.lineTo(x, ALTO - 150 - 25 * Math.sin((x + this.camX * 0.3) * 0.006) - 12 * Math.sin((x + this.camX * 0.3) * 0.017));
    c.lineTo(ANCHO, ALTO);
    c.fill();
    // suelo
    c.fillStyle = '#9b978e';
    c.beginPath();
    c.moveTo(0, ALTO);
    for (let sx = 0; sx <= ANCHO; sx += 8) {
      const x = this.camX - ANCHO / 2 + sx;
      c.lineTo(sx, this.pantalla(x, sueloEVA(x))[1]);
    }
    c.lineTo(ANCHO, ALTO);
    c.fill();
    // Eagle
    const [ex, ey] = this.pantalla(EVA.eagleX, sueloEVA(EVA.eagleX));
    if (this.modo === 'despegue') {
      dibujarPieza(c, 'lm', ex, ey, 0, EVA.P, { soloDescenso: true, escalera: true });
      dibujarPieza(c, 'lm', ex + this.ascX, ey - this.ascY, this.ascX * 0.0015, EVA.P, { soloAscenso: true });
    } else {
      dibujarPieza(c, 'lm', ex, ey, 0, EVA.P, { escalera: true });
    }
    // objetivos
    for (const id of ORDEN_OBJ) {
      const o = OBJ[id];
      if (!o.x || !st.objetivos[id]) continue;
      const [ox, oy] = this.pantalla(o.x, sueloEVA(o.x));
      if (ox < -100 || ox > ANCHO + 100) continue;
      dibujarObjeto(c, id, ox, oy, st.objetivos[id], id === 'bandera' ? this.banderaAng : 0);
    }
    this.fuego.dibujar(c);
    if (this.modo === 'caminar') {
      const [ax, ay] = this.pantalla(this.A.x, this.A.y);
      dibujarAstronauta(c, ax, ay, this.A, this.herramienta);
    }
    if (this.flash > 0) {
      c.fillStyle = `rgba(255,255,255,${this.flash})`;
      c.fillRect(0, 0, ANCHO, ALTO);
    }
  }
}

function dibujarObjeto(c, id, x, y, estado, angBandera) {
  const o = OBJ[id];
  const hecho = estado === 'hecho';
  if (o.tipo === 'recolectar' && hecho) return;
  c.save();
  c.globalAlpha = o.tipo === 'instalar' && !hecho ? 0.3 : 1;
  if (id === 'bandera') {
    c.translate(x, y);
    c.rotate(angBandera);
    c.fillStyle = '#ccc'; c.fillRect(-1.5, -72, 3, 72); c.fillRect(0, -72, 46, 2);
    for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? '#fff' : COL.rojo; c.fillRect(2, -70 + i * 2.1, 44, 2.1); }
    c.fillStyle = COL.azulB; c.fillRect(2, -70, 18, 14.7);
  } else if (id === 'camara') {
    linea(c, x, y - 60, x - 14, y, '#222', 2); linea(c, x, y - 60, x + 14, y, '#222', 2); linea(c, x, y - 60, x, y, '#222', 2);
    c.fillStyle = COL.grisC; c.fillRect(x - 12, y - 72, 26, 16);
  } else if (id === 'swc') {
    c.fillStyle = '#ccc'; c.fillRect(x - 1.5, y - 100, 3, 100);
    c.fillStyle = '#e8eaee'; c.fillRect(x + 3, y - 95, 22, 80);
  } else if (id === 'psep') {
    c.fillStyle = COL.oro; c.fillRect(x - 20, y - 30, 40, 30);
    c.fillStyle = '#1c2450'; c.fillRect(x - 70, y - 28, 48, 7); c.fillRect(x + 22, y - 28, 48, 7);
    linea(c, x + 12, y - 30, x + 18, y - 70, '#ccc', 2);
  } else if (id === 'lrrr') {
    linea(c, x - 22, y, x - 18, y - 30, '#ccc', 3); linea(c, x + 22, y, x + 18, y - 22, '#ccc', 3);
    c.translate(x, y - 28); c.rotate(-0.3);
    c.fillStyle = COL.plata; c.fillRect(-30, -12, 60, 14);
    c.fillStyle = '#222';
    for (let i = 0; i < 8; i++) c.fillRect(-27 + i * 7.3, -10, 4, 4);
  } else if (id === 'granel') {
    c.fillStyle = '#6d6a62'; c.beginPath(); c.ellipse(x, y, 32, 6, 0, 0, Math.PI * 2); c.fill();
  } else {
    // rocas: contingencia y documentadas
    const grande = id.startsWith('doc');
    c.fillStyle = grande ? '#55524c' : '#615e58';
    poli(c, grande ? [x - 18, y, x - 12, y - 18, x + 4, y - 24, x + 18, y - 10, x + 20, y] : [x - 9, y, x - 5, y - 10, x + 6, y - 12, x + 10, y], c.fillStyle);
    if (grande) { c.fillStyle = '#111'; c.fillRect(x + 30, y - 36, 3, 36); c.fillRect(x + 22, y - 36, 18, 3); }
    if (estado === 'fotografiada') { c.fillStyle = '#ffd246'; c.font = 'bold 14px system-ui'; c.fillText('📷', x - 8, y - 32); }
  }
  c.restore();
}

function dibujarAstronauta(c, x, y, A, herramienta) {
  const d = A.dir;
  const piernas = A.enSuelo ? Math.sin(A.fase) * 8 : 6;
  c.save();
  c.translate(x, y);
  c.scale(d, 1);
  c.strokeStyle = COL.blanco; c.lineWidth = 7; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-3, -22); c.lineTo(-3 + piernas, 0); c.moveTo(3, -22); c.lineTo(3 - piernas, 0); c.stroke();
  c.fillStyle = '#dcdcd4'; c.fillRect(-14, -48, 10, 24); // mochila PLSS
  c.fillStyle = COL.blanco; c.fillRect(-7, -46, 16, 26);
  c.beginPath(); c.moveTo(6, -42); c.lineTo(16, -30); c.stroke(); // brazo
  c.fillStyle = COL.blanco; c.beginPath(); c.arc(1, -54, 9, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#d4a537'; c.beginPath(); c.arc(4, -54, 6, -1.2, 1.2); c.fill(); // visor dorado
  c.lineWidth = 2; c.strokeStyle = '#aaa';
  if (herramienta === 'pala') { linea(c, 16, -30, 30, -2, '#bbb', 2); c.fillStyle = '#bbb'; c.fillRect(27, -4, 8, 4); }
  else if (herramienta === 'pinzas') { linea(c, 16, -30, 28, -6, '#999', 2); linea(c, 28, -6, 32, -2, '#999', 2); }
  else if (herramienta === 'camara') { c.fillStyle = '#222'; c.fillRect(8, -40, 10, 8); }
  else { c.fillStyle = '#eee'; c.fillRect(16, -32, 8, 10); linea(c, 16, -30, 22, -46, '#bbb', 2); }
  c.restore();
}

// ---------------------------------------------------------------
// ESCENA: REINGRESO, PARACAÍDAS Y AMERIZAJE
// ---------------------------------------------------------------
class EscenaReingreso {
  constructor() {
    this.fase = 'espacio';
    this.cap = { x: 230, y: 120 };
    this.beta = 0.42;           // dirección de vuelo (radianes, hacia abajo-derecha)
    this.ang = 6.5;
    this.plasma = 0;
    this.sm = { x: 0, y: 0, alfa: 0 };
    this.paracaidas = 0;        // 0..1 apertura de los principales
    this.drogas = 0;
    this.particulas = new Particulas();
    this.agua = new Particulas();
    this.t = 0;
  }
  actualizar(dt) {
    this.t += dt;
    if (this.plasma > 0) {
      const dx = Math.cos(this.beta), dy = Math.sin(this.beta);
      for (let i = 0; i < 4; i++) this.particulas.emitir(this.cap.x + dx * 25, this.cap.y + dy * 25, -dx * azar(120, 220), -dy * azar(120, 220), 0.6, 7 * this.plasma, i % 2 ? '#ffb050' : '#ff5a20', 30);
    }
    this.particulas.actualizar(dt);
    this.agua.actualizar(dt, 300);
  }
  dibujar(c) {
    if (this.fase === 'espacio') {
      const g = c.createLinearGradient(0, 0, 0, ALTO);
      g.addColorStop(0, '#000004'); g.addColorStop(1, '#0a1a40');
      c.fillStyle = g; c.fillRect(0, 0, ANCHO, ALTO);
      dibujarEstrellas(c, 0.8);
      c.fillStyle = '#1d4fa0';
      c.beginPath(); c.arc(ANCHO / 2, ALTO + 1650, 1800, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(120,180,255,0.7)'; c.lineWidth = 14;
      c.beginPath(); c.arc(ANCHO / 2, ALTO + 1650, 1808, 0, Math.PI * 2); c.stroke();
      this.particulas.dibujar(c);
      const dx = Math.cos(this.beta), dy = Math.sin(this.beta);
      const narizAng = Math.atan2(-dx, dy) + (this.ang - 6.5) * 0.06;
      if (this.sm.alfa > 0) dibujarPieza(c, 'sm', this.sm.x, this.sm.y, narizAng, 14, undefined, this.sm.alfa);
      if (this.plasma > 0) {
        const gx = this.cap.x + dx * 20, gy = this.cap.y + dy * 20;
        const rg = c.createRadialGradient(gx, gy, 5, gx, gy, 70 * this.plasma + 10);
        rg.addColorStop(0, 'rgba(255,240,180,0.95)'); rg.addColorStop(0.4, 'rgba(255,130,40,0.7)'); rg.addColorStop(1, 'rgba(255,60,20,0)');
        c.fillStyle = rg; c.beginPath(); c.arc(gx, gy, 80 * this.plasma + 10, 0, Math.PI * 2); c.fill();
      }
      dibujarPieza(c, 'cm', this.cap.x, this.cap.y, narizAng, 14);
    } else {
      const g = c.createLinearGradient(0, 0, 0, ALTO);
      g.addColorStop(0, '#4a8fe0'); g.addColorStop(1, '#cfe6ff');
      c.fillStyle = g; c.fillRect(0, 0, ANCHO, ALTO);
      const mar = ALTO - 80;
      c.fillStyle = '#1d5a9a'; c.fillRect(0, mar, ANCHO, 80);
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const x = (i * 90 + this.t * 20) % (ANCHO + 90) - 45;
        c.beginPath(); c.arc(x, mar + 20 + (i % 3) * 18, 18, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      }
      // USS Hornet
      c.fillStyle = '#6d737b';
      poli(c, [700, mar + 8, 940, mar + 8, 960, mar - 14, 690, mar - 14], '#6d737b');
      c.fillRect(860, mar - 44, 22, 30); c.fillRect(870, mar - 64, 3, 20);
      c.fillStyle = '#fff'; c.font = 'bold 14px system-ui'; c.fillText('12', 866, mar - 24);
      // paracaídas
      const cx = this.cap.x, cy = this.cap.y;
      const punta = cy - 3.2 * 14;
      if (this.drogas > 0 && this.paracaidas < 1) {
        for (const s of [-1, 1]) cupula(c, cx + s * 18, punta - 60 * this.drogas, 14 * this.drogas, punta, cx);
      }
      if (this.paracaidas > 0) {
        for (const s of [-1, 0, 1]) cupula(c, cx + s * 70 * this.paracaidas, punta - 150 * this.paracaidas + Math.abs(s) * 18, 55 * this.paracaidas, punta, cx);
      }
      dibujarPieza(c, 'cm', cx, cy, 0, 14);
      this.agua.dibujar(c);
    }
  }
}
function cupula(c, x, y, r, puntaY, puntaX) {
  c.strokeStyle = 'rgba(80,80,80,0.6)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(x - r, y); c.lineTo(puntaX, puntaY); c.moveTo(x + r, y); c.lineTo(puntaX, puntaY); c.stroke();
  for (let i = 0; i < 6; i++) {
    c.fillStyle = i % 2 ? '#f5f5f0' : '#f07a1e';
    c.beginPath(); c.moveTo(x, y);
    c.arc(x, y, r, Math.PI + (i * Math.PI) / 6, Math.PI + ((i + 1) * Math.PI) / 6);
    c.closePath(); c.fill();
  }
}

// =================================================================
// ETAPAS DE LA MISIÓN
// =================================================================

// ---------- ETAPA 1: PREPARACIÓN ----------
async function pasoPreparacion() {
  mostrarEtapa('ETAPA 1 · PREPARACIÓN', 'Centro Espacial Kennedy · 16 de julio de 1969');
  ponerEscena(new EscenaLanzamiento());
  await fundido(false, 1.2);
  radio('HOUSTON', 'Director, la misión Apolo 11 queda en tus manos: llevar a Armstrong, Aldrin y Collins a la Luna y traerlos de vuelta a salvo.');
  await esperar(3);
  const carga = await decidir(DEC.CARGA);
  st.carga = carga.carga;
  radio('INGENIERÍA DE CARGA', 'Carga confirmada. Siguiente: encuesta GO/NO-GO en el Control de Lanzamiento.');
  await esperar(2);
  const g = await decidir(elegirAzar(DEC.GONOGO));
  if (g.bandera) st.banderas[g.bandera] = true;
  radio('DIRECTOR DE LANZAMIENTO', 'Encuesta completa: todos los puestos dicen GO. La tripulación aborda el Columbia.');
  await esperar(2.5);
}

// ---------- ETAPA 2: LANZAMIENTO Y SEPARACIÓN DE ETAPAS ----------
async function pasoLanzamiento() {
  mostrarEtapa('ETAPA 2 · DESPEGUE', 'Separá las etapas en el momento justo');
  const dif = dificultad();
  const e = new EscenaLanzamiento();
  ponerEscena(e);
  await fundido(false);
  radio('CONTROL DE LANZAMIENTO', 'Cuenta regresiva final. Todos los sistemas GO.');
  for (let n = 10; n >= 1; n--) {
    titulo('T – ' + n, 0.8);
    sonido(n <= 3 ? 880 : 520, 0.08);
    if (n === 7) { e.motor = 'sic'; titulo('Secuencia de ignición', 1); }
    if (n === 5) animar(2, (a) => { e.brazos = suave(a); });
    await esperar(0.6);
  }
  e.despego = true;
  sonido(120, 1.2, 'sawtooth', 0.05);
  titulo('¡DESPEGUE! 16 de julio de 1969', 3);
  radio('CAPCOM', '¡Despegue! El Apolo 11 despegó y dejó la torre.');
  await esperar(14);

  radio('BOOSTER', 'Los cinco motores F-1 se apagan. ¡Separá el S-IC en el momento justo!');
  const q1 = await medidor('¡SEPARAR EL S-IC!', 'ESPACIO, clic o toque cuando la aguja esté en la zona verde', 2.6 / dif);
  e.motor = null;
  e.separar('sic', [0, -5], 0.15);
  e.acelerando = false;
  await esperar(1);
  e.acelerando = true;
  e.motor = 'sii';
  await esperar(3);
  e.separar('les', [25, 40], 1.2);
  e.fuegoLES = 1.5;
  radio('BOOSTER', 'Torre de escape eyectada. El S-II funciona bien.');
  await esperar(8);

  radio('BOOSTER', 'Los cinco J-2 del S-II se apagan. ¡Separá el S-II!');
  const q2 = await medidor('¡SEPARAR EL S-II!', 'ESPACIO, clic o toque cuando la aguja esté en la zona verde', 2.4 / dif);
  e.motor = null;
  e.separar('sii', [0, -5], 0.2);
  e.acelerando = false;
  await esperar(1);
  e.acelerando = true;
  e.motor = 'sivb';
  await esperar(5);
  titulo('Órbita terrestre alcanzada (≈190 km de altura)', 3);
  await esperar(3);
  await fundido(true);
  e.motor = null;
  await mostrarDecision({
    titulo: 'Inyección translunar (TLI)', quien: 'CAPCOM',
    texto: 'Apolo 11, están GO para la TLI. El S-IVB va a encender unos 6 minutos para mandarlos hacia la Luna.',
    opciones: [{ texto: 'Confirmar la TLI', detalle: 'Rumbo a la Luna a ≈39.000 km/h' }],
  });
  titulo('El S-IVB enciende: rumbo a la Luna', 3);
  await esperar(2.5);

  st.calidades.nav.push(q1, q2);
  aplicar({ combustible: -Math.floor((1 - q1) * 8 + (1 - q2) * 8) });
  st.registro.push(`Separación S-IC: ${pct(q1)} · S-II: ${pct(q2)}`);
  if (st.banderas.riesgoSII) {
    aplicar({ casco: -20, estres: 10 });
    radio('S-II', 'El sensor que ignoramos tenía razón: hubo vibraciones fuertes en la separación. El casco tiene daños.');
  }
  radio('CAPCOM', 'Apolo 11, la inyección translunar fue buena. Están en camino a la Luna.');
  verificar();
}

// ---------- ETAPA 2: TRANSPOSICIÓN Y ACOPLE ----------
async function pasoAcopleTD() {
  mostrarEtapa('ETAPA 2 · TRANSPOSICIÓN Y ACOPLE', 'Sacá al Eagle del S-IVB');
  const e = new EscenaEspacio('tierra');
  ponerEscena(e);
  const S = 6, y = 260, x0 = 220;
  const sivb = e.agregar({ tipo: 'sivb', x: x0, y, ang: Math.PI / 2, op: false });
  const lm = e.agregar({ tipo: 'lm', x: x0 + 18.7 * S + 1, y, ang: Math.PI / 2, op: { plegado: true } });
  const sla = e.agregar({ x: x0 + 18.7 * S, y, giro: 0, desp: 0, dibujar: dibujarPetalos });
  const csm = e.agregar({ tipo: 'csm', x: x0 + 18.7 * S + 8.5 * S, y, ang: Math.PI / 2 });
  await fundido(false);
  titulo('Transposición: el Columbia se separa del S-IVB', 4);
  const cx0 = csm.x;
  await animar(2.5, (a) => { csm.x = cx0 + 70 * suave(a); });
  titulo('Los paneles del SLA se abren y liberan al Eagle', 4);
  await animar(3.5, (a) => { sla.giro = a * 1.3; sla.desp = a * 6; sla.alfa = 1 - Math.max(0, a - 0.6) / 0.4; });
  titulo('El Columbia gira 180° para enfrentar al Eagle', 4);
  const puertoX = lm.x + 6.45 * S;
  const xFinal = puertoX + 8.1 * S + 20 * S;
  const cx1 = csm.x;
  await animar(4, (a) => {
    const s = suave(a);
    csm.x = lerp(cx1, xFinal, s);
    csm.ang = lerp(Math.PI / 2, -Math.PI / 2, s);
  });
  const r = await minijuegoAcople(e, dificultad(), 'el Eagle');
  csm.x = puertoX + 8.1 * S;
  titulo('Extrayendo al Eagle del S-IVB…', 4);
  const c0 = csm.x, l0 = lm.x, s0 = sivb.x;
  await animar(4, (a) => {
    const s = suave(a);
    csm.x = c0 + 150 * s;
    lm.x = l0 + 150 * s;
    sivb.x = s0 - 30 * s;
  });
  titulo('El S-IVB se aleja. Columbia y Eagle viajan juntos hacia la Luna.', 4);
  await animar(3, (a) => { sivb.x = s0 - 30 - 80 * a; sivb.ang = Math.PI / 2 + a * 0.8; sivb.alfa = 1 - a; });
  await esperar(1);
  await fundido(true);
  registrarAcople(r, 'transposición');
  verificar();
}

// Columbia + Eagle acoplados (para el viaje y la órbita)
function agregarNaveAcoplada(e, x, y, S) {
  e.agregar({ tipo: 'lm', x: x - 8.1 * S - 6.3 * S, y, ang: Math.PI / 2, op: { plegado: true }, S });
  return e.agregar({ tipo: 'csm', x, y, ang: -Math.PI / 2, S });
}

// ---------- ETAPA 2: VIAJE TRANSLUNAR ----------
async function pasoViaje() {
  mostrarEtapa('ETAPA 2 · VIAJE TRANSLUNAR', '≈3 días hacia la Luna');
  const e = new EscenaEspacio('viaje');
  ponerEscena(e);
  agregarNaveAcoplada(e, 560, 280, 4);
  await fundido(false);
  titulo('Tres días de viaje hacia la Luna', 3);
  await esperar(2.5);
  await decidir(elegirAzar(DEC.VIAJE));
  await esperar(1.5);
  const op = await decidir(DEC.CORRECCION);
  if (op.azar) {
    if (Math.random() < 0.5) {
      aplicar({ combustible: -8 });
      radio('FIDO', 'La trayectoria se desvió más de lo esperado: hubo que corregir más tarde y gastamos más combustible.');
    } else {
      radio('FIDO', 'Buena decisión: la trayectoria era tan precisa que no hizo falta corregir. (Así pasó en el Apolo 11.)');
    }
  }
  verificar();
  await esperar(2);
  await fundido(true);
}

// ---------- ETAPAS 3 y 6: ENCENDIDO A CIEGAS (LOI y TEI) ----------
async function pasoEncendido(tipo) {
  const loi = tipo === 'LOI';
  const objetivo = loi ? 357 : 151;
  mostrarEtapa(loi ? 'ETAPA 3 · ÓRBITA LUNAR' : 'ETAPA 6 · REGRESO', loi ? 'Inserción en órbita lunar (LOI)' : 'Encendido de regreso a la Tierra (TEI)');
  const e = new EscenaEspacio(loi ? 'luna' : 'regreso');
  ponerEscena(e);
  let nave;
  if (loi) nave = agregarNaveAcoplada(e, 600, 200, 5);
  else nave = e.agregar({ tipo: 'csm', x: 420, y: 240, ang: -Math.PI / 2, S: 5 });
  await fundido(false);
  radio('CAPCOM', loi
    ? `Apolo 11, perderán la señal detrás de la Luna. Encendido de inserción: ${objetivo} segundos. Todo depende de ustedes.`
    : `Encendido de regreso detrás de la Luna: ${objetivo} segundos. Los esperamos del otro lado.`);
  const escala = 20 * dificultad();
  const m = $('minijuego');
  m.innerHTML = `<div class="panelMini"><h2>${loi ? 'INSERCIÓN EN ÓRBITA LUNAR (LOI)' : 'ENCENDIDO DE REGRESO (TEI)'}</h2>
    <p>Están detrás de la Luna: SIN CONTACTO con Houston. FIDO calculó <b>${objetivo} segundos</b> de encendido del motor. El reloj corre ${Math.round(escala)} veces más rápido.</p>
    <div class="reloj" id="reloj">000 s</div><p id="estadoMotor">Motor apagado. ESPACIO, clic o toque para ENCENDER.</p></div>`;
  m.classList.remove('oculto');
  limpiarEntrada();
  await cadaCuadro(() => PRUEBA || consumirAccion());
  nave.motor = true;
  sonido(90, 0.6, 'sawtooth', 0.04);
  $('estadoMotor').textContent = '¡Motor encendido! ESPACIO, clic o toque para APAGAR en el segundo justo.';
  let seg = 0;
  await cadaCuadro((dt) => {
    seg += dt * escala;
    $('reloj').textContent = String(Math.floor(seg)).padStart(3, '0') + ' s';
    if (PRUEBA && seg >= objetivo) return true;
    return consumirAccion() || seg > objetivo * 2;
  });
  nave.motor = false;
  $('estadoMotor').textContent = `Motor apagado a los ${Math.floor(seg)} s (plan: ${objetivo} s). Esperando señal de Houston…`;
  await esperar(3);
  m.classList.add('oculto');

  const desvio = Math.abs(seg - objetivo);
  st.calidades.nav.push(limitar(1 - desvio / 40, 0, 1));
  st.registro.push(`${loi ? 'Inserción en órbita lunar' : 'Encendido de regreso (TEI)'}: ${Math.floor(seg)} s (plan: ${objetivo} s)`);
  if (desvio <= 8) { radio('FIDO', `Encendido de ${Math.round(seg)} segundos: ¡perfecto!`); exito(); }
  else if (seg < objetivo) {
    aplicar({ combustible: -Math.min(25, Math.floor(desvio / 3)), estres: 5 });
    radio('FIDO', 'Encendido corto: hizo falta un encendido extra de corrección. Gastamos combustible.');
  } else {
    aplicar({ combustible: -Math.min(20, Math.floor(desvio / 4)), casco: -Math.min(25, Math.floor(desvio / 4)), estres: 8 });
    radio('FIDO', 'Encendido largo: la trayectoria quedó desviada. Corregimos, pero la nave sufrió esfuerzo extra.');
  }
  await esperar(1.5);
  await fundido(true);
  verificar();
}

// ---------- ETAPA 3: ZONA DE ALUNIZAJE ----------
async function pasoZona() {
  mostrarEtapa('ETAPA 3 · ÓRBITA LUNAR', 'Elegí la zona de alunizaje');
  ponerEscena(new EscenaMapa());
  await fundido(false);
  const op = await decidir(DEC.ZONA);
  st.zona = op.zona;
  await fundido(true);
}

// ---------- ETAPA 4: ALUNIZAJE PILOTADO ----------
async function pasoAlunizaje() {
  const zona = st.zona || 'B';
  mostrarEtapa('ETAPA 4 · ALUNIZAJE', `Pilotá el Eagle hasta la zona ${zona}`);
  const T = TERRENO.zonas[zona];
  const H = TERRENO.peligro[zona];
  const e = new EscenaAlunizaje(zona);
  ponerEscena(e);
  const x0 = T - 380;
  const L = { x: x0, y: TERRENO.suelo(x0) + 220, vx: (H - x0) / 55, vy: -5, comb: limitar(60 + 0.4 * st.recursos.combustible, 40, 100), motor: false, rcs: 0 };
  e.L = L;
  e.camX = L.x;
  e.camY = L.y;
  const m = $('minijuego');
  m.innerHTML = `<div class="panelMini"><h2>DESCENSO DEL EAGLE → ZONA ${zona}</h2>
    <p>Mantené ↑ (W o ESPACIO) para encender el motor · ← → para moverte · Tocá el suelo a menos de 2 m/s, lejos de las rocas.</p></div>
    <div class="instrumentos" id="instrumentos"></div>`;
  m.classList.remove('oculto');
  await fundido(false);
  radio('CAPCOM', 'Eagle, Houston: GO para el descenso motorizado. Collins los espera en órbita.');
  titulo('El Eagle se separa del Columbia y comienza el descenso', 4);
  const g = 1.62, empuje = 3.75;
  let alarmaElegida = null, a1202 = false, a1201 = false, av60 = false, av30 = false, avBajo = false;
  let res = null;
  limpiarEntrada();
  while (!res) {
    const dt = await siguienteCuadro();
    const alt0 = L.y - TERRENO.suelo(L.x);
    let motor = abajoTecla('arriba') || !!teclas.Space;
    let rcs = (abajoTecla('der') ? 1 : 0) - (abajoTecla('izq') ? 1 : 0);
    if (PRUEBA) {
      // Piloto automático de prueba: busca un lugar sin rocas cerca de la zona
      if (L.destino === undefined) {
        L.destino = T;
        for (let d = 0; d < 150; d += 2) {
          const ok = [T + d, T - d].find((x) => !TERRENO.rocas.some((r) => r.r >= 1 && Math.abs(r.x - x) < 9 + r.r)
            && Math.abs(TERRENO.suelo(x + 4.7) - TERRENO.suelo(x - 4.7)) / 9.4 < 0.08);
          if (ok !== undefined) { L.destino = ok; break; }
        }
      }
      const dx = L.destino - L.x;
      const deseadoVx = limitar(dx * 0.08, -9, 9);
      rcs = Math.abs(deseadoVx - L.vx) > 0.2 ? Math.sign(deseadoVx - L.vx) : 0;
      let deseadoVy = -Math.max(0.6, alt0 * 0.08);
      if ((Math.abs(dx) > 4 || Math.abs(L.vx) > 0.6) && alt0 < 30) deseadoVy = 0;
      motor = L.vy < deseadoVy;
    }
    if (L.comb <= 0) { motor = false; rcs = 0; }
    L.motor = motor;
    L.rcs = rcs;
    L.vy += (-g + (motor ? empuje : 0)) * dt;
    L.vx += rcs * 1.2 * dt;
    L.x += L.vx * dt;
    L.y += L.vy * dt;
    L.comb = Math.max(0, L.comb - ((motor ? 1.6 : 0) + (rcs ? 0.3 : 0)) * dt);
    const sueloY = TERRENO.suelo(L.x);
    const alt = L.y - sueloY;
    const seg = L.comb / 0.75;
    const dist = T - L.x;
    $('instrumentos').innerHTML =
      `ALTITUD    ${alt.toFixed(1).padStart(6)} m\n` +
      `V. VERT    ${L.vy.toFixed(1).padStart(6)} m/s\n` +
      `V. HORIZ   ${L.vx.toFixed(1).padStart(6)} m/s\n` +
      `COMBUST.   ${L.comb.toFixed(1).padStart(6)} %  ${motor ? '🔥' : ''}\n` +
      `ZONA ${zona}: ${Math.abs(dist).toFixed(0)} m ${dist > 0 ? '→' : '←'}` +
      (L.comb <= 0 ? '\n<span class="alerta">¡SIN COMBUSTIBLE!</span>' : L.comb < 10 ? '\n<span class="alerta">COMBUSTIBLE BAJO</span>' : '');
    if (L.comb < 10 && !avBajo) { avBajo = true; radio('CAPCOM', '¡Luz de combustible bajo!'); alarma(); }
    if (seg < 60 && !av60) { av60 = true; radio('CAPCOM', '60 segundos.'); }
    if (seg < 30 && !av30) { av30 = true; radio('CAPCOM', '30 segundos.'); }

    // Alarmas reales de la computadora de guiado
    if (!a1202 && alt < 150) {
      a1202 = true;
      alarma();
      const i = await mostrarDecision({
        titulo: '¡ALARMA 1202!', quien: 'COMPUTADORA DE GUIADO (AGC)',
        texto: 'La computadora está sobrecargada de datos. Sigue guiando, pero no sabemos si es grave. ¿Qué hacés?',
        opciones: [
          { texto: 'Consultar a Houston (GUIDO)', detalle: 'Los especialistas revisan la alarma.' },
          { texto: 'Continuar sin consultar', detalle: 'Confiar en la computadora.' },
          { texto: 'Abortar el descenso', detalle: 'Volver a la órbita con la etapa de ascenso.' },
        ],
      });
      alarmaElegida = ['consultar', 'continuar', 'abortar'][i];
      if (i === 0) {
        radio('GUIDO', '¡Seguimos con esa alarma! GO. La computadora prioriza las tareas importantes.');
        titulo('Houston: «¡GO con esa alarma!»', 3);
      } else if (i === 2) {
        res = { resultado: 'abortado' };
      }
    }
    if (!a1201 && alt < 80 && !res) {
      a1201 = true;
      radio('CAPCOM', 'Alarma 1201: mismo tipo. GO, seguimos.');
    }

    // Contacto con la superficie
    if (!res && alt <= 0) {
      L.y = sueloY;
      const pendiente = Math.abs(TERRENO.suelo(L.x + 4.7) - TERRENO.suelo(L.x - 4.7)) / 9.4;
      const roca = TERRENO.rocas.find((r) => r.r >= 1 && Math.abs(r.x - L.x) < 4.7 + r.r * 0.6);
      let motivo = null;
      if (-L.vy > 2.2) motivo = 'Descenso demasiado rápido: el tren de aterrizaje se rompió.';
      else if (Math.abs(L.vx) > 1.3) motivo = 'Demasiada velocidad horizontal: el Eagle volcó.';
      else if (roca) motivo = 'El Eagle se posó sobre rocas grandes y quedó peligrosamente inclinado.';
      else if (pendiente > 0.14) motivo = 'La pendiente era demasiado empinada: el Eagle volcó.';
      if (motivo) {
        e.estado = 'choque';
        sonido(70, 0.8, 'sawtooth', 0.08);
        titulo('¡IMPACTO! ' + motivo, 4);
        res = { resultado: 'choque', motivo };
      } else {
        e.estado = 'posado';
        let zonaFinal = 'fuera de las zonas';
        let mejor = Infinity;
        for (const [z, zx] of Object.entries(TERRENO.zonas)) {
          const d = Math.abs(zx - L.x);
          if (d < 40 && d < mejor) { zonaFinal = z; mejor = d; }
        }
        exito();
        titulo('«Houston, aquí Base Tranquilidad. El Águila ha alunizado.»', 5);
        radio('ARMSTRONG', 'Houston, aquí Base Tranquilidad. El Águila ha alunizado.');
        res = { resultado: 'exito', zona: zonaFinal, calidad: limitar(1 + L.vy / 4 - Math.abs(L.vx) / 3 + L.comb / 200, 0.1, 1) };
      }
      L.motor = false;
      L.vx = 0;
      L.vy = 0;
    }
  }
  await esperar(3.5);
  m.classList.add('oculto');
  await fundido(true);

  if (alarmaElegida === 'consultar') { st.calidades.problemas.push(1); st.registro.push('Alarma 1202: se consultó a Houston (como en la misión real)'); }
  else if (alarmaElegida === 'continuar') { st.calidades.problemas.push(0.7); st.registro.push('Alarma 1202: se continuó sin consultar'); }
  else if (alarmaElegida === 'abortar') { st.calidades.problemas.push(0.3); st.registro.push('Alarma 1202: se abortó el descenso'); }

  if (res.resultado === 'exito') {
    st.aterrizo = true;
    st.calidades.nav.push(res.calidad);
    st.registro.push(`Alunizaje ${res.zona.length === 1 ? "en la zona " + res.zona : "fuera de las zonas marcadas"} con ${Math.round(L.comb)}% de combustible de descenso`);
    aplicar({ estres: -8 });
    radio('CAPCOM', 'Te copiamos, Tranquilidad. Acá había un montón de gente poniéndose azul. ¡Volvemos a respirar!');
    return 'ok';
  }
  if (res.resultado === 'abortado') {
    st.aterrizo = false;
    aplicar({ combustible: -10, estres: 10 });
    radio('CAPCOM', 'Recibido el aborto. La etapa de ascenso los lleva de vuelta con Collins.');
    verificar();
    return 'ABORTO';
  }
  aplicar({ casco: -60, estres: 20 });
  throw new Falla(res.motivo);
}

// ---------- ETAPA 5: CAMINATA LUNAR ----------
function prepararObjetivos() {
  if (st.objetivosIniciados) return;
  const excluidos = CARGAS[st.carga] || [];
  st.objetivos = {};
  st.cienciaMax = 0;
  st.ciencia = 0;
  for (const id of ORDEN_OBJ) {
    if (excluidos.includes(id)) continue;
    st.objetivos[id] = 'pendiente';
    st.cienciaMax += OBJ[id].puntos;
  }
  st.objetivosIniciados = true;
}

function dibujarListaEVA(e) {
  const ul = $('listaEVA');
  ul.innerHTML = '';
  for (const id of ORDEN_OBJ) {
    const est = st.objetivos[id];
    if (!est) continue;
    const li = document.createElement('li');
    li.className = est === 'hecho' ? 'hecho' : est === 'fotografiada' ? 'foto' : '';
    li.textContent = `${est === 'hecho' ? '✔' : est === 'fotografiada' ? '📷' : '☐'} ${OBJ[id].nombre}${OBJ[id].obligatorio ? ' *' : ''}`;
    ul.appendChild(li);
  }
  const li = document.createElement('li');
  li.style.color = 'var(--amarillo)';
  li.textContent = `Ciencia: ${st.ciencia} / ${st.cienciaMax} puntos (* obligatorio)`;
  ul.appendChild(li);
  document.querySelectorAll('#herramientas button').forEach((b) => b.classList.toggle('activa', b.dataset.herr === e.herramienta));
}

function completar(id, e) {
  st.objetivos[id] = 'hecho';
  st.ciencia += OBJ[id].puntos;
  exito();
  dibujarListaEVA(e);
  if (Object.values(st.objetivos).every((v) => v === 'hecho')) {
    radio('CAPCOM', '¡Excelente trabajo! Todos los objetivos completos. Vuelvan a la escalera del Eagle (E).');
  }
}

// Usar la herramienta / instalar el objeto más cercano
function interactuar(e) {
  const A = e.A;
  if (!A.enSuelo) return null;
  let cerca = null;
  let mejor = 45;
  for (const id of ORDEN_OBJ) {
    const o = OBJ[id];
    if (!o.x || !st.objetivos[id] || st.objetivos[id] === 'hecho') continue;
    const d = Math.abs(o.x - A.x);
    if (d < mejor) { mejor = d; cerca = id; }
  }
  if (!cerca) {
    if (Math.abs(A.x - EVA.escaleraX) < 40 && A.y < EVA.porche.y - 20) return 'terminar';
    return null;
  }
  const o = OBJ[cerca];
  const est = st.objetivos[cerca];
  if (o.foto && est === 'pendiente') {
    if (e.herramienta !== 'camara') { radio('ALDRIN', 'Primero hay que fotografiarla junto al gnomon: elegí la Cámara (tecla 4).'); return null; }
    st.objetivos[cerca] = 'fotografiada';
    e.flash = 1;
    sonido(1800, 0.05, 'square', 0.03);
    radio('ALDRIN', 'Foto tomada, con el gnomon para la escala y el color. Ahora levantala con las pinzas (tecla 3).');
    dibujarListaEVA(e);
    return null;
  }
  if (o.herramienta && e.herramienta !== o.herramienta) {
    radio('ALDRIN', `Para esto necesitás: ${HERRAMIENTAS[o.herramienta]}.`);
    return null;
  }
  completar(cerca, e);
  return null;
}

function pistaEVA(e) {
  const A = e.A;
  let txt = '';
  for (const id of ORDEN_OBJ) {
    const o = OBJ[id];
    if (!o.x || !st.objetivos[id] || st.objetivos[id] === 'hecho') continue;
    if (Math.abs(o.x - A.x) < 45) {
      const est = st.objetivos[id];
      txt = 'E: ' + (o.foto ? (est === 'fotografiada' ? 'Recolectar con las pinzas' : 'Fotografiar con la cámara') : o.accion);
      break;
    }
  }
  if (!txt && Math.abs(A.x - EVA.escaleraX) < 40 && A.y < EVA.porche.y - 20) txt = 'E: Volver a la cabina (terminar la caminata)';
  const p = $('pista');
  if (txt) { p.textContent = txt; p.classList.remove('oculto'); } else p.classList.add('oculto');
}

function fisicaAstronauta(e, dt) {
  const A = e.A;
  const mov = (abajoTecla('der') ? 1 : 0) - (abajoTecla('izq') ? 1 : 0);
  if (mov) A.dir = mov;
  A.vx = lerp(A.vx, mov * 75, Math.min(1, dt * (A.enSuelo ? 6 : 1.5)));
  if ((pulso('arriba') || consumirAccion()) && A.enSuelo) { A.vy = 78; A.enSuelo = false; }
  A.vy -= EVA.g * dt;
  A.x = limitar(A.x + A.vx * dt, 20, EVA.ancho - 20);
  A.y += A.vy * dt;
  const p = EVA.porche;
  const suelo = sueloEVA(A.x);
  A.enSuelo = false;
  let tocoSuelo = false;
  if (A.x >= p.x0 && A.x <= p.x1 && A.vy <= 0 && A.y <= p.y && A.y >= p.y - 10) {
    A.y = p.y; A.vy = 0; A.enSuelo = true;
  } else if (A.y <= suelo) {
    A.y = suelo; A.vy = 0; A.enSuelo = true; tocoSuelo = true;
  }
  if (A.enSuelo && Math.abs(A.vx) > 5) A.fase += dt * 9;
  return tocoSuelo;
}

async function pasoEVA() {
  mostrarEtapa('ETAPA 5 · CAMINATA LUNAR', 'Mar de la Tranquilidad · 20 de julio de 1969');
  prepararObjetivos();
  const e = new EscenaEVA();
  ponerEscena(e);
  const duracion = 150 + (150 * st.recursos.soporteVital) / 100; // segundos de oxígeno
  let o2 = duracion;
  $('panelEVA').classList.remove('oculto');
  document.querySelectorAll('#herramientas button').forEach((b) => {
    b.onclick = () => { e.herramienta = b.dataset.herr; b.blur(); dibujarListaEVA(e); };
  });
  dibujarListaEVA(e);
  await fundido(false);
  radio('CAPCOM', 'Neil, te vemos en el porche. Caminá con ← → y bajá con cuidado. Primero: la muestra de contingencia, con la bolsa (tecla 1).');
  let fin = null, aviso25 = false, aviso10 = false;
  limpiarEntrada();
  const pendientesDePrueba = PRUEBA ? ORDEN_OBJ.filter((id) => OBJ[id].x && st.objetivos[id]) : [];
  while (!fin) {
    const dt = await siguienteCuadro();
    o2 -= dt;
    const frac = Math.max(0, o2 / duracion);
    $('barraO2').style.width = frac * 100 + '%';
    $('barraO2').style.background = frac > 0.3 ? 'var(--verde)' : frac > 0.1 ? 'var(--naranja)' : 'var(--rojo)';
    $('textoO2').textContent = `O₂ del traje (PLSS): ${Math.floor(Math.max(0, o2) / 60)}:${String(Math.floor(Math.max(0, o2) % 60)).padStart(2, '0')}`;
    if (frac < 0.25 && !aviso25) { aviso25 = true; radio('CAPCOM', 'Queda un cuarto del oxígeno del traje. Vayan cerrando y acérquense al Eagle.'); }
    if (frac < 0.1 && !aviso10) { aviso10 = true; alarma(); radio('CAPCOM', '¡Oxígeno crítico! Vuelvan a la escalera del Eagle YA.'); }
    if (o2 <= 0) { fin = 'emergencia'; break; }

    for (const [k, h] of [['Digit1', 'bolsa'], ['Digit2', 'pala'], ['Digit3', 'pinzas'], ['Digit4', 'camara']]) {
      if (pulsos.has(k)) { pulsos.delete(k); e.herramienta = h; dibujarListaEVA(e); }
    }
    let pedido = null;
    if (PRUEBA) {
      // Juega solo: baja, recorre los objetivos con la herramienta correcta y vuelve
      if (st.objetivos.primerpaso !== 'hecho') { e.A.x = EVA.escaleraX + 20; e.A.y = 0; }
      else if (pendientesDePrueba.length) {
        const id = pendientesDePrueba[0];
        e.A.x = OBJ[id].x; e.A.y = sueloEVA(e.A.x); e.A.enSuelo = true;
        e.herramienta = OBJ[id].foto && st.objetivos[id] === 'pendiente' ? 'camara' : OBJ[id].herramienta || 'bolsa';
        interactuar(e);
        if (st.objetivos[id] === 'hecho') pendientesDePrueba.shift();
      } else { e.A.x = EVA.escaleraX; e.A.y = sueloEVA(e.A.x); e.A.enSuelo = true; pedido = 'terminar'; }
    }
    const tocoSuelo = fisicaAstronauta(e, dt);
    if (tocoSuelo && st.objetivos.primerpaso === 'pendiente') {
      completar('primerpaso', e);
      titulo('«Es un pequeño paso para el hombre, pero un gran salto para la humanidad.»', 6);
      radio('ARMSTRONG', '«Es un pequeño paso para el hombre, pero un gran salto para la humanidad.» (20 de julio de 1969)');
    }
    if (pulso('usar')) pedido = interactuar(e) || pedido;
    pistaEVA(e);
    if (pedido === 'terminar') {
      if (st.objetivos.primerpaso !== 'hecho') { radio('CAPCOM', '¡Primero tenés que pisar la Luna!'); continue; }
      const faltan = Object.values(st.objetivos).filter((v) => v !== 'hecho').length;
      if (faltan === 0) fin = 'normal';
      else {
        const i = await mostrarDecision(DEC.FIN_EVA);
        if (i === 0) fin = 'normal';
      }
    }
  }
  $('panelEVA').classList.add('oculto');
  $('pista').classList.add('oculto');
  if (fin === 'emergencia') {
    st.emergenciaO2 = true;
    aplicar({ soporteVital: -15, estres: 20 });
    st.registro.push('EMERGENCIA: oxígeno del traje agotado durante la caminata');
    radio('CAPCOM', '¡Oxígeno agotado! Activen el oxígeno de emergencia (OPS) y vuelvan a la cabina YA.');
  }
  const faltan = Object.values(st.objetivos).filter((v) => v !== 'hecho').length;
  st.calidades.problemas.push(faltan === 0 ? 1 : Math.max(0.3, 1 - faltan * 0.1));
  st.registro.push(`Caminata lunar: ${st.ciencia} de ${st.cienciaMax} puntos de ciencia`);
  await esperar(1);
  await fundido(true);
  verificar();
}

// ---------- ETAPA 6: DESPEGUE LUNAR ----------
async function pasoDespegue() {
  mostrarEtapa('ETAPA 6 · REGRESO', 'Despegue de la etapa de ascenso');
  const e = new EscenaEVA();
  e.modo = 'despegue';
  e.camX = EVA.eagleX + 120;
  ponerEscena(e);
  await fundido(false);
  titulo('Vista desde la cámara de TV: despegue de la etapa de ascenso', 4);
  await esperar(2);
  for (let n = 3; n >= 1; n--) { titulo(String(n), 0.9); sonido(700, 0.08); await esperar(1); }
  e.motorAsc = true;
  sonido(110, 1, 'sawtooth', 0.05);
  radio('ALDRIN', '9, 8, 7, 6, 5… ¡Despegue! Qué buena vista.');
  const plantada = st.objetivos.bandera === 'hecho';
  await animar(7, (a) => {
    const t = a * 7;
    e.ascY = 0.5 * 22 * t * t;
    e.ascX = t * t * 3;
    if (plantada && t > 1) e.banderaAng = Math.min(1.35, (t - 1) * 1.6);
  });
  e.motorAsc = false;
  if (plantada) radio('ALDRIN', 'El chorro del motor volteó la bandera. (¡Le pasó de verdad al Apolo 11!)');
  await esperar(1.5);
  await fundido(true);
}

// ---------- ETAPA 6: REENCUENTRO EN ÓRBITA LUNAR ----------
async function pasoAcopleRV() {
  mostrarEtapa('ETAPA 6 · REGRESO', 'Reencuentro y acople con el Columbia');
  const e = new EscenaEspacio('luna');
  ponerEscena(e);
  const S = 6, y = 230;
  const asc = e.agregar({ tipo: 'lm', x: 300, y, ang: Math.PI / 2, op: { soloAscenso: true } });
  const puertoX = asc.x + 6.3 * S;
  const csm = e.agregar({ tipo: 'csm', x: puertoX + 8.1 * S + 20 * S, y, ang: -Math.PI / 2 });
  await fundido(false);
  titulo('La etapa de ascenso sube desde la Luna al encuentro del Columbia', 5);
  const ax = asc.x;
  await animar(5, (a) => { const r = 1 - suave(a); asc.x = ax - 200 * r; asc.y = y + 170 * r; });
  const r = await minijuegoAcople(e, dificultad() * 1.1, 'la etapa de ascenso');
  csm.x = puertoX + 8.1 * S;
  radio('COLLINS', '¡Bienvenidos a casa, muchachos! Pasen con las cajas de muestras.');
  titulo('Armstrong y Aldrin pasan al Columbia. La etapa de ascenso se suelta.', 5);
  await esperar(2.5);
  await animar(4, (a) => { asc.x = ax - 120 * a; asc.y = y + 60 * a; asc.ang = Math.PI / 2 - a * 0.6; asc.alfa = 1 - a; });
  await fundido(true);
  registrarAcople(r, 'reencuentro');
  verificar();
}

// ---------- ETAPA 6: REINGRESO Y AMERIZAJE ----------
async function pasoReingreso() {
  mostrarEtapa('ETAPA 6 · REINGRESO', 'Mantené el ángulo entre 5,5° y 7,5°');
  const dif = dificultad();
  const e = new EscenaReingreso();
  ponerEscena(e);
  const dx = Math.cos(e.beta), dy = Math.sin(e.beta);
  e.sm = { x: e.cap.x + dx * 4.9 * 14, y: e.cap.y + dy * 4.9 * 14, alfa: 1 };
  await fundido(false);
  titulo('Separación del Módulo de Servicio: solo vuelve el Módulo de Mando', 4);
  const sm0 = { ...e.sm };
  await animar(3, (a) => { e.sm.x = sm0.x + 60 * a; e.sm.y = sm0.y - 80 * a; e.sm.alfa = 1 - a; });

  const m = $('minijuego');
  m.innerHTML = `<div class="panelMini"><h2>REINGRESO A ≈40.000 km/h</h2>
    <p>↑ / W: ángulo más empinado (más calor) · ↓ / S: más plano (riesgo de rebote)</p>
    <div class="medidor" style="background:var(--rojo)">
      <div class="zonaNaranja" style="left:${((4.5 - 3) / 7) * 100}%;width:${(1 / 7) * 100}%"></div>
      <div class="zonaVerde" style="left:${((5.5 - 3) / 7) * 100}%;width:${(2 / 7) * 100}%"></div>
      <div class="zonaNaranja" style="left:${((7.5 - 3) / 7) * 100}%;width:${(2 / 7) * 100}%"></div>
      <div class="aguja" id="agujaRe"></div></div>
    <p id="datosRe" class="reloj" style="font-size:1.1em"></p></div>`;
  m.classList.remove('oculto');
  radio('CAPCOM', 'Columbia, Houston: entran a la atmósfera. Perderemos la radio unos minutos por el plasma.');
  let ang = 6.5 + azar(-0.6, 0.6), deriva = 0, bien = 0, total = 0, danio = 0, fuera = 0, fallo = null;
  const DUR = 16;
  const casco = st.recursos.casco;
  const inicio = { ...e.cap };
  e.plasma = 1;
  await cadaCuadro((dt) => {
    total += dt;
    deriva = limitar(deriva + azar(-1.3, 1.3) * dif * dt, -1.3 * dif, 1.3 * dif);
    let mando = (abajoTecla('arriba') ? 1 : 0) - (abajoTecla('abajo') ? 1 : 0);
    if (PRUEBA) mando = limitar((6.5 - ang) * 2, -1, 1);
    ang = limitar(ang + (deriva + mando * 1.7) * dt, 2.5, 11);
    if (ang >= 5.5 && ang <= 7.5) { bien += dt; fuera = 0; } else {
      fuera += dt;
      if (ang > 7.5) danio += (ang - 7.5) * 6 * dt;
      if (ang > 9.5 && fuera > 2) fallo = 'quemado';
      if (ang < 4.5 && fuera > 2) fallo = 'rebote';
    }
    if (casco - danio <= 0) fallo = 'quemado';
    e.ang = ang;
    e.plasma = limitar(0.7 + (ang - 6.5) * 0.15, 0.3, 1.3);
    const a = total / DUR;
    e.cap.x = inicio.x + 520 * a;
    e.cap.y = inicio.y + 250 * a;
    $('agujaRe').style.left = limitar(((ang - 3) / 7) * 100, 0, 100) + '%';
    $('datosRe').textContent = `Ángulo ${ang.toFixed(1)}° · Escudo térmico ${Math.max(0, Math.floor(casco - danio))}% · Fuerza G ${(2 + (ang - 5) * 0.9).toFixed(1)}`;
    return total >= DUR || !!fallo;
  });
  m.classList.add('oculto');
  e.plasma = 0;
  st.calidades.nav.push(total > 0 ? bien / total : 0);
  aplicar({ casco: -Math.floor(danio) });
  if (fallo) {
    sonido(70, 1, 'sawtooth', 0.08);
    titulo(fallo === 'rebote' ? '¡La cápsula rebotó en la atmósfera!' : '¡El escudo térmico no resistió!', 4);
    await esperar(3);
    await fundido(true);
    throw new Falla(fallo === 'rebote'
      ? 'Ángulo demasiado plano: la cápsula rebotó en la atmósfera y se perdió en el espacio.'
      : 'Ángulo demasiado empinado: el escudo térmico no resistió el calor del reingreso.');
  }
  verificar();
  await fundido(true, 0.6);
  // Paracaídas
  e.fase = 'cielo';
  e.cap = { x: ANCHO / 2 - 60, y: 160 };
  await fundido(false, 0.6);
  radio('COLLINS', 'Houston, Columbia: todo bien a bordo. Se ven los paracaídas.');
  titulo('Se abren los paracaídas', 3);
  const mar = ALTO - 80 + 12;
  await animar(11, (a) => {
    const t = a * 11;
    e.drogas = limitar(t / 1.2, 0, 1);
    e.paracaidas = limitar((t - 3) / 1.5, 0, 1);
    e.cap.y = lerp(160, mar, 1 - (1 - a) ** 1.6);
  });
  for (let i = 0; i < 90; i++) e.agua.emitir(e.cap.x + azar(-30, 30), mar - 5, azar(-120, 120), azar(-260, -120), 1.3, 3, '#e8f4ff');
  sonido(200, 0.5, 'triangle', 0.06);
  e.paracaidas = 0;
  e.drogas = 0;
  titulo('¡Amerizaje! 24 de julio de 1969 · Océano Pacífico', 5);
  radio('CAPCOM', 'Columbia, Houston: los vemos en el agua. El USS Hornet va en camino. ¡Bienvenidos a casa!');
  st.registro.push('Reingreso y amerizaje en el Pacífico');
  await esperar(5);
  await fundido(true);
}

// =================================================================
// INFORME FINAL
// =================================================================
const promedio = (t, d) => (t.length ? t.reduce((a, b) => a + b, 0) / t.length : d);

function calcularInforme(exitoMision) {
  const r = st.recursos;
  const ciencia = st.cienciaMax > 0 ? Math.min(1, st.ciencia / st.cienciaMax) : 0;
  const cat = [
    ['Seguridad', exitoMision ? (0.6 + (0.4 * r.casco) / 100) * (st.emergenciaO2 ? 0.8 : 1) : 0, 30],
    ['Ciencia', st.aterrizo ? ciencia : 0, 15],
    ['Navegación', promedio(st.calidades.nav, 0.5), 15],
    ['Resolución de problemas', promedio(st.calidades.problemas, 0.5), 15],
    ['Recursos', (r.combustible + r.soporteVital + r.energia) / 300, 10],
    ['Ingeniería', (r.casco + r.energia) / 200, 10],
    ['Tiempo', limitar(1 - st.demoras * 0.12 - st.reintentos * 0.1, 0, 1), 5],
  ];
  const total = Math.round(cat.reduce((s, [, v, p]) => s + v * p, 0));
  return { cat, total, ciencia };
}

function mostrarInforme(exitoMision, motivo, puedeReintentar) {
  return new Promise((resolver) => {
    const { cat, total, ciencia } = calcularInforme(exitoMision);
    let titulo1, texto, color;
    if (!exitoMision) { titulo1 = 'MISIÓN NO COMPLETADA'; texto = motivo; color = 'var(--rojo)'; }
    else if (st.aterrizo && ciencia >= 0.5) { titulo1 = '¡MISIÓN EXITOSA!'; texto = 'Los tres astronautas volvieron a casa y se cumplieron los objetivos principales.'; color = 'var(--verde)'; }
    else {
      titulo1 = 'MISIÓN PARCIALMENTE EXITOSA'; color = 'var(--naranja)';
      texto = st.aterrizo ? 'La tripulación volvió sana y salva, pero quedaron objetivos científicos pendientes.' : 'La tripulación volvió sana y salva, pero no se pudo alunizar.';
    }
    if (exitoMision) {
      try {
        const mejor = Number(localStorage.getItem('apolo11_mejor') || 0);
        if (total > mejor) localStorage.setItem('apolo11_mejor', String(total));
      } catch (err) { /* sin almacenamiento */ }
    }
    const caja = $('informeCaja');
    caja.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = titulo1;
    h.style.color = color;
    const p = document.createElement('p');
    p.textContent = texto;
    const tot = document.createElement('div');
    tot.className = 'total';
    tot.textContent = `PUNTAJE TOTAL: ${total} / 100`;
    caja.append(h, p, tot);
    for (const [nombre, v] of cat) {
      const fila = document.createElement('div');
      fila.className = 'cat';
      const bueno = v * 100;
      const colorB = bueno > 50 ? 'var(--verde)' : bueno > 25 ? 'var(--naranja)' : 'var(--rojo)';
      fila.innerHTML = `<span></span><div class="barra"><div style="width:${Math.round(v * 100)}%;background:${colorB}"></div></div><b>${pct(v)}</b>`;
      fila.firstChild.textContent = nombre;
      caja.appendChild(fila);
    }
    const reg = document.createElement('div');
    reg.className = 'registro';
    for (const linea1 of st.registro) {
      const d = document.createElement('div');
      d.textContent = '• ' + linea1;
      reg.appendChild(d);
    }
    caja.appendChild(reg);
    const botones = document.createElement('div');
    botones.className = 'botones';
    const boton = (txt, valor, principal) => {
      const b = document.createElement('button');
      b.textContent = txt;
      if (principal) b.className = 'principal';
      b.onclick = () => { $('informe').classList.add('oculto'); b.blur(); resolver(valor); };
      botones.appendChild(b);
    };
    if (puedeReintentar) boton('↻ Reintentar la etapa', 'reintentar', true);
    boton('🚀 Nueva misión', 'nueva', !puedeReintentar);
    caja.appendChild(botones);
    $('informe').classList.remove('oculto');
    if (PRUEBA) window.__informe = { titulo: titulo1, total, registro: [...st.registro] };
  });
}

// =================================================================
// MISIÓN COMPLETA (con puntos de control para reintentar)
// =================================================================
const PASOS = [
  { id: 'PREPARACION', nombre: '1 · Preparación en Kennedy', fn: pasoPreparacion },
  { id: 'LANZAMIENTO', nombre: '2 · Despegue y separación de etapas', fn: pasoLanzamiento, control: true },
  { id: 'ACOPLE_TD', nombre: '2 · Transposición y acople', fn: pasoAcopleTD, control: true },
  { id: 'VIAJE', nombre: '2 · Viaje translunar', fn: pasoViaje },
  { id: 'LOI', nombre: '3 · Encendido de órbita lunar', fn: () => pasoEncendido('LOI'), control: true },
  { id: 'ZONA', nombre: '3 · Elegir zona de alunizaje', fn: pasoZona },
  { id: 'ALUNIZAJE', nombre: '4 · Alunizaje', fn: pasoAlunizaje, control: true },
  { id: 'EVA', nombre: '5 · Caminata lunar', fn: pasoEVA, control: true },
  { id: 'DESPEGUE', nombre: '6 · Despegue lunar', fn: pasoDespegue },
  { id: 'ACOPLE_RV', nombre: '6 · Reencuentro en órbita', fn: pasoAcopleRV, control: true },
  { id: 'TEI', nombre: '6 · Encendido de regreso', fn: () => pasoEncendido('TEI'), control: true },
  { id: 'REINGRESO', nombre: '6 · Reingreso y amerizaje', fn: pasoReingreso, control: true },
];
const indicePaso = (id) => PASOS.findIndex((p) => p.id === id);

async function correrMision(desde = 0) {
  st = estadoInicial();
  if (desde > indicePaso('ALUNIZAJE')) st.aterrizo = true; // práctica de etapas posteriores
  actualizarRecursos();
  let i = desde;
  let punto = null;
  while (i < PASOS.length) {
    const paso = PASOS[i];
    if (PRUEBA) window.__paso = paso.id;
    if (paso.control) punto = { i, datos: structuredClone(st) };
    aplicar(CONSUMO[paso.id]);
    try {
      verificar();
      const resultado = await paso.fn();
      i = resultado === 'ABORTO' ? indicePaso('ACOPLE_RV') : i + 1;
    } catch (err) {
      if (!(err instanceof Falla)) {
        console.error(err);
        err = new Falla('Error inesperado del juego: ' + err.message);
      }
      st.registro.push('FALLA: ' + err.message);
      $('minijuego').classList.add('oculto');
      $('panelEVA').classList.add('oculto');
      $('pista').classList.add('oculto');
      await fundido(true, 0.3);
      const eleccion = await mostrarInforme(false, err.message, !!punto);
      if (eleccion === 'reintentar' && punto) {
        const reintentos = st.reintentos + 1;
        st = structuredClone(punto.datos);
        st.reintentos = reintentos;
        actualizarRecursos();
        radio('HOUSTON', 'Volvemos a intentarlo.');
        i = punto.i;
        continue;
      }
      return volverAlInicio();
    }
  }
  ponerEscena(null);
  await fundido(false, 0.5);
  await mostrarInforme(true, '', false);
  return volverAlInicio();
}

function volverAlInicio() {
  ponerEscena(null);
  $('hud').classList.add('oculto');
  $('fundido').style.opacity = 0;
  mostrarMejor();
  $('inicio').classList.remove('oculto');
}

function empezar(desde) {
  sonido(440, 0.05, 'sine', 0.01); // desbloquea el audio del navegador
  $('inicio').classList.add('oculto');
  $('hud').classList.remove('oculto');
  document.activeElement && document.activeElement.blur();
  correrMision(desde);
}

// =================================================================
// INICIO
// =================================================================
function mostrarMejor() {
  try {
    const mejor = localStorage.getItem('apolo11_mejor');
    $('mejorPuntaje').textContent = mejor ? `Tu mejor puntaje: ${mejor} / 100` : '';
  } catch (err) { /* sin almacenamiento */ }
}

// ---------------------------------------------------------------
// GUÍA PARA JUGADORES NUEVOS
// Se muestra sola la primera vez que se toca "Comenzar misión",
// y siempre desde el botón "Guía del juego".
// ---------------------------------------------------------------
let paginaGuia = 0;
let alTerminarGuia = null;
const paginasGuia = () => [...document.querySelectorAll('#guiaPaginas .pagina')];

function mostrarPaginaGuia() {
  const paginas = paginasGuia();
  paginas.forEach((p, i) => p.classList.toggle('oculto', i !== paginaGuia));
  $('guiaPuntos').innerHTML = paginas.map((_, i) => `<span class="${i === paginaGuia ? 'activo' : ''}"></span>`).join('');
  $('guiaAnterior').style.visibility = paginaGuia === 0 ? 'hidden' : 'visible';
  const ultima = paginaGuia === paginas.length - 1;
  $('guiaSiguiente').textContent = ultima ? (alTerminarGuia ? '🚀 ¡Empezar la misión!' : 'Entendido ✔') : 'Siguiente ▶';
}
function abrirGuia(alTerminar) {
  alTerminarGuia = alTerminar || null;
  paginaGuia = 0;
  mostrarPaginaGuia();
  $('guia').classList.remove('oculto');
}
function cerrarGuia() {
  $('guia').classList.add('oculto');
  try { localStorage.setItem('apolo11_guia_vista', '1'); } catch (err) { /* sin almacenamiento */ }
  const siguiente = alTerminarGuia;
  alTerminarGuia = null;
  if (siguiente) siguiente();
}
function moverGuia(paso) {
  const total = paginasGuia().length;
  if (paginaGuia + paso >= total) { cerrarGuia(); return; }
  paginaGuia = limitar(paginaGuia + paso, 0, total - 1);
  mostrarPaginaGuia();
  sonido(900, 0.03, 'sine', 0.02);
}
$('guiaSiguiente').onclick = (e) => { e.currentTarget.blur(); moverGuia(1); };
$('guiaAnterior').onclick = (e) => { e.currentTarget.blur(); moverGuia(-1); };
$('guiaSaltar').onclick = (e) => { e.currentTarget.blur(); cerrarGuia(); };
addEventListener('keydown', (e) => {
  if ($('guia').classList.contains('oculto')) return;
  if (e.code === 'ArrowRight' || e.code === 'Enter') moverGuia(1);
  else if (e.code === 'ArrowLeft') moverGuia(-1);
  else if (e.code === 'Escape') cerrarGuia();
});
function guiaYaVista() {
  try { return localStorage.getItem('apolo11_guia_vista') === '1'; } catch (err) { return true; }
}

$('btnComenzar').onclick = () => {
  if (!PRUEBA && !guiaYaVista()) abrirGuia(() => empezar(0));
  else empezar(0);
};
for (const [i, p] of PASOS.entries()) {
  const op = document.createElement('option');
  op.value = i;
  op.textContent = p.nombre;
  $('selEtapa').appendChild(op);
}
$('btnPracticar').onclick = () => empezar(Number($('selEtapa').value));
$('btnAyuda').onclick = (e) => { e.currentTarget.blur(); abrirGuia(null); };

construirPanelRecursos();
actualizarRecursos();
mostrarMejor();
$('fundido').style.opacity = 0;
requestAnimationFrame(bucle);
// ?etapa=EVA (u otra) abre directamente esa etapa para practicarla
const etapaURL = new URLSearchParams(location.search).get('etapa');
if (etapaURL && indicePaso(etapaURL) >= 0) setTimeout(() => empezar(indicePaso(etapaURL)), 300);
else if (PRUEBA) setTimeout(() => $('btnComenzar').click(), 300);
