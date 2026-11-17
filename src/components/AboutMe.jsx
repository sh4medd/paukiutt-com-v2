// src/components/AboutMe.jsx
//
// "About me": al hacer click en la boca, el fondo se expande desde la boca,
// la foto sale disparada de ahí y el texto aparece palabra por palabra.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { currentLang, layoutCenter, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './AboutMe.css';

const PHOTO = { src: '/overlay/paukiu1.webp', w: 1083, h: 1600 };

// Textos por idioma. El idioma lo elige la persona en la pantalla inicial
// (ESP / ENG) y queda guardado en <html lang="...">.
const COPY = {
  es: {
    text:
      'Paulina Ramírez, aka Paukiutt, es artista y DJ de práctica multidisciplinaria, con raíces en Cuautitlán, Estado de México. Su sonido mezcla club latino, guaracha, tribal, reggaetón, phonk, electrónica, techno y EDM en una identidad sonora arraigada en lo latino/mexa. Sus presentaciones en vivo fusionan moda, maquillaje y performance en una sola experiencia inmersiva, impulsada por una presencia escénica explosiva que convierte cada set en un RITUAL compartido con el público.',
    caption: 'Parte de la escena nocturna y moda alternativa de la Ciudad de México.',
    alt: 'Paukiutt mezclando en un controlador de DJ',
    dialog: 'Sobre mí',
    close: 'Cerrar sobre mí',
  },
  en: {
    text:
      'Paulina Ramírez, aka Paukiutt, is a multidisciplinary artist and DJ rooted in Cuautitlán, Estado de México. Their sound blends Latin club, guaracha, tribal, reggaeton, phonk, electronic, techno and EDM into a sonic identity grounded in Latin/Mexa culture. Their live performances fuse fashion, makeup and performance into a single immersive experience, driven by an explosive stage presence that turns every set into a RITUAL shared with the audience.',
    caption: "Part of Mexico City's alternative nightlife and fashion scene.",
    alt: 'Paukiutt mixing on a DJ controller',
    dialog: 'About me',
    close: 'Close about me',
  },
};

// Duración de la animación de salida (el CSS la lee como --out)
const OUT_MS = 600;

export default function AboutMe({ originRect, onClose }) {
  const photoRef = useRef(null);
  const dialogRef = useRef(null);

  // El idioma ya no cambia mientras el panel está abierto, así que basta
  // leerlo al montar.
  const [lang] = useState(currentLang);
  const copy = COPY[lang];
  const words = useMemo(() => copy.text.split(' '), [copy]);

  // Centro de la boca (de ahí sale todo) y qué tan lejos está la esquina más
  // lejana: ese es el radio que necesita el círculo verde para cubrir la pantalla.
  const ox = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const oy = originRect ? originRect.top + originRect.height / 2 : window.innerHeight / 3;
  const radius = Math.hypot(
    Math.max(ox, window.innerWidth - ox),
    Math.max(oy, window.innerHeight - oy)
  );

  // La foto sale de la boca (al abrir) y regresa a ella (al cerrar): medimos
  // dónde está ahora y le damos el desplazamiento hasta la boca.
  function setOffsets() {
    const el = photoRef.current;
    if (!el) return;
    const c = layoutCenter(el);
    el.style.setProperty('--dx', `${ox - c.x}px`);
    el.style.setProperty('--dy', `${oy - c.y}px`);
  }

  useLayoutEffect(setOffsets, [ox, oy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cerrar = todo se "succiona" de regreso a la boca y luego se quita el panel
  const [closing, requestClose] = useExitAnimation(onClose, OUT_MS + 60, setOffsets);

  // URL #about + el botón "atrás" lo cierra; foco de teclado dentro
  useHistoryLayer('about', requestClose);
  useDialogFocus(dialogRef);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  return (
    <div
      ref={dialogRef}
      className={`pk-about${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={copy.dialog}
      style={{ '--ox': `${ox}px`, '--oy': `${oy}px`, '--r': `${radius}px`, '--out': `${OUT_MS}ms` }}
    >
      <div className="pk-about__bg" />

      <div className="pk-about__scroll">
        <div className="pk-about__layout">
          {/* la concha va detrás del texto, al 20% de opacidad */}
          <div className="pk-about__shell" aria-hidden="true">
            <img src="/overlay/concha.webp" alt="" width="1034" height="970" decoding="async" draggable="false" />
          </div>

          <img
            ref={photoRef}
            className="pk-about__photo"
            src={PHOTO.src}
            width={PHOTO.w}
            height={PHOTO.h}
            alt={copy.alt}
            decoding="async"
            draggable="false"
          />

          <p className="pk-about__text">
            {words.map((word, i) => (
              <span key={i}>
                {i > 0 && ' '}
                <span className="pk-about__word" style={{ '--w': i }}>
                  {word}
                </span>
              </span>
            ))}
          </p>

          <p className="pk-about__caption" style={{ '--n': words.length }}>
            {copy.caption}
          </p>
        </div>
      </div>

      <button type="button" className="pk-about__close" onClick={requestClose} aria-label={copy.close}>
        ×
      </button>
    </div>
  );
}
