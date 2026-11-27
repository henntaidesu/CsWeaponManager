import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import fs from 'fs'

// 开发模式下直接从仓库根的 weapon_imgs/ 提供饰品图片（只允许该目录内的 .png）
const weaponImgsPlugin = () => ({
  name: 'weapon-imgs',
  configureServer(server) {
    const weaponImgsPath = path.resolve(__dirname, '..', 'weapon_imgs')

    server.middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith('/weapon_imgs/')) {
        next()
        return
      }

      const urlPath = req.url.split('?')[0]
      let filename
      try {
        filename = decodeURIComponent(urlPath.slice('/weapon_imgs/'.length))
      } catch {
        res.statusCode = 400
        res.end('Bad request')
        return
      }

      // 防路径穿越：解析后必须仍在 weapon_imgs 目录内，且只允许 .png
      const filePath = path.resolve(weaponImgsPath, filename)
      if (!filePath.startsWith(weaponImgsPath + path.sep) || path.extname(filePath).toLowerCase() !== '.png') {
        res.statusCode = 403
        res.end('Forbidden')
        return
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.setHeader('Content-Type', 'image/png')
        fs.createReadStream(filePath).pipe(res)
      } else {
        res.statusCode = 404
        res.end('Image not found')
      }
    })
  }
})

export default defineConfig({
  plugins: [vue(), weaponImgsPlugin()],
  
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  
  server: {
    // 开发服务器不做登录校验，只给本机用；外网访问请用生产模式的 9003（带登录校验）
    host: 'localhost',
    port: 9003,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:9001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
        configure: (proxy) => {
          proxy.on('proxyRes', (proxyRes, req) => {
            // 对 SSE 流式端点禁用缓冲
            if (req.url && (
              req.url.includes('/version_update/units/update/downloadUpdate') ||
              req.url.includes('/dev_tools/units/csqaq/fetchPriceHistory')
            )) {
              proxyRes.headers['cache-control'] = 'no-cache'
              proxyRes.headers['x-accel-buffering'] = 'no'
              proxyRes.headers['connection'] = 'keep-alive'
            }
          })
        }
      },
      '/spider': {
        target: 'http://127.0.0.1:9002',
        changeOrigin: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/spider/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            // 只对流式端点设置 SSE 相关的请求头
            const isStreamEndpoint = req.url && (
              req.url.includes('/auto_buy_weapon_stream') ||
              req.url.includes('/search_pendant_weapon_stream')
            )

            if (isStreamEndpoint) {
              proxyReq.setHeader('Connection', 'keep-alive')
              proxyReq.setHeader('Cache-Control', 'no-cache')
              proxyReq.setHeader('X-Accel-Buffering', 'no')
              proxyReq.setHeader('Accept', 'text/event-stream')
            }
          })
          proxy.on('proxyRes', (proxyRes, req) => {
            // 只对流式端点设置 SSE 相关的响应头
            const isStreamEndpoint = req.url && (
              req.url.includes('/auto_buy_weapon_stream') ||
              req.url.includes('/search_pendant_weapon_stream')
            )

            if (proxyRes.headers) {
              if (isStreamEndpoint) {
                // 流式端点：强制使用 SSE headers
                proxyRes.headers['cache-control'] = 'no-cache'
                proxyRes.headers['x-accel-buffering'] = 'no'
                proxyRes.headers['connection'] = 'keep-alive'
                if (!proxyRes.headers['content-type'] || !proxyRes.headers['content-type'].includes('text/event-stream')) {
                  proxyRes.headers['content-type'] = 'text/event-stream; charset=utf-8'
                }
              }
              // 非流式端点：保留原始响应头（包括 application/json）
            }
          })
        }
      }
    }
  },
  
  define: {
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(false),
    __VUE_OPTIONS_API__: JSON.stringify(true),
    __VUE_PROD_DEVTOOLS__: JSON.stringify(false)
  },
  
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks: {
          'element-plus': ['element-plus'],
          'echarts': ['echarts']
        }
      }
    }
  }
})
