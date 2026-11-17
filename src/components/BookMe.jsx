// src/components/BookMe.jsx
//
// "Book me": al hacer click en el rosario (o en el botón BOOK ME de la página
// principal), un círculo blanco se expande desde el botón y aparece el
// formulario. El envío llega por correo a TO_EMAIL usando
// FormSubmit (servicio gratuito, no necesita servidor propio).

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { currentLang, useDialogFocus, useExitAnimation } from './overlayMotion.js';
import { useHistoryLayer } from './history.js';
import './BookMe.css';

const TO_EMAIL = 'paukiuttcs@gmail.com';
const ENDPOINT = `https://formsubmit.co/ajax/${TO_EMAIL}`;
const OUT_MS = 600;

// Cada campo: [título, pista pequeña]. En español el título va en español y la
// pista en inglés (como en la referencia); en inglés, al revés.
const COPY = {
  es: {
    dialog: 'Book me',
    close: 'Cerrar formulario',
    title: 'BOOK ME',
    sub: 'Bookings & colaboraciones',
    email: ['EMAIL', 'your email'],
    date: ['FECHA', 'date'],
    city: ['CIUDAD', 'city / venue'],
    kind: ['QUÉ ES', 'what kind'],
    message: ['MENSAJE', 'message'],
    kinds: ['Show / fecha', 'Fashion show', 'Colaboración', 'Prensa / entrevista', 'Otro'],
    send: 'ENVIAR',
    sending: 'ENVIANDO...',
    ok: '¡ENVIADO! TE RESPONDERÉ PRONTO.',
    fail: 'NO SE PUDO ENVIAR.',
    mailto: 'ESCRÍBEME POR CORREO',
  },
  en: {
    dialog: 'Book me',
    close: 'Close form',
    title: 'BOOK ME',
    sub: 'Bookings & collabs',
    email: ['EMAIL', 'tu correo'],
    date: ['DATE', 'fecha'],
    city: ['CITY', 'ciudad / venue'],
    kind: ['WHAT IS IT', 'qué es'],
    message: ['MESSAGE', 'mensaje'],
    kinds: ['Show / gig', 'Fashion show', 'Collaboration', 'Press / interview', 'Other'],
    send: 'SEND',
    sending: 'SENDING...',
    ok: 'SENT! I WILL GET BACK TO YOU SOON.',
    fail: 'COULD NOT SEND.',
    mailto: 'EMAIL ME INSTEAD',
  },
};

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function Field({ label, children, i }) {
  return (
    <label className="pk-book__field" style={{ '--i': i }}>
      <span className="pk-book__label">{label[0]}</span>
      <span className="pk-book__hint">{label[1]}</span>
      {children}
    </label>
  );
}

