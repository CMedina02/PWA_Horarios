import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const appVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {version:string}).version

export default defineConfig({
  define: {'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion)},
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'prompt',
    manifest: {
      name: 'Estroktor Studio', short_name: 'Estroktor', description: 'Diseñador de reportes', lang: 'es', display: 'standalone',
      start_url: './', theme_color: '#17366d', background_color: '#f4f6fa',
      icons: [
        {src: 'icons/estroktor-192.png', sizes: '192x192', type: 'image/png'},
        {src: 'icons/estroktor-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable'},
      ],
    },
    workbox: {globPatterns: ['**/*.{html,css,js,svg,png}'], maximumFileSizeToCacheInBytes: 5 * 1024 * 1024},
  })],
})