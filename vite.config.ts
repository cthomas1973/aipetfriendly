import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const isWindows = process.platform === 'win32';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['logo-aipetfriendly.png', 'robots.txt'],
      manifest: {
        name: 'AiPetFriendly - Cuidado inteligente para tu mascota',
        short_name: 'AiPetFriendly',
        description:
          'Asistente IA y herramientas para organizar vacunas, cuidados, historial clinico y veterinarias cercanas.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#F1E5D0',
        theme_color: '#2E7D32',
        lang: 'es',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Solo el "shell" de la app: las imágenes grandes y el panel de administración no se precargan
        // en la primera visita (competían con la carga de la página); se cachean al usarse.
        globPatterns: ['**/*.{js,css,html,ico,svg,webmanifest}', 'icons/*.png', 'logo-aipetfriendly.png'],
        globIgnores: ['**/AdminUsersSection-*.js', '**/jspdf*.js', '**/html2canvas*.js', '**/index.es-*.js', '**/jszip*.js', '**/purify*.js'],
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ request }: { request: Request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: { cacheName: 'images', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  server: isWindows
    ? {
        watch: {
          usePolling: true,
          interval: 200,
          ignorePermissionErrors: true,
          awaitWriteFinish: {
            stabilityThreshold: 700,
            pollInterval: 100,
          },
        },
      }
    : undefined,
  define: {
    'process.env.VITE_SUPABASE_URL': JSON.stringify(process.env.VITE_SUPABASE_URL),
    'process.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined;
          }
          if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'react-vendor';
          }
          if (id.includes('@supabase')) {
            return 'supabase-vendor';
          }
          // El resto (jsPDF, mapas, etc.) sigue a quien lo importa: las librerías de carga diferida
          // ya no se descargan de entrada dentro de un único "vendor".
          return undefined;
        },
      },
    },
  },
});
