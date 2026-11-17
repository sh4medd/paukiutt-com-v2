// src/components/PressOverlay.jsx
import { useEffect, useRef, useState } from 'react';
import AboutMe from './AboutMe.jsx';
import BookMe from './BookMe.jsx';
import FlyersGallery from './FlyersGallery.jsx';
import GraffitiWall from './GraffitiWall.jsx';
import FloorScene, { FLOOR_IMAGES } from './FloorScene.jsx';
import VideoMini from './VideoMini.jsx';
import flyers from '../data/flyers.json';
import { canPrefetch, currentLang, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './PressOverlay.css';

/* ------------------------------------------------------------------ */
/* CONFIG                                                              */
/* ------------------------------------------------------------------ */

// Tamaño real (ancho) de cada foto; todas miden 600 de alto. Con width/height
// declarados el navegador sabe de antemano cuánto mide cada una — sin eso, en
// iPhone/Android las fotos arrancan con ancho 0 hasta que cargan y el
// carrusel se ve vacío o sin moverse.
const CAROUSEL_WIDTHS = [
  400, 400, 883, 894, 400, 480, 400, 400, 804, 400, 450, 400,
  800, 900, 800, 400, 400, 600, 900, 400, 400, 911, 800, 450,
  750, 750, 750, 900, 900, 750,
];
const CAROUSEL_H = 600;
const CAROUSEL_IMAGES = CAROUSEL_WIDTHS.map((w, i) => ({
  src: `/overlay/carousel/foto${i + 1}.webp`,
  w,
}));

// Duración de la animación de cierre (el CSS la lee como --out)
const OUT_MS = 650;

// Transición de entrada con el disco (cd.webp). El disco nace en el pescado,
// gira y crece hasta cubrir la pantalla (fase 1) y luego "nos metemos" por su
// agujero central (fase 2): el verde se revela por dentro del agujero.
// La imagen es un cuadrado centrado en el disco: el disco mide CD_DISC del
// ancho y el agujero CD_HOLE (radios, como fracción del ancho de la imagen).
const CD_W = 300;                // ancho base del disco (px) antes de escalar
const CD_DISC = 0.4954;          // radio del disco / ancho de la imagen
const CD_HOLE = 135 / 2260;      // radio del agujero / ancho de la imagen
const CD_GREEN = 1.06;           // el verde es un pelín más grande que el agujero (queda tapado por el plástico)
const IN_MS = 1600;              // duración total de la transición de entrada

/* ------------------------------------------------------------------ */

// El contenido solo existe mientras el overlay está abierto: así su estado
// (incluido "cerrando") se reinicia solo cada vez que se abre.
// initialSection: 'about' | 'flyers' para abrir directo esa sección (cuando
// la página se abre con un link como paukiutt.com/#flyers).
export default function PressOverlay({ open, origin, initialSection = null, onClose }) {
  if (!open) return null;
  return <PressContent origin={origin} initialSection={initialSection} onClose={onClose} />;
}

const MENU_COPY = {
  es: { dialog: 'Menú', close: 'Cerrar menú', about: 'About me', flyers: 'Flyers', book: 'Book me', wall: 'Pared grafiteada', floor: 'El suelo' },
  en: { dialog: 'Menu', close: 'Close menu', about: 'About me', flyers: 'Flyers', book: 'Book me', wall: 'Graffiti wall', floor: 'The floor' },
};

function PressContent({ origin, initialSection, onClose }) {
  const [lang] = useState(currentLang);
  const t = MENU_COPY[lang];
  const dialogRef = useRef(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aboutOrigin, setAboutOrigin] = useState(null);
  const [flyersOpen, setFlyersOpen] = useState(false);
  const [flyersOrigin, setFlyersOrigin] = useState(null);
  const [bookOpen, setBookOpen] = useState(false);
  const [bookOrigin, setBookOrigin] = useState(null);
  const [wallOpen, setWallOpen] = useState(false);
  const [wallOrigin, setWallOrigin] = useState(null);
  const [floorOpen, setFloorOpen] = useState(false);
  const [floorOrigin, setFloorOrigin] = useState(null);
  const tearRef = useRef(null);
  const bocaRef = useRef(null);
  const ojoRef = useRef(null);
  const bookRef = useRef(null);    // el disco
  const bookTagRef = useRef(null); // el letrero "Book me"
  const gunRef = useRef(null);

  // De dónde sale el verde (donde se tocó el pescado) y qué tan lejos está
  // la esquina más lejana: ese es el radio que cubre toda la pantalla.
  const ox = origin ? origin.x : window.innerWidth / 2;
  const oy = origin ? origin.y : window.innerHeight / 2;
  const radius = Math.hypot(
    Math.max(ox, window.innerWidth - ox),
    Math.max(oy, window.innerHeight - oy)
  );

  // Transición del disco: escala al terminar la fase 1 (cubre la esquina más
  // lejana) y al terminar la fase 2 (el agujero ya es más grande que la pantalla)
  const cdS1 = (radius * 1.03) / (CD_DISC * CD_W);
  const cdR1 = CD_GREEN * CD_HOLE * CD_W * cdS1;
  const cdR2 = radius * 1.05;
  const cdS2 = cdR2 / (CD_GREEN * CD_HOLE * CD_W);
  const [cdOn, setCdOn] = useState(
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  // Cerrar = el verde se encoge de regreso al pescado y luego se quita
  const [closing, requestClose] = useExitAnimation(onClose, OUT_MS + 120);

  // URL #menu + el botón "atrás" cierra el menú; foco de teclado dentro
  useHistoryLayer('menu', requestClose);
  useDialogFocus(dialogRef);

  // Hay una sección abierta encima (about / flyers / book me / la pared)
  const subOpen = aboutOpen || flyersOpen || bookOpen || wallOpen || floorOpen;

  // Abrir directo una sección (link paukiutt.com/#about o #flyers). Se hace
  // después de montar el menú para que el historial quede en orden:
  // #menu -> #about  ("atrás" cierra primero la sección y luego el menú).
  useEffect(() => {
    if (initialSection === 'about') setAboutOpen(true);
    else if (initialSection === 'flyers') setFlyersOpen(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Si se cierra a media transición, el disco se quita de inmediato
  useEffect(() => {
    if (closing) setCdOn(false);
  }, [closing]);

  // Respaldo: si el navegador no avisa que terminó la animación, se quita solo
  useEffect(() => {
    if (!cdOn) return undefined;
    const t = setTimeout(() => setCdOn(false), IN_MS + 400);
    return () => clearTimeout(t);
  }, [cdOn]);

  // Precarga lo que se abre al hacer click (foto del about me + miniaturas
  // de flyers) para que salga al instante. Espera a que termine la transición
  // del disco y a que el navegador esté desocupado, para no competir con la
  // animación ni con las fotos del carrusel. Con "ahorro de datos" o 2G no se
  // precarga nada: se descarga solo lo que se abre.
  useEffect(() => {
    if (!canPrefetch()) return undefined;
    let idleId = 0;
    const timer = setTimeout(() => {
      const run = () => {
        new Image().src = '/overlay/paukiu1.webp';
        // lo que usa la pared grafiteada (la pistola 🔫)
        ['pared-v2', 'mano', 'proximamente-v2'].forEach((name) => {
          new Image().src = `/overlay/${name}.webp`;
        });
        // lo que usa la escena del suelo (la lágrima 💧)
        FLOOR_IMAGES.forEach((src) => {
          new Image().src = src;
        });
        flyers.forEach((f) => {
          const img = new Image();
          img.src = `/flyers/thumbs/flyer${f.id}.webp`;
        });
      };
      if ('requestIdleCallback' in window) idleId = window.requestIdleCallback(run, { timeout: 2000 });
      else run();
    }, IN_MS);
    return () => {
      clearTimeout(timer);
      if (idleId && 'cancelIdleCallback' in window) window.cancelIdleCallback(idleId);
    };
  }, []);

  // Esc cierra el overlay. Las secciones de encima manejan su propio Esc
  // (cierran primero ellas y el overlay se queda abierto).
  useEffect(() => {
    function onKey(e) {
      if (e.key !== 'Escape' || subOpen) return;
      requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [subOpen, requestClose]);

  function openAbout() {
    if (closing) return;
    // Desde dónde "sale" todo: el centro de la boca
    setAboutOrigin(bocaRef.current ? bocaRef.current.getBoundingClientRect() : null);
    setAboutOpen(true);
  }

  function openFlyers() {
    if (closing) return;
    // Desde dónde "salen" los flyers: el centro del ojo
    setFlyersOrigin(ojoRef.current ? ojoRef.current.getBoundingClientRect() : null);
    setFlyersOpen(true);
  }

  // El formulario sale de lo que se tocó: el disco o el letrero "Book me"
  function openBook(fromRef) {
    if (closing) return;
    setBookOrigin(fromRef.current ? fromRef.current.getBoundingClientRect() : null);
    setBookOpen(true);
  }

  function openFloor() {
    if (closing) return;
    // La escena del suelo se abre desde la lágrima
    setFloorOrigin(tearRef.current ? tearRef.current.getBoundingClientRect() : null);
    setFloorOpen(true);
  }

  function openWall() {
    if (closing) return;
    // La pared se abre desde la pistola
    setWallOrigin(gunRef.current ? gunRef.current.getBoundingClientRect() : null);
    setWallOpen(true);
  }

  return (
    <>
    <div
      ref={dialogRef}
      className={`pk-press${closing ? ' is-closing' : ''}${subOpen ? ' has-submodal' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t.dialog}
      style={{
        ...backdropStyle,
        '--ox': `${ox}px`,
        '--oy': `${oy}px`,
        '--r': `${radius}px`,
        '--out': `${OUT_MS}ms`,
        '--in-total': `${IN_MS}ms`,
        '--in-delay': `${IN_MS / 2}ms`,
        '--cd-r1': `${cdR1}px`,
        '--cd-r2': `${cdR2}px`,
      }}
    >
      {/* Fondo de pasto (ver PressOverlay.css) */}
      <div className="pk-press__grass" aria-hidden="true" />

      {/* Con una sección abierta encima, lo de atrás queda inerte (Tab no se
          escapa a estos botones). display: contents = no cambia el layout. */}
      <div style={{ display: 'contents' }} inert={subOpen}>
      <button
        type="button"
        className="pk-press__close"
        onClick={requestClose}
        aria-label={t.close}
      >
        ×
      </button>

      {/* Collage: cada pieza se acomoda con posiciones relativas al espacio que
          queda arriba del carrusel (ver PressOverlay.css). Las imágenes que se
          tocan van con prioridad alta: compiten con las 30 fotos del carrusel,
          que van con prioridad baja. */}
      <div className="pk-press__stage">
        {/* El disco abre Book me (gira; en celular se sale un poco por la derecha) */}
        <button
          type="button"
          ref={bookRef}
          className="pk-press__btn pk-press__disco"
          onClick={() => openBook(bookRef)}
          aria-label={t.book}
        >
          <img
            src="/overlay/disco.webp"
            alt=""
            className="pk-disco"
            width="1260"
            height="1260"
            fetchPriority="high"
            decoding="async"
            draggable="false"
          />
        </button>

        {/* El letrero "Book me" también abre el formulario */}
        <button
          type="button"
          ref={bookTagRef}
          className="pk-press__btn pk-tag pk-press__book"
          onClick={() => openBook(bookTagRef)}
        >
          <span>Book me</span>
        </button>

        {/* La pistola abre la pared grafiteada */}
        <button
          type="button"
          ref={gunRef}
          className="pk-press__btn pk-press__gun"
          onClick={openWall}
          aria-label={t.wall}
        >
          <span aria-hidden="true">🔫</span>
        </button>

        <button
          type="button"
          ref={ojoRef}
          className="pk-press__btn pk-press__corner pk-press__eye"
          onClick={openFlyers}
          aria-label={t.flyers}
        >
          <img
            src="/overlay/ojo.webp"
            alt=""
            width="525"
            height="525"
            fetchPriority="high"
            decoding="async"
            draggable="false"
          />
        </button>

        {/* La lágrima 💧 abre la escena del suelo */}
        <button
          type="button"
          ref={tearRef}
          className="pk-press__btn pk-press__tear"
          onClick={openFloor}
          aria-label={t.floor}
        >
          <span className="pk-press__drop" aria-hidden="true">💧</span>
        </button>

        <button
          type="button"
          ref={bocaRef}
          className="pk-press__btn pk-press__corner pk-press__lips"
          onClick={openAbout}
          aria-label={t.about}
        >
          <img
            src="/overlay/boca.webp"
            alt=""
            width="600"
            height="600"
            fetchPriority="high"
            decoding="async"
            draggable="false"
          />
        </button>

        {/* Mini video del set (lleva a YouTube) */}
        <div className="pk-press__video">
          <VideoMini paused={subOpen} />
        </div>

        {/* Kaomojis decorativos (los lectores de pantalla los saltan) */}
        <p className="pk-press__kaomoji" aria-hidden="true">
          ᡕᠵデᡁ᠊╾━ ᡕᠵデᡁ᠊╾━ ᡕᠵデᡁ᠊╾━
        </p>
      </div>

      <div className="pk-press__carousel" aria-hidden="true">
        <div className="pk-carousel-track" style={carouselTrackStyle}>
          {[...CAROUSEL_IMAGES, ...CAROUSEL_IMAGES].map((img, i) => (
            <img
              key={i}
              src={img.src}
              width={img.w}
              height={CAROUSEL_H}
              alt=""
              style={carouselImgStyle}
              fetchPriority="low"
              decoding="async"
              draggable="false"
            />
          ))}
        </div>
      </div>
      </div>

      {aboutOpen && (
        <AboutMe originRect={aboutOrigin} onClose={() => setAboutOpen(false)} />
      )}

      {bookOpen && (
        <BookMe originRect={bookOrigin} onClose={() => setBookOpen(false)} />
      )}

      {flyersOpen && (
        <FlyersGallery originRect={flyersOrigin} onClose={() => setFlyersOpen(false)} />
      )}

      {wallOpen && (
        <GraffitiWall originRect={wallOrigin} onClose={() => setWallOpen(false)} />
      )}

      {floorOpen && (
        <FloorScene originRect={floorOrigin} onClose={() => setFloorOpen(false)} />
      )}
    </div>

    {cdOn && (
      <div
        className="pk-cd"
        style={{
          left: ox,
          top: oy,
          '--in-total': `${IN_MS}ms`,
          '--cd-s1': cdS1,
          '--cd-s2': cdS2,
        }}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setCdOn(false);
        }}
        aria-hidden="true"
      >
        <img
          src="/overlay/cd.webp"
          alt=""
          width={CD_W}
          height={CD_W}
          style={{ left: -CD_W / 2, top: -CD_W / 2 }}
          draggable="false"
        />
      </div>
    )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* estilos                                                             */
/* Las animaciones viven en PressOverlay.css; los @keyframes globales  */
/* (pk-spin, pk-marquee) en el <style is:global> de index.astro.       */
/* ------------------------------------------------------------------ */

const backdropStyle = {
  position: 'fixed',
  inset: 0,
  background: '#4f8a2b', // color del pasto mientras carga la imagen
  zIndex: 1000,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};

// El pasto, la × de cerrar, el collage (posición y tamaño de cada pieza) y el
// alto del carrusel viven en PressOverlay.css: dependen del alto real de la
// pantalla (dvh), de la muesca del iPhone (safe-area) y de la orientación.

const carouselTrackStyle = {
  display: 'flex',
  height: '100%',
  width: 'max-content',
  animation: 'pk-marquee 50s linear infinite',
  willChange: 'transform',
};

const carouselImgStyle = {
  height: '100%',
  width: 'auto',
  objectFit: 'cover',
  display: 'block',
  flexShrink: 0,
};
