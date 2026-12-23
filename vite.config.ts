import { defineConfig } from 'vite'
import { localModelPlugin } from './server/localModel'

export default defineConfig({
  plugins: [localModelPlugin()],
  build: {
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'react-dom/client'] } } },
  },
})
