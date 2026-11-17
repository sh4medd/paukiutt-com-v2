// src/components/history.js
//
// "Capas" de historial para los overlays (menú, about, flyers, book me...).
//
// Cada overlay abierto agrega una entrada al historial del navegador con su
// propio hash (#menu, #about, #flyers, #book). Así:
//   - El botón / gesto "atrás" del teléfono cierra el overlay de hasta arriba
//     (con su animación) en vez de sacar a la persona del sitio.
//   - La URL refleja dónde estás y se puede compartir (paukiutt.com/#flyers).
//
// Uso dentro de un componente:  useHistoryLayer('about', requestClose);
// Al montarse agrega la entrada; al desmontarse la quita (si la persona cerró
// con la × o Esc, se regresa una entrada en el historial automáticamente).

import { useEffect, useRef } from 'react';

// Secciones que se pueden abrir directamente con un link (paukiutt.com/#flyers)
export const DEEP_LINKS = ['menu', 'about', 'flyers', 'book'];

const stack = []; // capas abiertas, la última es la de hasta arriba
let ignorePops = 0; // "atrás" que hicimos nosotros mismos al cerrar con × / Esc
let listening = false;

function onPopState() {
  if (ignorePops > 0) {
    ignorePops -= 1;
    return;
  }
  // La persona presionó "atrás": se cierra la capa de hasta arriba
  const top = stack.pop();
  if (top) {
    top.popped = true;
    top.onBack();
  }
}

function pushLayer(hash, onBack) {
  if (!listening) {
    window.addEventListener('popstate', onPopState);
    listening = true;
  }
  const layer = { hash, onBack, popped: false };
  stack.push(layer);
  try {
    window.history.pushState({ pkLayer: hash }, '', `#${hash}`);
  } catch (_) {
    /* algunos navegadores limitan pushState en iframes/sandbox: no pasa nada */
  }

  return function release() {
    const i = stack.indexOf(layer);
    if (i === -1) return; // ya se quitó con "atrás"
    stack.splice(i, 1);
    if (!layer.popped) {
      // Se cerró con la × o Esc: quitamos también su entrada del historial
      ignorePops += 1;
      window.history.back();
    }
  };
}

export function useHistoryLayer(hash, onBack) {
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => pushLayer(hash, () => backRef.current()), [hash]);
}

// La página se recargó (o el navegador la volvió a abrir con "atrás"/
// "adelante"), en vez de abrirse desde un link
function isReload() {
  const nav = performance.getEntriesByType?.('navigation')[0];
  return !!nav && (nav.type === 'reload' || nav.type === 'back_forward');
}

// Lee (y limpia) el hash con el que se abrió la página, p. ej. #flyers.
// Se limpia para que, al abrir la sección, el historial quede:
//   paukiutt.com  ->  #menu  ->  #flyers
// y "atrás" regrese paso a paso hasta la lata.
// Solo cuenta si alguien abrió un link con ese hash. Si el hash quedó de un
// overlay que estaba abierto al recargar (la entrada trae nuestro pkLayer, o
// fue una recarga), se ignora: recargar siempre empieza desde la lata.
export function takeInitialDeepLink() {
  const h = window.location.hash.replace(/^#/, '');
  if (!DEEP_LINKS.includes(h)) return null;
  const leftover = !!window.history.state?.pkLayer || isReload();
  try {
    window.history.replaceState(leftover ? null : window.history.state, '', window.location.pathname + window.location.search);
  } catch (_) {
    /* sin historial: igual se abre la sección */
  }
  return leftover ? null : h;
}
