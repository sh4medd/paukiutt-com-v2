// src/components/CanScene.jsx
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { takeInitialDeepLink } from './history.js';
import { canPrefetch, suppressGhostClick } from './overlayMotion.js';
import './CanScene.css';

// Los overlays (menú verde, about, flyers, book me) se cargan aparte, cuando
// hacen falta: así el JavaScript inicial de la página es más ligero y el
// navegador no tiene que procesarlos mientras arranca WebGL. Se precargan en
// segundo plano en cuanto la página ya está lista (ver prefetchOverlays).
const loadPressOverlay = () => import('./PressOverlay.jsx');
const loadBookMe = () => import('./BookMe.jsx');
const PressOverlay = lazy(loadPressOverlay);
const BookMe = lazy(loadBookMe);

function prefetchOverlays() {
  loadPressOverlay().catch(() => {});
  loadBookMe().catch(() => {});
  // el fondo de pasto del menú (sin "ahorro de datos" ni 2G)
  if (canPrefetch()) new Image().src = '/overlay/pasto.webp';
}

// Ejecuta fn cuando el navegador esté desocupado (o en 1.5 s como máximo)
function whenIdle(fn) {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 600);
  return () => clearTimeout(id);
}

/* ------------------------------------------------------------------ */
/* CONFIG                                                              */
/* ------------------------------------------------------------------ */

const MODEL_URL = '/models/can.glb';
const OPEN_SOUND_URL = '/soda.mp3'; // sonido al abrir la lata (public/soda.mp3)
const OPEN_CLIP_NAME = 'Action';
const AUTO_ROTATE_SPEED = 1.2;

// Animaciones de la lata
const INTRO_MS = 1200;   // entrada: la lata aparece con fundido, cuando eliges idioma
const BOB_PERIOD_MS = 3400; // flotación suave en reposo
const BOB_AMOUNT = 0.012;   // altura de la flotación (fracción del tamaño de la lata)
const PULSE_MS = 650;    // "rebote" al abrir la lata

// Toque vs arrastre: un dedo se mueve más que un mouse al tocar, así que con
// el dedo se tolera más movimiento antes de considerarlo "girar la lata".
const TAP_SLOP = { mouse: 6, touch: 12 };
const TAP_MAX_MS = 450;
// Los íconos (pescado, redes) son chicos para un dedo: si el toque cae justo
// al lado, se busca el ícono más cercano dentro de este radio (px).
const TOUCH_HIT_RADIUS = 18;

// Nombres reales confirmados directamente de tu can.glb (no hace falta
// renombrar nada en Blender). "Circle.005" son las estrellitas de fondo
// (malla combinada) y no es un icono, por eso no aparece aquí.
// OJO: Three.js le quita los puntos a los nombres al cargar el .glb
// ("Circle.006" en Blender llega aquí como "Circle006"). Por eso las
// llaves van sin punto.
const LINKS = {
  soundcloud: 'https://soundcloud.com/paukiutt',
  instagram: 'https://www.instagram.com/paukiutt/',
  tiktok: 'https://www.tiktok.com/@paukiutt',
  youtube: 'https://www.youtube.com/@Paukiutt',
};

const ICON_ACTIONS = {
  Circle006: { type: 'link', url: LINKS.soundcloud }, // SoundCloud
  Plane001:  { type: 'gallery' },                     // pescado dorado -> abre el overlay
  Cube003:   { type: 'link', url: LINKS.instagram },  // Instagram
  Cube004:   { type: 'link', url: LINKS.tiktok },     // TikTok
  Cube005:   { type: 'link', url: LINKS.youtube },    // YouTube
};

// "Circle005" son las estrellitas de fondo: no cuentan como "tocar la lata"
const BACKGROUND_MESHES = new Set(['Circle005']);

