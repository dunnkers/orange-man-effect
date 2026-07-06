import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// In dev, serve the repo-level data/ directory at /data — the same relative
// path the built site uses (the build script copies data/ into dist/data).
function serveRepoData() {
  const dataDir = path.resolve(__dirname, '../data')
  return {
    name: 'serve-repo-data',
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const file = path.join(dataDir, decodeURIComponent(req.url.split('?')[0]))
        if (!file.startsWith(dataDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          return next()
        }
        res.setHeader('Content-Type', 'application/json')
        fs.createReadStream(file).pipe(res)
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), serveRepoData()],
})
