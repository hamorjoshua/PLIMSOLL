import { defineConfig } from 'vite'
import { frame } from './src/frame/plugin.ts'

export default defineConfig({
  base: './',
  plugins: [
    frame({
      name: 'Balance',
      shortName: 'Balance',
      cachePrefix: 'plimsoll',
      theme: '#242b30',
      background: '#ece4d2',
      bar: '#242b30',
    }),
  ],
})