export default function BookMe({ originRect, onClose }) {
  const [lang] = useState(currentLang);
  const c = COPY[lang];
  const formRef = useRef(null);
  const dialogRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | sending | ok | error
  const [mailtoHref, setMailtoHref] = useState('');
  const [errorDetail, setErrorDetail] = useState(''); // motivo real del fallo (ayuda a diagnosticar)

  // De dónde sale el círculo blanco: el centro del rosario
  const ox = originRect ? originRect.left + originRect.width / 2 : window.innerWidth / 2;
  const oy = originRect ? originRect.top + originRect.height / 2 : window.innerHeight / 2;
  const radius = Math.hypot(
    Math.max(ox, window.innerWidth - ox),
    Math.max(oy, window.innerHeight - oy)
  );

  const [closing, requestClose] = useExitAnimation(onClose, OUT_MS + 60);

  // URL #book + el botón "atrás" lo cierra; foco de teclado dentro
  useHistoryLayer('book', requestClose);
  useDialogFocus(dialogRef);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  // Evita que la página de atrás se desplace mientras el formulario está abierto
  useLayoutEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  async function onSubmit(e) {
    e.preventDefault();
    if (status === 'sending') return;
    const form = formRef.current;
    if (!form || !form.reportValidity()) return;

    const fd = new FormData(form);
    // Trampa anti-spam: los bots llenan este campo escondido, las personas no.
    if (fd.get('_honey')) {
      setStatus('ok');
      return;
    }

    const email = String(fd.get('email') || '').trim();
    const date = String(fd.get('date') || '');
    const city = String(fd.get('city') || '').trim();
    const kindIdx = fd.get('kind');
    const kind = kindIdx === '' || kindIdx == null ? '' : c.kinds[Number(kindIdx)];
    const message = String(fd.get('message') || '').trim();

    const body = [
      `Email: ${email}`,
      `Fecha / date: ${date || '-'}`,
      `Ciudad / city: ${city || '-'}`,
      `Qué es / what: ${kind || '-'}`,
      '',
      message,
    ].join('\n');
    setMailtoHref(
      `mailto:${TO_EMAIL}?subject=${encodeURIComponent('Book me' + (kind ? ' — ' + kind : ''))}&body=${encodeURIComponent(body)}`
    );

    setStatus('sending');
    setErrorDetail('');
    try {
      // FormData (multipart) es una petición "simple" para el navegador: no
      // necesita la consulta previa (preflight) de CORS, así falla menos.
      const out = new FormData();
      out.append('_subject', `Book me${kind ? ' — ' + kind : ''}${city ? ' — ' + city : ''}`);
      out.append('_template', 'table');
      out.append('_captcha', 'false');
      out.append('_replyto', email);
      out.append('email', email);
      out.append('fecha', date);
      out.append('ciudad', city);
      out.append('que_es', kind);
      out.append('mensaje', message);

      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: out,
      });
      let data = {};
      try {
        data = await res.json();
      } catch (_) {
        /* respuesta sin JSON */
      }
      if (res.ok && String(data.success) !== 'false') {
        form.reset();
        setStatus('ok');
      } else {
        const why = data.message || `HTTP ${res.status}`;
        console.error('[BookMe] FormSubmit respondió:', res.status, data);
        setErrorDetail(String(why).slice(0, 220));
        setStatus('error');
      }
    } catch (err) {
      // Sin respuesta: bloqueador de anuncios, sin internet, o el navegador
      // bloqueó la petición (CORS).
      console.error('[BookMe] no se pudo contactar a FormSubmit:', err);
      setErrorDetail(String((err && err.message) || err).slice(0, 220));
      setStatus('error');
    }
  }

  return (
    <div
      ref={dialogRef}
      className={`pk-book${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={c.dialog}
      style={{ '--ox': `${ox}px`, '--oy': `${oy}px`, '--r': `${radius}px`, '--out': `${OUT_MS}ms` }}
    >
      <div className="pk-book__bg" />

      <div className="pk-book__scroll">
        <div className="pk-book__layout">
          <form ref={formRef} className="pk-book__form" onSubmit={onSubmit} noValidate={false}>
            <header className="pk-book__head">
              <h2 className="pk-tag" style={{ '--tag-delay': '0.35s' }}>
                <span>{c.title}</span>
              </h2>
              <p className="pk-tag" style={{ '--tag-delay': '0.55s' }}>
                <span>{c.sub}</span>
              </p>
            </header>

            <Field label={c.email} i={0}>
              <input className="pk-book__input" type="email" name="email" required autoComplete="email" inputMode="email" />
            </Field>

            <div className="pk-book__row">
              <Field label={c.date} i={1}>
                <input className="pk-book__input" type="date" name="date" min={today()} />
              </Field>
              <Field label={c.city} i={2}>
                <input className="pk-book__input" type="text" name="city" autoComplete="address-level2" />
              </Field>
            </div>

            <Field label={c.kind} i={3}>
              <select className="pk-book__input pk-book__select" name="kind" defaultValue="">
                <option value="">—</option>
                {c.kinds.map((k, idx) => (
                  <option key={idx} value={idx}>
                    {k}
                  </option>
                ))}
              </select>
            </Field>

            <Field label={c.message} i={4}>
              <textarea className="pk-book__input pk-book__textarea" name="message" rows="5" required />
            </Field>

            {/* campo trampa anti-spam (escondido) */}
            <input
              type="text"
              name="_honey"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="pk-book__honey"
            />

            <div className="pk-book__actions" style={{ '--i': 5 }}>
              <button type="submit" className="pk-book__send" disabled={status === 'sending'}>
                {status === 'sending' ? c.sending : c.send} <span aria-hidden="true">{'✈︎'}</span>
              </button>

              <div className="pk-book__status" role="status" aria-live="polite">
                {status === 'ok' && <span className="pk-book__msg">{c.ok}</span>}
                {status === 'error' && (
                  <span className="pk-book__msg pk-book__msg--err">
                    {c.fail}{' '}
                    <a href={mailtoHref || `mailto:${TO_EMAIL}`}>{c.mailto}</a>
                    {errorDetail && <span className="pk-book__detail">{errorDetail}</span>}
                  </span>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      <button type="button" className="pk-book__close" onClick={requestClose} aria-label={c.close}>
        ×
      </button>
    </div>
  );
}
