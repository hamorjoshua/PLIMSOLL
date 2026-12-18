import { defineConfig } from 'vite'
import { frame } from './src/frame/plugin.ts'

export default defineConfig({
  base: './',
  plugins: [
    frame({
      name: 'Balance',
      shortName: 'Balance',
      cachePrefix: 'plimsoll',
      theme: '#f8f6ee',
      background: '#f8f6ee',
      bar: '#f8f6ee',
    }),
  ],
})
