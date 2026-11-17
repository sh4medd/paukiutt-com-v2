// src/components/GraffitiWall.jsx
//
// Pared grafiteada: al tocar la pistola 🔫 del menú, una pared descascarada
// (public/overlay/pared-v2.webp, con el "RIP / Cosita Sucia" ya incluido en la
// foto) se abre en círculo desde la pistola y una mano con un aerosol "pinta"
// justo debajo de "Cosita Sucia" el grafiti de "Paukiutt próximamente en tu
// ciudad".
//
// Cómo se logra: el grafiti es una imagen que se va descubriendo de izquierda
// a derecha (una máscara con borde suave, como el rocío del aerosol) y la mano
// recorre la imagen en zigzag al mismo ritmo, siempre justo en el borde de lo
// que ya está pintado. Todo con la Web Animations API: la mano y la máscara
// comparten duración y retraso, así que van sincronizadas. Las posiciones se
// miden en pantalla, por eso funciona igual con el celular de pie, acostado o
// en compu.

import { useEffect, useRef, useState } from 'react';
import { currentLang, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './GraffitiWall.css';

// Los archivos llevan "-v2" para que los navegadores (y el caché de Hostinger)
// no sigan mostrando la versión anterior con el mismo nombre.
const PROX = { src: '/overlay/proximamente-v2.webp', w: 1200, h: 632 };
const HAND = { src: '/overlay/mano.webp', w: 344, h: 687, nozzle: { x: 0.71, y: 0.07 } };

// Tiempos de la animación (ms), contados desde que la pared empieza a abrirse
const START = 1100;  // la pared ya se abrió y entra la mano
const ENTER = 550;   // la mano sube desde abajo
const SPRAY = 2300;  // pintar el grafiti
const EXIT = 650;    // la mano se va
const TOTAL = ENTER + SPRAY + EXIT;

// El borde suave de la máscara avanza de -20% a 120% del ancho del grafiti
// (ver .pk-wall__art en el CSS); la mano sigue ese mismo borde.
const FRONT_FROM = -0.2;
const FRONT_SPAN = 1.4;
const ZIGS = 5; // subidas y bajadas de la mano

const COPY = {
  es: { dialog: 'Pared grafiteada', close: 'Cerrar la pared', prox: 'Paukiutt: próximamente en tu ciudad' },
  en: { dialog: 'Graffiti wall', close: 'Close the wall', prox: 'Paukiutt: coming soon to your city' },
};

// Duración de la animación de salida (el CSS la lee como --out)
const OUT_MS = 550;

export default function GraffitiWall({ originRect, onClose }) {
  const dialogRef = useRef(null);
  const proxRef = useRef(null);
  const handRef = useRef(null);
  const [lang] = useState(currentLang);
  const copy = COPY[lang];

  // Con "reducir movimiento": la mano no sale y todo aparece con un fundido
  const [still] = useState(
    () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  // La pared se abre (y se cierra) en círculo desde la pistola
  const ox = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const oy = originRect ? originRect.top + originRect.height / 2 : window.innerHeight / 2;
  const radius = Math.hypot(
    Math.max(ox, window.innerWidth - ox),
    Math.max(oy, window.innerHeight - oy)
  );

  const [closing, requestClose] = useExitAnimation(onClose, OUT_MS + 60);

  // URL #wall + el botón "atrás" la cierra; foco de teclado dentro
  useHistoryLayer('wall', requestClose);
  useDialogFocus(dialogRef);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  // La mano pinta: se espera a que las imágenes estén listas, se miden y se
  // lanzan las animaciones.
  useEffect(() => {
    if (still) return undefined;
    const hand = handRef.current;
    const prox = proxRef.current;
    if (!hand || !prox) return undefined;

    let cancelled = false;
    let anims = [];

    function run() {
      if (cancelled) return;
      const P = prox.getBoundingClientRect();

      // El PNG de la mano termina en seco abajo (el antebrazo está cortado):
      // se agranda lo necesario para que, con la boquilla en lo más alto del
      // recorrido, el borde de abajo quede fuera de la pantalla.
      const vh = window.innerHeight;
      const yHighest = P.top + P.height * 0.1;
      const needH = (vh + 12 - yHighest) / (1 - HAND.nozzle.y);
      const curH = hand.getBoundingClientRect().height;
      if (needH > curH) hand.style.height = `${Math.round(Math.min(needH, vh * 0.92))}px`;

      const hr = hand.getBoundingClientRect();
      const nx = hr.width * HAND.nozzle.x;
      const ny = hr.height * HAND.nozzle.y;
      // la mano se acomoda con la boquilla del aerosol en el punto (x, y)
      const at = (x, y) => `translate(${Math.round(x - nx)}px, ${Math.round(y - ny)}px)`;
      const below = vh + hr.height;

      const frames = [];
      const push = (t, x, y, easing) => {
        frames.push({ offset: t / TOTAL, transform: at(x, y), easing: easing || 'linear' });
      };

      // 1) la mano sube desde abajo hasta el inicio del grafiti
      const sx = P.left + FRONT_FROM * P.width;
      push(0, sx, below, 'ease-out');
      // 2) pinta "próximamente en tu ciudad": el borde avanza parejo y la mano sube y baja
      const N = 50;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = P.left + (FRONT_FROM + FRONT_SPAN * u) * P.width;
        const y = P.top + P.height * (0.5 + 0.4 * Math.sin(u * ZIGS * Math.PI * 2));
        push(ENTER + SPRAY * u, x, y, 'linear');
      }
      // 3) se retira hacia abajo
      push(TOTAL, P.left + (FRONT_FROM + FRONT_SPAN) * P.width + 40, below, 'ease-in');

      anims.push(hand.animate(frames, { duration: TOTAL, delay: START, fill: 'both' }));

      // La máscara avanza al mismo ritmo que la mano
      anims.push(
        prox.animate(
          [
            { maskPosition: '100% 0%', WebkitMaskPosition: '100% 0%' },
            { maskPosition: '0% 0%', WebkitMaskPosition: '0% 0%' },
          ],
          { duration: SPRAY, delay: START + ENTER, easing: 'linear', fill: 'both' }
        )
      );
    }

    const imgs = [prox, hand];
    Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : null))).then(run);

    return () => {
      cancelled = true;
      anims.forEach((a) => a.cancel());
      anims = [];
    };
  }, [still]);

  return (
    <div
      ref={dialogRef}
      className={`pk-wall${closing ? ' is-closing' : ''}${still ? ' is-still' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={copy.dialog}
      style={{ '--ox': `${ox}px`, '--oy': `${oy}px`, '--r': `${radius}px`, '--out': `${OUT_MS}ms` }}
      onClick={requestClose}
    >
      {/* La pared (foto) con el grafiti encima, justo debajo de "Cosita Sucia" */}
      <div className="pk-wall__bg">
        <div className="pk-wall__plate">
          <img
            className="pk-wall__photo"
            src="/overlay/pared-v2.webp"
            width={1600}
            height={900}
            alt="R.I.P Cosita Sucia"
            decoding="async"
            draggable="false"
          />
          <img
            ref={proxRef}
            className="pk-wall__art pk-wall__art--prox"
            src={PROX.src}
            width={PROX.w}
            height={PROX.h}
            alt={copy.prox}
            decoding="async"
            draggable="false"
          />
        </div>
      </div>

      {/* La mano con el aerosol: se mueve con transform desde el JS */}
      <img
        ref={handRef}
        className="pk-wall__hand"
        src={HAND.src}
        width={HAND.w}
        height={HAND.h}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable="false"
      />

      <button type="button" className="pk-wall__close" onClick={requestClose} aria-label={copy.close}>
        ×
      </button>
    </div>
  );
}
