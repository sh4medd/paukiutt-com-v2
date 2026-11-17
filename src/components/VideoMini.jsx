// src/components/VideoMini.jsx
//
// Mini video (abajo a la izquierda del menú verde): un pedazo del set que se
// reproduce solo, en silencio y en loop, en cuanto se abre el menú. Al tocarlo
// se abre el set completo en YouTube en otra pestaña (la etiqueta "YouTube ↗"
// de la esquina lo avisa).
//
// El video sale de public/overlay/set-pirata.mp4 (480×270, sin audio, ~800 KB),
// comprimido con ffmpeg a partir del original de 1 minuto.

import { useEffect, useRef, useState } from 'react';
import { currentLang } from './overlayMotion.js';
import './VideoMini.css';

/* ------------------------------------------------------------------ */
/* CONFIG                                                              */
/* ------------------------------------------------------------------ */

const YOUTUBE_URL = 'https://www.youtube.com/watch?v=6zpLAbYcils';
const VIDEO_SRC = '/overlay/set-pirata.mp4';
const POSTER_SRC = '/overlay/set-pirata-poster.webp';

const TEXT = {
  es: { open: 'Ver el set completo en YouTube (se abre en otra pestaña)' },
  en: { open: 'Watch the full set on YouTube (opens in a new tab)' },
};

/* ------------------------------------------------------------------ */

// Flechita de "se abre afuera" para la etiqueta de YouTube
function ExternalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 16 16 8M9 8h7v7" />
    </svg>
  );
}

// paused: con una sección abierta encima (about / flyers / book me) el video
// no se ve, así que se pausa para ahorrar batería y sigue al volver.
export default function VideoMini({ paused = false }) {
  const [lang] = useState(currentLang);
  const videoRef = useRef(null);
  const t = TEXT[lang];

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return undefined;
    if (paused) {
      v.pause();
      return undefined;
    }
    // muted a mano: iOS solo deja reproducir solos los videos sin sonido
    v.defaultMuted = true;
    v.muted = true;
    function tryPlay() {
      const p = v.play();
      if (p) p.catch(() => {});
    }
    tryPlay();
    // Si el navegador no lo dejó arrancar solo (modo de bajo consumo del
    // iPhone), arranca con el primer toque en cualquier parte del menú.
    function onFirstTouch() {
      if (v.paused) tryPlay();
    }
    window.addEventListener('pointerdown', onFirstTouch, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch, { capture: true });
  }, [paused]);

  return (
    <a
      className="pk-video"
      href={YOUTUBE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.open}
    >
      <video
        ref={videoRef}
        width="480"
        height="270"
        poster={POSTER_SRC}
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
        preload="auto"
        aria-hidden="true"
      >
        <source src={VIDEO_SRC} type="video/mp4" />
      </video>
      <span className="pk-video__badge" aria-hidden="true">
        YouTube
        <ExternalIcon />
      </span>
    </a>
  );
}
