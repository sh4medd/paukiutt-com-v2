// src/components/FlyersGallery.jsx
//
// Galería de flyers: al hacer click en el ojo, la galería aparece con un fade
// y los flyers forman una fila que corre sola hacia la derecha (como un
// carrusel infinito). La fila también se mueve a mano: con el dedo, la rueda
// del mouse o arrastrando; mientras alguien la mueve, el avance solo espera.
// Click en uno = se abre grande (con flechas, teclado y swipe para pasar al
// siguiente).
//
// Los flyers y sus medidas salen de:
//   public/flyers/flyerN.webp         (versión grande)
//   public/flyers/thumbs/flyerN.webp  (miniatura)
//   src/data/flyers.json              (lista + medidas)
// Los genera `npm run flyers` a partir de la carpeta flyers-source/.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import flyers from '../data/flyers.json';
import { currentLang, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './FlyersGallery.css';

const thumbSrc = (id) => `/flyers/thumbs/flyer${id}.webp`;
const fullSrc = (id) => `/flyers/flyer${id}.webp`;

// Velocidad del carrusel (píxeles por segundo)
const SPEED = 70;
// Después de moverla a mano, la fila espera esto antes de seguir sola
const RESUME_MS = 1800;
// Cuánto hay que mover el mouse (px) para que cuente como arrastre y no click
const DRAG_SLOP = 6;

// Al cerrar, la galería se desvanece en OUT_MS (el CSS lo lee como --out).
const OUT_MS = 350;
const CLOSE_TOTAL_MS = OUT_MS + 60;

const COPY = {
  es: {
    close: 'Cerrar flyers',
    open: (n) => `Abrir flyer ${n}`,
    viewer: 'Flyer',
    closeViewer: 'Cerrar flyer',
    prev: 'Flyer anterior',
    next: 'Flyer siguiente',
  },
  en: {
    close: 'Close flyers',
    open: (n) => `Open flyer ${n}`,
    viewer: 'Flyer',
    closeViewer: 'Close flyer',
    prev: 'Previous flyer',
    next: 'Next flyer',
  },
};

export default function FlyersGallery({ onClose }) {
  const [lang] = useState(currentLang);
  const t = COPY[lang];
  const dialogRef = useRef(null);
  const railRef = useRef(null);
  const trackRef = useRef(null);
  const [viewerIndex, setViewerIndex] = useState(null);
  const count = flyers.length;

  // Cuántas copias de la lista se dibujan: las necesarias para que siempre
  // haya flyers de sobra a los dos lados de la pantalla (ver measure()).
  const [reps, setReps] = useState(3);
  const repsRef = useRef(reps);
  repsRef.current = reps;
  const copyWRef = useRef(0); // ancho de UNA copia de la lista

  // Mide el ancho de UNA copia de la lista: la fila se mantiene dentro de la
  // segunda copia y, al salirse, salta exactamente ese ancho (como las copias
  // son iguales, el salto no se nota). De ahí sale cuántas copias hacen falta.
  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track || !count) return;
    const items = track.children;
    // con "reducir movimiento" las copias están escondidas: no hay loop
    const copyW = items[count] ? items[count].offsetLeft - items[0].offsetLeft : 0;
    if (copyW <= 0) return;
    copyWRef.current = copyW;
    const need = Math.max(3, Math.ceil(window.innerWidth / copyW) + 3);
    if (need !== repsRef.current) setReps(need);
  }, [count]);

  // Mide la fila al abrir y cada vez que cambia el número de copias
  useLayoutEffect(() => {
    measure();
  }, [reps, measure]);

  // Si cambia el tamaño de la ventana, la fila se vuelve a medir
  useEffect(() => {
    let timer;
    function onResize() {
      clearTimeout(timer);
      timer = setTimeout(measure, 150);
    }
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [measure]);

  // Cerrar = la galería se desvanece y luego se quita
  const [closing, requestClose] = useExitAnimation(onClose, CLOSE_TOTAL_MS);

  // Con un flyer abierto en grande o cerrando, la fila no avanza sola
  const pausedRef = useRef(false);
  pausedRef.current = viewerIndex !== null || closing;

  // La fila es un scroll horizontal normal (dedo, rueda, trackpad) y además
  // avanza sola hacia la derecha moviendo ese mismo scroll.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || !count) return undefined;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const startAt = performance.now() + 600; // empieza cuando termina el fade de entrada
    let frame = 0;
    let last = 0;
    let pos = 0;           // posición con decimales (scrollLeft se redondea)
    let lastSet = -1;      // último scrollLeft que puso el código (para distinguirlo de la persona)
    let placed = false;
    let holdUntil = 0;     // hasta cuándo espera porque la persona la movió
    let pointerDown = false;
    let drag = null;       // arrastre con mouse: { x, left, moved }
    let suppressClick = false;

    // Mantiene el scroll dentro de la segunda copia; devuelve cuánto saltó
    function wrap() {
      const w = copyWRef.current;
      if (!w || reduced) return 0;
      let delta = 0;
      if (rail.scrollLeft < w) delta = w;
      else if (rail.scrollLeft >= 2 * w) delta = -w;
      if (delta) {
        rail.scrollLeft += delta;
        lastSet = rail.scrollLeft;
        pos += delta;
        if (drag) drag.left += delta;
      }
      return delta;
    }

    function hold() {
      holdUntil = performance.now() + RESUME_MS;
    }

    function tick(now) {
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      const w = copyWRef.current;
      if (!w || reduced) return;
      if (!placed) {
        rail.scrollLeft = w;
        lastSet = rail.scrollLeft;
        pos = lastSet;
        placed = true;
      }
      if (pausedRef.current || pointerDown || now < holdUntil || now < startAt) {
        pos = rail.scrollLeft;
        return;
      }
      pos -= SPEED * dt; // el contenido se mueve hacia la derecha
      if (pos < w) pos += w;
      else if (pos >= 2 * w) pos -= w; // p. ej. después de girar el celular
      rail.scrollLeft = pos;
      lastSet = rail.scrollLeft;
    }

    function onScroll() {
      // un scroll que no puso el código = lo movió la persona (o su inercia)
      if (Math.abs(rail.scrollLeft - lastSet) > 1) hold();
      wrap();
    }

    function onPointerDown(e) {
      pointerDown = true;
      suppressClick = false;
      if (e.pointerType === 'mouse' && e.button === 0) {
        drag = { x: e.clientX, left: rail.scrollLeft, moved: false };
      }
    }

    function onPointerMove(e) {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > DRAG_SLOP) {
        drag.moved = true;
        rail.classList.add('is-dragging');
      }
      if (drag.moved) rail.scrollLeft = drag.left - dx;
    }

    function onPointerEnd() {
      if (!pointerDown) return;
      pointerDown = false;
      if (drag && drag.moved) {
        suppressClick = true; // el click que sigue al soltar no abre un flyer
        rail.classList.remove('is-dragging');
      }
      drag = null;
      hold();
    }

    function onClickCapture(e) {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    }

    // Rueda del mouse (vertical) = mover la fila de lado. Solo si la galería
    // no tiene su propio scroll vertical (pantallas bajas), para no robarlo.
    function onWheel(e) {
      hold();
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // trackpad de lado: lo hace el navegador
      const scroller = rail.closest('.pk-flyers__scroll');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) return;
      rail.scrollLeft += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      e.preventDefault();
    }

    rail.addEventListener('scroll', onScroll, { passive: true });
    rail.addEventListener('pointerdown', onPointerDown);
    rail.addEventListener('click', onClickCapture, true);
    rail.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      rail.removeEventListener('scroll', onScroll);
      rail.removeEventListener('pointerdown', onPointerDown);
      rail.removeEventListener('click', onClickCapture, true);
      rail.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, [count]);

  // URL #flyers + el botón "atrás" cierra la galería; foco de teclado dentro
  useHistoryLayer('flyers', requestClose);
  useDialogFocus(dialogRef);

  const closeViewer = useCallback(() => setViewerIndex(null), []);

  const go = useCallback(
    (delta) => setViewerIndex((i) => (i === null ? i : (i + delta + count) % count)),
    [count]
  );

  // Teclado: Esc cierra (primero el flyer grande, luego la galería); flechas navegan
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') {
        if (viewerIndex !== null) setViewerIndex(null);
        else requestClose();
      } else if (viewerIndex !== null && e.key === 'ArrowRight') {
        go(1);
      } else if (viewerIndex !== null && e.key === 'ArrowLeft') {
        go(-1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIndex, requestClose, go]);

  // Precarga el flyer anterior y el siguiente para que al pasar se vean al instante
  useEffect(() => {
    if (viewerIndex === null) return;
    [1, -1].forEach((d) => {
      const img = new Image();
      img.src = fullSrc(flyers[(viewerIndex + d + count) % count].id);
    });
  }, [viewerIndex, count]);

  return (
    <div
      ref={dialogRef}
      className={`pk-flyers${closing ? ' is-closing' : ''}${viewerIndex !== null ? ' has-viewer' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Flyers"
      style={{ '--out': `${OUT_MS}ms` }}
    >
      <div className="pk-flyers__bg" />

      {/* con un flyer abierto en grande, la fila de atrás queda inerte */}
      <div className="pk-flyers__scroll" inert={viewerIndex !== null}>
        <header className="pk-flyers__title">
          <h2 className="pk-tag" style={{ '--tag-delay': '0.25s' }}>
            <span>FLYERS</span>
          </h2>
          <p className="pk-tag" style={{ '--tag-delay': '0.5s' }}>
            <span>Selected lineups (2025-2026)</span>
          </p>
        </header>

        <div className="pk-flyers__rail" ref={railRef}>
          <div className="pk-flyers__track" ref={trackRef}>
            {Array.from({ length: reps }).flatMap((_, c) =>
              flyers.map((f, i) => (
                <button
                  key={`${c}-${f.id}`}
                  type="button"
                  className="pk-flyer"
                  data-dup={c > 0 ? '' : undefined}
                  aria-hidden={c > 0 ? true : undefined}
                  tabIndex={c > 0 ? -1 : undefined}
                  style={{ '--i': c * count + i, '--ar': f.w / f.h }}
                  onClick={() => setViewerIndex(i)}
                  aria-label={t.open(i + 1)}
                >
                  {/* las copias de la fila llegan de la caché: solo la
                      primera copia pide las miniaturas con prioridad */}
                  <img
                    src={thumbSrc(f.id)}
                    alt=""
                    width={f.w}
                    height={f.h}
                    fetchPriority={c > 0 ? 'low' : undefined}
                    decoding="async"
                    draggable="false"
                  />
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        className="pk-flyers__close"
        onClick={requestClose}
        aria-label={t.close}
        inert={viewerIndex !== null}
      >
        ×
      </button>

      {viewerIndex !== null && (
        <ViewerShell label={t.viewer} onClose={closeViewer}>
          <Viewer
            key={flyers[viewerIndex].id}
            flyer={flyers[viewerIndex]}
            position={viewerIndex + 1}
            total={count}
            copy={t}
            onPrev={() => go(-1)}
            onNext={() => go(1)}
            onClose={closeViewer}
          />
        </ViewerShell>
      )}
    </div>
  );
}

// Contenedor del visor: se queda montado mientras haya un flyer abierto (el
// Viewer de adentro se vuelve a crear con cada flyer). Aquí viven el historial
// ("atrás" cierra el flyer grande) y el foco de teclado.
function ViewerShell({ label, onClose, children }) {
  const ref = useRef(null);
  useHistoryLayer('flyers', onClose);
  useDialogFocus(ref);
  return (
    <div ref={ref} className="pk-viewer-shell" role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  );
}

function Viewer({ flyer, position, total, copy, onPrev, onNext, onClose }) {
  const [loaded, setLoaded] = useState(false);
  const startX = useRef(null);
  const swiped = useRef(false);

  function onPointerDown(e) {
    // solo el primer dedo: con dos es un pellizco (zoom), no un swipe
    if (!e.isPrimary) {
      startX.current = null;
      return;
    }
    startX.current = e.clientX;
    swiped.current = false;
  }

  // El navegador se quedó con el gesto (scroll vertical, zoom): no es swipe
  function onPointerCancel() {
    startX.current = null;
  }

  function onPointerUp(e) {
    if (startX.current === null || !e.isPrimary) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 60) {
      swiped.current = true; // evita que el click que sigue al swipe cierre el visor
      if (dx < 0) onNext();
      else onPrev();
    }
  }

  function onBackdropClick() {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    onClose();
  }

  return (
    <div
      className="pk-viewer"
      onClick={onBackdropClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <button type="button" className="pk-viewer__close" onClick={onClose} aria-label={copy.closeViewer}>
        ×
      </button>

      <button
        type="button"
        className="pk-viewer__nav pk-viewer__nav--prev"
        onClick={(e) => { e.stopPropagation(); onPrev(); }}
        aria-label={copy.prev}
      >
        ‹
      </button>

      <div
        className="pk-viewer__frame"
        style={{ '--ar': flyer.w / flyer.h }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* la miniatura se ve de inmediato mientras llega la versión grande */}
        <img className="pk-viewer__thumb" src={thumbSrc(flyer.id)} alt="" draggable="false" />
        <img
          className={`pk-viewer__full${loaded ? ' is-loaded' : ''}`}
          src={fullSrc(flyer.id)}
          alt={`Flyer ${flyer.id}`}
          draggable="false"
          onLoad={() => setLoaded(true)}
          ref={(el) => { if (el && el.complete && el.naturalWidth) setLoaded(true); }}
        />
      </div>

      <button
        type="button"
        className="pk-viewer__nav pk-viewer__nav--next"
        onClick={(e) => { e.stopPropagation(); onNext(); }}
        aria-label={copy.next}
      >
        ›
      </button>

      <div className="pk-viewer__count pk-tag" style={{ '--tag-delay': '0.2s' }}>
        <span>{position} / {total}</span>
      </div>
    </div>
  );
}
