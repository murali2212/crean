import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  base: './',
  // fs.allow: the renderer imports the brand name and logo from the repo-level brand/ folder.
  server: { port: 5173, strictPort: true, fs: { allow: ['../..'] } },
})
