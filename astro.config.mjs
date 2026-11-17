// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

// https://astro.build/config
export default defineConfig({
  // Dirección pública del sitio: la usan las etiquetas de SEO (canonical,
  // Open Graph, datos estructurados). Cámbiala si el dominio es otro.
  site: 'https://paukiutt.com.mx',
  integrations: [react()],
});
