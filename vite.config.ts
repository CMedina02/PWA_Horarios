import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'prompt',
    manifest: {
      name: 'Report Studio', short_name: 'Report Studio', lang: 'es', display: 'standalone',
      start_url: './', theme_color: '#17366d', background_color: '#f4f6fa',
      icons: [
        {src: 'icons/studio-192.png', sizes: '192x192', type: 'image/png'},
        {src: 'icons/studio-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable'},
      ],
    },
    workbox: {globPatterns: ['**/*.{html,css,js,svg,png}'], maximumFileSizeToCacheInBytes: 5 * 1024 * 1024},
  })],
})