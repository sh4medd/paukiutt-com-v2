// src/components/overlayMotion.js
//
// Utilidades compartidas por los overlays (PressOverlay, AboutMe, BookMe,
// FlyersGallery):
//   - layoutCenter / useExitAnimation: animar la SALIDA (en vez de desaparecer
//     de golpe, la sección reproduce su animación de cierre y solo después se
//     quita del DOM).
//   - useDialogFocus: accesibilidad con teclado (el foco entra al abrir, Tab no
//     se escapa al fondo y al cerrar regresa a donde estaba).
//   - currentLang: idioma elegido en la pantalla inicial (<html lang>).

import { useCallback, useEffect, useRef, useState } from 'react';

// Centro de un elemento en pantalla SIN contar sus transformaciones (rotación,
// escala, animaciones en curso). Así sirve igual aunque se cierre a media
// animación o con la sección desplazada con scroll.
export function layoutCenter(el) {
  const parent = el.offsetParent;
  if (!parent) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  const p = parent.getBoundingClientRect();
  return {
    x: p.left - parent.scrollLeft + el.offsetLeft + el.offsetWidth / 2,
    y: p.top - parent.scrollTop + el.offsetTop + el.offsetHeight / 2,
  };
}

// requestClose() activa el modo "cerrando" (el componente le pone la clase
// is-closing y el CSS hace la animación) y llama a onClosed cuando termina.
// beforeStart se ejecuta justo antes de empezar (para volver a medir posiciones).
export function useExitAnimation(onClosed, durationMs, beforeStart) {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const timer = useRef(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return; // ya se está cerrando: ignora clicks/Esc repetidos
    closingRef.current = true;
    if (beforeStart) beforeStart();
    setClosing(true);
    // Con "reducir movimiento" activado la animación es un fade corto
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    timer.current = setTimeout(onClosed, reduced ? 220 : durationMs);
  }, [onClosed, durationMs, beforeStart]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return [closing, requestClose];
}

// Idioma elegido en la pantalla inicial (ESP / EN), guardado en <html lang>.
export function currentLang() {
  if (typeof document === 'undefined') return 'es';
  return document.documentElement.lang === 'en' ? 'en' : 'es';
}

// ¿Vale la pena precargar en segundo plano? No si la persona activó "ahorro
// de datos" o está con conexión 2G: ahí se descarga solo lo que abre.
export function canPrefetch() {
  const c = typeof navigator !== 'undefined' ? navigator.connection : null;
  if (!c) return true;
  return !c.saveData && !/2g/.test(c.effectiveType || '');
}

// "Click fantasma": después de un toque, el teléfono manda además un click de
// compatibilidad en el mismo punto. Si ese toque abrió algo encima (el
// pescado abre el menú verde), el click caería en lo que acaba de aparecer
// (el disco de Book me, la boca...). Esto se traga ese click: solo uno, solo
// cerca del punto del toque y solo durante un instante.
const GHOST_MS = 700;
const GHOST_RADIUS = 32;

export function suppressGhostClick(x, y) {
  let timer = 0;
  function cleanup() {
    clearTimeout(timer);
    window.removeEventListener('click', onClick, true);
  }
  function onClick(e) {
    if (e.detail === 0) return; // click de teclado (Enter / espacio): no es fantasma
    if (Math.hypot(e.clientX - x, e.clientY - y) > GHOST_RADIUS) return;
    e.preventDefault();
    e.stopPropagation();
    cleanup();
  }
  window.addEventListener('click', onClick, true);
  timer = window.setTimeout(cleanup, GHOST_MS);
}

/* ------------------------------------------------------------------ */
/* Foco de teclado en los diálogos                                    */
/* ------------------------------------------------------------------ */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

// Diálogos abiertos (el último es el de hasta arriba: solo ese atrapa el Tab)
const dialogStack = [];

function focusableIn(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter(
    (el) => !el.closest('[inert]') && !el.closest('[aria-hidden="true"]') && el.getClientRects().length > 0
  );
}

// ref: el contenedor del diálogo (role="dialog").
// Al montarse: guarda qué tenía el foco y lo pasa al diálogo.
// Mientras está abierto: Tab / Shift+Tab dan la vuelta dentro del diálogo.
// Al desmontarse: el foco regresa al botón que lo abrió.
export function useDialogFocus(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const previous = document.activeElement;

    dialogStack.push(el);
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });

    function onKeyDown(e) {
      if (e.key !== 'Tab' || dialogStack[dialogStack.length - 1] !== el) return;
      const items = focusableIn(el);
      if (!items.length) {
        e.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === el || !el.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !el.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const i = dialogStack.indexOf(el);
      if (i !== -1) dialogStack.splice(i, 1);
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [ref]);
}
