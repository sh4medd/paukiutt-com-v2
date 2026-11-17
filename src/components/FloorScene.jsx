// src/components/FloorScene.jsx
//
// Escena del suelo: al tocar la lágrima 💧 del menú, el suelo (la bandera, el
// asfalto y todas tus cosas) se abre en círculo desde la lágrima. Arriba van
// los pies y, alrededor, 9 objetos sueltos que flotan despacito para que
// resalten.
//
// Las imágenes salen de public/overlay/suelo/ y sus posiciones (en % del
// fondo, medidas de tu composición de 1919×1084) de src/data/suelo.json.
// El fondo se escala para CUBRIR la pantalla, como un "background-size:
// cover": en compu se ve completo y en celular de pie sobra a los lados, así
// que se puede arrastrar (con el dedo o con el mouse) para explorarlo.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import suelo from '../data/suelo.json';
import { currentLang, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './FloorScene.css';

const BASE = '/overlay/suelo/';
export const FLOOR_IMAGES = [`${BASE}fondo.webp`, ...suelo.pieces.map((p) => `${BASE}${p.name}.webp`)];

// Cómo flota cada objeto: hasta dónde se mueve (dx, dy en píxeles de la
// imagen original y rot en grados), cuánto tarda en ir y volver (s) y con
// cuánto retraso arranca.
const FLOAT = {
  poppers:    { dx: 6,  dy: -12, rot: 3,  dur: 5.2, delay: 0.0 },
  duck:       { dx: -8, dy: -9,  rot: -4, dur: 6.1, delay: 0.8 },
  pinflor:    { dx: 7,  dy: 10,  rot: 6,  dur: 5.6, delay: 0.3 },
  cincodoce:  { dx: -6, dy: 8,   rot: -5, dur: 4.8, delay: 1.1 },
  oriente:    { dx: 9,  dy: -8,  rot: 4,  dur: 6.4, delay: 0.5 },
  usb:        { dx: -10, dy: 6,  rot: -3, dur: 5.0, delay: 1.4 },
  tama:       { dx: 5,  dy: -10, rot: 5,  dur: 5.8, delay: 0.2 },
  cigarros:   { dx: 8,  dy: 9,   rot: -4, dur: 6.0, delay: 0.9 },
  encendedor: { dx: -7, dy: -11, rot: 5,  dur: 5.4, delay: 0.6 },
};

const COPY = {
  es: { dialog: 'El suelo', close: 'Cerrar el suelo', hint: 'Desliza para explorar' },
  en: { dialog: 'The floor', close: 'Close the floor', hint: 'Swipe to explore' },
};

// Duración de la animación de salida (el CSS la lee como --out)
const OUT_MS = 550;

export default function FloorScene({ originRect, onClose }) {
  const dialogRef = useRef(null);
  const scrollRef = useRef(null);
  const sceneRef = useRef(null);
  const [lang] = useState(currentLang);
  const copy = COPY[lang];
  const [hint, setHint] = useState(false);

  // La escena se abre (y se cierra) en círculo desde la lágrima
  const ox = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const oy = originRect ? originRect.top + originRect.height / 2 : window.innerHeight / 2;
  const radius = Math.hypot(
    Math.max(ox, window.innerWidth - ox),
    Math.max(oy, window.innerHeight - oy)
  );

  const [closing, requestClose] = useExitAnimation(onClose, OUT_MS + 60);

  // URL #floor + el botón "atrás" lo cierra; foco de teclado dentro
  useHistoryLayer('floor', requestClose);
  useDialogFocus(dialogRef);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  // Empieza centrado en los pies (la parte más importante de la imagen)
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    const scene = sceneRef.current;
    if (!sc || !scene) return;
    const legsCenter = 0.5; // los pies están a la mitad del ancho
    sc.scrollLeft = scene.offsetWidth * legsCenter - sc.clientWidth / 2;
    sc.scrollTop = (scene.offsetHeight - sc.clientHeight) / 2;
  }, []);

  // En celular sobra imagen a los lados: cuando ya entraron los objetos, la
  // vista se desliza sola hacia donde están (para que se vean) y aparece
  // "Desliza para explorar". Si la persona toca, mueve la rueda o arrastra,
  // el movimiento solo se detiene y el letrero se va.
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return undefined;
    if (sc.scrollWidth <= sc.clientWidth + 8) return undefined;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let hideHint = 0;

    function showHint() {
      setHint(true);
      hideHint = window.setTimeout(() => setHint(false), 4500);
    }
    function stop() {
      cancelAnimationFrame(raf);
      clearTimeout(hideHint);
      clearTimeout(start);
      setHint(false);
    }
    ['pointerdown', 'wheel', 'touchstart'].forEach((ev) =>
      sc.addEventListener(ev, stop, { passive: true, once: true })
    );

    const start = window.setTimeout(() => {
      if (reduced) {
        showHint();
        return;
      }
      const from = sc.scrollLeft;
      const to = Math.min(sc.scrollWidth - sc.clientWidth, sc.scrollWidth * 0.72 - sc.clientWidth / 2);
      const dur = 3200;
      const t0 = performance.now();
      function step(now) {
        const p = Math.min(1, (now - t0) / dur);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; // ease-in-out
        sc.scrollLeft = from + (to - from) * e;
        if (p < 1) raf = requestAnimationFrame(step);
        else showHint();
      }
      raf = requestAnimationFrame(step);
    }, 2200);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(start);
      clearTimeout(hideHint);
      ['pointerdown', 'wheel', 'touchstart'].forEach((ev) => sc.removeEventListener(ev, stop));
    };
  }, []);

  // Con el mouse también se arrastra para explorar (con el dedo ya lo hace
  // el navegador por su cuenta)
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return undefined;
    let drag = null;
    function down(e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, left: sc.scrollLeft, top: sc.scrollTop };
      sc.classList.add('is-dragging');
    }
    function move(e) {
      if (!drag) return;
      sc.scrollLeft = drag.left - (e.clientX - drag.x);
      sc.scrollTop = drag.top - (e.clientY - drag.y);
    }
    function up() {
      if (!drag) return;
      drag = null;
      sc.classList.remove('is-dragging');
    }
    sc.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      sc.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const legs = suelo.pieces.find((p) => p.name === 'piernas');
  const items = suelo.pieces.filter((p) => p.name !== 'piernas');

  return (
    <div
      ref={dialogRef}
      className={`pk-floor${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={copy.dialog}
      style={{ '--ox': `${ox}px`, '--oy': `${oy}px`, '--r': `${radius}px`, '--out': `${OUT_MS}ms` }}
    >
      <div className="pk-floor__panel">
        <div className="pk-floor__scroll" ref={scrollRef}>
          <div className="pk-floor__scene" ref={sceneRef}>
            <img
              className="pk-floor__bg"
              src={`${BASE}fondo.webp`}
              width={suelo.w}
              height={suelo.h}
              alt=""
              decoding="async"
              draggable="false"
            />

            {/* Los pies, en el centro */}
            <img
              className="pk-floor__piece pk-floor__legs"
              src={`${BASE}piernas.webp`}
              width={legs.w}
              height={legs.h}
              alt=""
              decoding="async"
              draggable="false"
              style={{ left: `${legs.x}%`, top: `${legs.y}%`, width: `${legs.pw}%` }}
            />

            {/* Los 9 objetos: cada uno flota a su ritmo */}
            {items.map((p, i) => {
              const f = FLOAT[p.name];
              return (
                <img
                  key={p.name}
                  className="pk-floor__piece pk-floor__item"
                  src={`${BASE}${p.name}.webp`}
                  width={p.w}
                  height={p.h}
                  alt=""
                  decoding="async"
                  draggable="false"
                  style={{
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    width: `${p.pw}%`,
                    '--i': i,
                    '--dx': f.dx,
                    '--dy': f.dy,
                    '--rot': `${f.rot}deg`,
                    '--dur': `${f.dur}s`,
                    '--delay': `${f.delay}s`,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {hint && <p className="pk-floor__hint">{copy.hint} ↔</p>}

      <button type="button" className="pk-floor__close" onClick={requestClose} aria-label={copy.close}>
        ×
      </button>
    </div>
  );
}
