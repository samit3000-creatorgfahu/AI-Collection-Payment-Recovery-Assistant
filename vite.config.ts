import { defineConfig } from 'vite'
import { localModelPlugin } from './server/localModel'

export default defineConfig({ plugins: [localModelPlugin()] })