// Textos de los controles de teclado
const UI_COPY = {
  es: {
    keyboard: 'Controles',
    openCan: 'Abrir la lata',
    hintTap: 'Toca la lata',
    hintClick: 'Haz click en la lata',
    menu: 'Menú: about me, flyers y book me',
    newTab: '(se abre en otra pestaña)',
  },
  en: {
    keyboard: 'Controls',
    openCan: 'Open the can',
    hintTap: 'Tap the can',
    hintClick: 'Click the can',
    menu: 'Menu: about me, flyers and book me',
    newTab: '(opens in a new tab)',
  },
};

// Flechita del letrero que apunta hacia la lata
function ArrowDown() {
  return (
    <svg className="pk-hint__arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 4v14M5.5 12 12 18.5 18.5 12" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */

export default function CanScene() {
  const containerRef = useRef(null);
  const overlayOpenRef = useRef(false);
  const loopSyncRef = useRef(null);   // reanuda/pausa el loop de render
  const openCanRef = useRef(null);    // abre la lata (para el control de teclado)
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryOrigin, setGalleryOrigin] = useState(null); // de dónde sale el verde
  const [initialSection, setInitialSection] = useState(null); // about / flyers al abrir con link
  const [bookOpen, setBookOpen] = useState(false); // Book me directo (link paukiutt.com/#book)
  const [bookOrigin, setBookOrigin] = useState(null);
  const [lang, setLang] = useState('es');
  const [canOpened, setCanOpened] = useState(false);
  // El letrero y el aura se desvanecen al abrir la lata y después se quitan del DOM
  const [hintGone, setHintGone] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadError, setLoadError] = useState(null);

  const ui = UI_COPY[lang];
  // Celular/tablet: "Toca"; con mouse: "Haz click". El letrero solo existe en
  // el navegador (sale cuando la lata ya cargó), así que window siempre está.
  const isTouch = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;

  // Con el overlay verde o Book me encima, la lata no se ve: el loop de
  // render se detiene por completo (cero trabajo de CPU/GPU) y se reanuda al
  // cerrar.
  useEffect(() => {
    overlayOpenRef.current = galleryOpen || bookOpen;
    if (loopSyncRef.current) loopSyncRef.current();
  }, [galleryOpen, bookOpen]);

  // Abre el menú verde (el que normalmente abre el pescado dorado)
  const openMenu = useCallback((origin, section = null) => {
    setGalleryOrigin(origin);
    setInitialSection(section);
    setGalleryOpen(true);
  }, []);

  const openBook = useCallback((rect) => {
    setBookOrigin(rect);
    setBookOpen(true);
  }, []);

  // Al elegir idioma: se guarda para los textos, se precargan los overlays en
  // segundo plano y, si la página se abrió con un link a una sección
  // (paukiutt.com/#flyers), se abre esa sección.
  useEffect(() => {
    let cancelIdle = null;
    let deepLinkTimer = 0;
    function onLang(e) {
      setLang(e.detail === 'en' ? 'en' : 'es');
      cancelIdle = whenIdle(prefetchOverlays);
      const section = takeInitialDeepLink();
      if (!section) return;
      // un instante para que termine el fundido del selector de idioma
      deepLinkTimer = setTimeout(() => {
        if (section === 'book') openBook(null);
        else openMenu(null, section === 'menu' ? null : section);
      }, 450);
    }
    window.addEventListener('paukiutt:lang', onLang, { once: true });
    return () => {
      window.removeEventListener('paukiutt:lang', onLang);
      if (cancelIdle) cancelIdle();
      clearTimeout(deepLinkTimer);
    };
  }, [openMenu, openBook]);

  useEffect(() => {
    // La escena 3D (WebGL, decodificar el modelo...) es lo que más trabaja al
    // cargar. Para que el video de carga se vea fluido, espera a que el
    // preloader (index.astro) avise con 'paukiutt:go' que el video ya está
    // visible. Si ese aviso ya pasó, arranca de inmediato.
    let teardown = null;
    let cancelled = false;
    function start() {
      if (cancelled) return;
      teardown = setupScene();
    }
    if (window.__pkGo) start();
    else window.addEventListener('paukiutt:go', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('paukiutt:go', start);
      if (teardown) teardown();
    };

    function setupScene() {
    const container = containerRef.current;
    if (!container) return null;

    let disposed = false;
    let width = container.clientWidth;
    let height = container.clientHeight;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0); // transparente: se ve el fondo CSS de la página
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    // La lata entra con fundido: el canvas empieza invisible y se revela
    // cuando se elige idioma (ver updateCanMotion).
    renderer.domElement.style.opacity = '0';

    // Mapa de reflejos: se genera una vez y la escena temporal se libera de
    // inmediato (sus geometrías y materiales ya no hacen falta).
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTexture = pmremGenerator.fromScene(envScene, 0.04).texture;
    scene.environment = envTexture;
    if (typeof envScene.dispose === 'function') {
      envScene.dispose();
    } else {
      envScene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose?.();
      });
    }
    pmremGenerator.dispose();

    // "Reducir movimiento" del sistema: sin giro automático, flotación ni rebote
    const reducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const fillLight = new THREE.DirectionalLight(0xffffff, 1.2);
    fillLight.position.set(2, 3, 2);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.3, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });

    // Decoder de Draco servido desde el propio sitio (public/draco/) en vez
    // de un CDN externo: un salto de red menos, y sigue funcionando si
    // gstatic.com estuviera bloqueado o caído.
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');

    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    let mixer = null;
    let openAction = null;
    let isOpen = false;
    let isAnimating = false;
    let clickableIcons = []; // [{ object3D, action }]
    let iconMeshes = [];     // precalculado, para no mapear en cada evento
    // Sonido de lata al abrirla. Se precarga desde ya para que suene al
    // instante; el click es un gesto del usuario, así que el navegador lo deja
    // sonar.
    const openSound = new Audio(OPEN_SOUND_URL);
    openSound.preload = 'auto';

    let canRoot = null;
    let bodyMeshes = []; // mallas de la lata sin las estrellitas de fondo

    // Estado de las animaciones de la lata
    let introStart = -1;   // -1 = esperando a que se elija idioma
    let pulseStart = -1;
    let bobAmp = 0;
    const baseCenter = new THREE.Vector3(); // centro de la lata (para escalar desde ahí)
    const basePos = new THREE.Vector3();
    let baseRotY = 0;

    function fitCameraToObject(object, paddingFactor = 1.6) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      baseCenter.copy(center);
      bobAmp = reducedMotion ? 0 : maxDim * BOB_AMOUNT;
      const fovRad = (camera.fov * Math.PI) / 180;

      let distance = (maxDim / 2) / Math.tan(fovRad / 2);

      const horizontalFov = 2 * Math.atan(Math.tan(fovRad / 2) * camera.aspect);
      const distanceForWidth = (maxDim / 2) / Math.tan(horizontalFov / 2);

      distance = Math.max(distance, distanceForWidth) * paddingFactor;

      const direction = new THREE.Vector3(0, 0.35, 1).normalize();
      camera.position.copy(center).addScaledVector(direction, distance);
      camera.near = distance / 100;
      camera.far = distance * 100;
      camera.updateProjectionMatrix();

      controls.target.copy(center);
      controls.minDistance = distance * 0.55;
      controls.maxDistance = distance * 2.2;
      controls.update();
    }

    // Avisa al preloader global (definido en index.astro) que ya puede
    // ocultarse. Se espera un frame para garantizar que la lata ya se
    // pintó al menos una vez antes de revelar la página.
    function signalReady() {
      requestAnimationFrame(() => {
        window.__pkState = 'ready';
        window.dispatchEvent(new Event('paukiutt:ready'));
      });
    }

    gltfLoader.load(
      MODEL_URL,
      (gltf) => {
        if (disposed) return;

        canRoot = gltf.scene;
        scene.add(canRoot);
        fitCameraToObject(canRoot);
        basePos.copy(canRoot.position);
        baseRotY = canRoot.rotation.y;

        // El modelo ya se decodificó: los workers de Draco ya no hacen falta
        dracoLoader.dispose();

        if (gltf.animations?.length) {
          mixer = new THREE.AnimationMixer(canRoot);
          const clip =
            gltf.animations.find((c) => c.name === OPEN_CLIP_NAME) || gltf.animations[0];

          if (clip.name !== OPEN_CLIP_NAME) {
            console.warn(
              `No se encontró el clip "${OPEN_CLIP_NAME}", usando "${clip.name}" en su lugar.`
            );
          }

          openAction = mixer.clipAction(clip);
          openAction.clampWhenFinished = true;
          openAction.loop = THREE.LoopOnce;
          mixer.addEventListener('finished', () => { isAnimating = false; });
        } else {
          console.warn('Este .glb no trae animaciones.');
        }

        canRoot.traverse((child) => {
          if (!child.isMesh) return;
          if (ICON_ACTIONS[child.name]) {
            clickableIcons.push({ object3D: child, action: ICON_ACTIONS[child.name] });
          }
          if (!BACKGROUND_MESHES.has(child.name)) bodyMeshes.push(child);
        });
        iconMeshes = clickableIcons.map((i) => i.object3D);

        if (clickableIcons.length === 0) {
          console.warn(
            'Ningún objeto del modelo coincide con ICON_ACTIONS: revisa los nombres de las ' +
            'mallas en el .glb y ajusta las llaves de ICON_ACTIONS.'
          );
        }

        setLoadingProgress(100);
        signalReady();
      },
      (xhr) => {
        if (disposed) return;
        if (xhr.total) setLoadingProgress(Math.round((xhr.loaded / xhr.total) * 100));
      },
      (err) => {
        if (disposed) return;
        console.error('Error cargando el modelo:', err);
        setLoadError('No se pudo cargar el modelo 3D.');
        // Si falla, igual hay que quitar el preloader — si no, se queda
        // "Cargando..." para siempre y la página parece rota de verdad.
        window.__pkState = 'error';
        window.dispatchEvent(new Event('paukiutt:error'));
      }
    );

    /* ---------------- interacción: click vs arrastre ---------------- */

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    // Dedos/mouse apretados ahora mismo. Un pellizco (dos dedos) nunca cuenta
    // como toque, aunque se suelte rápido.
    const activePointers = new Map();
    let tapCandidate = null; // { id, x, y, time, type } del primer dedo

    function toNDC(x, y) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((x - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((y - rect.top) / rect.height) * 2 + 1;
    }

    function hitAt(x, y, meshes) {
      toNDC(x, y);
      raycaster.setFromCamera(pointerNDC, camera);
      return raycaster.intersectObjects(meshes, false)[0] || null;
    }

    // Primero el punto exacto; con el dedo, si no hay nada, se prueba un
    // anillo alrededor (8 puntos) para perdonar toques que caen al lado.
    function pickAt(x, y, meshes, isTouch) {
      if (!meshes.length) return null;
      const direct = hitAt(x, y, meshes);
      if (direct || !isTouch) return direct;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const hit = hitAt(x + Math.cos(a) * TOUCH_HIT_RADIUS, y + Math.sin(a) * TOUCH_HIT_RADIUS, meshes);
        if (hit) return hit;
      }
      return null;
    }

    function openCanOnce() {
      if (isOpen || !openAction) return;
      isOpen = true;
      isAnimating = true;
      try {
        openSound.currentTime = 0;
        const played = openSound.play();
        if (played && played.catch) played.catch(() => {});
      } catch (_) {
        /* sin sonido no pasa nada */
      }
      controls.autoRotate = false;
      pulseStart = reducedMotion ? -1 : performance.now();
      openAction.reset();
      openAction.timeScale = 1;
      openAction.play();
      setCanOpened(true);
    }
    openCanRef.current = openCanOnce;

    function onPointerDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      activePointers.set(event.pointerId, true);
      tapCandidate =
        activePointers.size === 1
          ? {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              time: performance.now(),
              type: event.pointerType,
            }
          : null; // segundo dedo: es un pellizco, no un toque
    }

    function onPointerCancel(event) {
      // el navegador se quedó con el gesto (scroll, zoom del sistema...)
      activePointers.delete(event.pointerId);
      tapCandidate = null;
    }

    function onPointerUp(event) {
      activePointers.delete(event.pointerId);
      const tap = tapCandidate;
      if (!tap || tap.id !== event.pointerId || !canRoot) return;
      tapCandidate = null;
      const slop = tap.type === 'mouse' ? TAP_SLOP.mouse : TAP_SLOP.touch;
      const movedFar = Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > slop;
      const tookLong = performance.now() - tap.time > TAP_MAX_MS;
      if (movedFar || tookLong) return;

      // Se apunta donde empezó el toque (el dedo puede resbalar un poco al soltar)
      const isTouch = tap.type !== 'mouse';

      if (isOpen && !isAnimating) {
        const iconHit = pickAt(tap.x, tap.y, iconMeshes, isTouch);
        const match = iconHit && clickableIcons.find((i) => i.object3D === iconHit.object);
        if (!match) return;
        if (match.action.type === 'link') {
          window.open(match.action.url, '_blank', 'noopener');
        } else if (match.action.type === 'gallery') {
          // El menú verde aparece justo debajo del dedo: el click que el
          // teléfono manda después del toque no debe "tocar" lo que salió.
          suppressGhostClick(event.clientX, event.clientY);
          openMenu({ x: tap.x, y: tap.y });
        }
        return;
      }

      if (!isOpen && pickAt(tap.x, tap.y, bodyMeshes, isTouch)) openCanOnce();
    }

    // Cursor de "manita" sobre la lata / los íconos. Se calcula como máximo una
    // vez por frame (un mouse gamer manda cientos de eventos por segundo) y no
    // mientras se arrastra para girar la lata.
    let hoverEvent = null;
    let hoverFrame = 0;
    function updateHover() {
      hoverFrame = 0;
      const event = hoverEvent;
      if (!event || !canRoot || disposed) return;
      const targets = isOpen && !isAnimating ? iconMeshes : (!isOpen ? bodyMeshes : []);
      const hit = pickAt(event.clientX, event.clientY, targets, false);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
    }
    function onPointerMove(event) {
      // solo con mouse: en el celular no hay cursor y así no se calcula nada
      // mientras se arrastra con el dedo
      if (!canRoot || event.pointerType !== 'mouse' || event.buttons) return;
      hoverEvent = event;
      if (!hoverFrame) hoverFrame = requestAnimationFrame(updateHover);
    }

    // Sin menú de "mantener presionado" (guardar imagen) ni selección en iOS
    const canvasStyle = renderer.domElement.style;
    canvasStyle.setProperty('-webkit-touch-callout', 'none');
    canvasStyle.setProperty('-webkit-user-select', 'none');
    canvasStyle.userSelect = 'none';
    canvasStyle.display = 'block'; // sin el espacio fantasma de los elementos inline

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    /* ---------------- loop + resize ---------------- */

    // Reloj de las animaciones (THREE.Clock está obsoleto desde three r183)
    const timer = new THREE.Timer();

    // Entrada (fundido) + flotación en reposo + rebote al abrir.
    // La entrada espera a que se quite el selector de idioma (<main inert>);
    // si no hay selector, arranca sola. Así nunca se queda invisible.
    function updateCanMotion() {
      if (!canRoot) return;
      const now = performance.now();
      if (introStart < 0 && !container.closest('[inert]')) {
        introStart = now;
        // fundido de entrada (el preloader blanco se desvanece al mismo tiempo)
        const el = renderer.domElement;
        el.style.transition = `opacity ${INTRO_MS}ms ease 150ms`;
        el.style.opacity = '1';
      }

      let float = 0;
      if (introStart >= 0) {
        const t = Math.min(1, (now - introStart) / INTRO_MS);
        // la flotación entra poco a poco después del fundido
        float = Math.sin((now / BOB_PERIOD_MS) * Math.PI * 2) * bobAmp * t * t;
      }

      // rebote tipo "squash & stretch" al abrir la lata
      let sx = 1;
      let sy = 1;
      if (pulseStart >= 0) {
        const p = (now - pulseStart) / PULSE_MS;
        if (p >= 1) {
          pulseStart = -1;
        } else {
          const w = Math.sin(p * Math.PI * 2.5) * (1 - p);
          sx = 1 - 0.05 * w;
          sy = 1 + 0.1 * w;
        }
      }

      canRoot.scale.set(sx, sy, sx);
      canRoot.rotation.y = baseRotY;
      // el centro de la lata se mantiene fijo al aplastarse y estirarse
      canRoot.position.set(
        basePos.x + baseCenter.x * (1 - sx),
        basePos.y + baseCenter.y * (1 - sy) + float,
        basePos.z + baseCenter.z * (1 - sx)
      );
    }
    // Loop de render. Se DETIENE por completo (sin requestAnimationFrame) cuando
    // un overlay tapa la lata o la pestaña está en segundo plano, y se
    // reanuda solo al volver: cero trabajo de CPU/GPU mientras no se ve.
    let frameId = 0;
    let running = false;

    function animate(timestamp) {
      frameId = requestAnimationFrame(animate);
      timer.update(timestamp);
      const delta = timer.getDelta();
      if (mixer) mixer.update(delta);
      updateCanMotion();
      controls.update();
      renderer.render(scene, camera);
    }

    function startLoop() {
      if (running || disposed) return;
      running = true;
      timer.update(); // descarta el tiempo que estuvo en pausa (sin saltos)
      frameId = requestAnimationFrame(animate);
    }

    function stopLoop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(frameId);
    }

    function syncLoop() {
      if (overlayOpenRef.current || document.hidden) stopLoop();
      else startLoop();
    }

    loopSyncRef.current = syncLoop;
    document.addEventListener('visibilitychange', syncLoop);
    syncLoop();

    const resizeObserver = new ResizeObserver(() => {
      width = container.clientWidth;
      height = container.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    /* ---------------- cleanup al desmontar ---------------- */

    function disposeObject3D(root) {
      root.traverse((child) => {
        if (!child.isMesh) return;
        child.geometry?.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((mat) => {
          if (!mat) return;
          Object.values(mat).forEach((value) => {
            if (value && value.isTexture) value.dispose();
          });
          mat.dispose();
        });
      });
    }

    return () => {
      disposed = true;
      openSound.pause();
      stopLoop();
      cancelAnimationFrame(hoverFrame);
      loopSyncRef.current = null;
      openCanRef.current = null;
      document.removeEventListener('visibilitychange', syncLoop);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      if (canRoot) disposeObject3D(canRoot);
      controls.dispose();
      timer.dispose();
      envTexture.dispose();
      dracoLoader.dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
    };
    }
  }, [openMenu]);

  // Quita el letrero y el aura del DOM cuando termina su fade. Al abrir la lata se
  // precarga el menú verde (lo siguiente que la persona va a tocar).
  useEffect(() => {
    if (!canOpened) return undefined;
    loadPressOverlay().catch(() => {});
    const t = setTimeout(() => setHintGone(true), 500);
    return () => clearTimeout(t);
  }, [canOpened]);

  function onKeyboardOpenCan() {
    if (openCanRef.current) openCanRef.current();
  }

  function onKeyboardMenu() {
    openMenu(null);
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {/* Controles para teclado y lectores de pantalla: la lata 3D solo se
          puede usar con mouse/dedo, así que aquí están las mismas acciones
          como botones y links normales. Invisibles hasta que reciben foco
          (Tab). Los links también ayudan a los buscadores. */}
      <nav className="pk-kbd" aria-label={ui.keyboard}>
        <ul>
          {!canOpened && (
            <li>
              <button type="button" onClick={onKeyboardOpenCan}>{ui.openCan}</button>
            </li>
          )}
          <li>
            <button type="button" onClick={onKeyboardMenu}>{ui.menu}</button>
          </li>
          <li>
            <a href={LINKS.soundcloud} target="_blank" rel="noopener noreferrer">
              SoundCloud <span className="pk-kbd__sr">{ui.newTab}</span>
            </a>
          </li>
          <li>
            <a href={LINKS.instagram} target="_blank" rel="noopener noreferrer">
              Instagram <span className="pk-kbd__sr">{ui.newTab}</span>
            </a>
          </li>
          <li>
            <a href={LINKS.tiktok} target="_blank" rel="noopener noreferrer">
              TikTok <span className="pk-kbd__sr">{ui.newTab}</span>
            </a>
          </li>
          <li>
            <a href={LINKS.youtube} target="_blank" rel="noopener noreferrer">
              YouTube <span className="pk-kbd__sr">{ui.newTab}</span>
            </a>
          </li>
        </ul>
      </nav>

      {/* Aura detrás de la lata (la cámara siempre apunta al centro de la
          lata, así que queda centrada). Se va junto con el letrero. */}
      {!hintGone && !loadError && loadingProgress >= 100 && (
        <div className="pk-aura" style={{ ...hintWrapStyle, opacity: canOpened ? 0 : 1 }} aria-hidden="true">
          <div className="pk-aura__glow" />
          <div className="pk-aura__ring" />
          <div className="pk-aura__ring pk-aura__ring--2" />
        </div>
      )}

      <div ref={containerRef} style={{ position: 'relative', width: '100%', height: '100%' }} />

      {!hintGone && !loadError && loadingProgress >= 100 && (
        <div style={{ ...hintWrapStyle, opacity: canOpened ? 0 : 1 }}>
          <div className="pk-tag pk-hint" style={clickHintStyle}>
            <span>
              {isTouch ? ui.hintTap : ui.hintClick}
              <ArrowDown />
            </span>
          </div>
        </div>
      )}

      {loadError && (
        <div style={statusOverlayStyle}>
          <span style={statusTextStyle}>{loadError}</span>
        </div>
      )}

      {galleryOpen && (
        <Suspense fallback={null}>
          <PressOverlay
            open
            origin={galleryOrigin}
            initialSection={initialSection}
            onClose={() => setGalleryOpen(false)}
          />
        </Suspense>
      )}

      {bookOpen && (
        <Suspense fallback={null}>
          <BookMe originRect={bookOrigin} onClose={() => setBookOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* estilos inline                                                     */
/* ------------------------------------------------------------------ */

const statusOverlayStyle = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
  fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
};

const statusTextStyle = {
  background: '#000',
  color: '#fff',
  fontWeight: 700,
  fontSize: 'clamp(16px, 3vw, 22px)',
  lineHeight: 1.15,
  padding: '0.25em 0.55em',
};

// Capa que contiene el letrero (o el aura): hace el fade al abrir la lata
const hintWrapStyle = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  transition: 'opacity 450ms ease',
};

const clickHintStyle = {
  '--tag-delay': '0.3s', // espera a que el preloader termine de desvanecerse
  position: 'absolute',
  top: '10%',
  left: '50%',
  transform: 'translateX(-50%)',
  fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  fontWeight: 700,
  fontSize: 'clamp(28px, 5vw, 56px)',
  lineHeight: 1.1,
  whiteSpace: 'nowrap',
  background: '#000',
  color: '#fff',
  padding: '0.12em 0.4em 0.16em',
  pointerEvents: 'none',
};
