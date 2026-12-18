import { defineConfig } from 'vite'
import { frame } from './src/frame/plugin.ts'

export default defineConfig({
  base: './',
  plugins: [
    frame({
      name: 'Balance',
      shortName: 'Balance',
      cachePrefix: 'plimsoll',
      theme: '#18354a',
      background: '#fbf3e5',
      bar: '#18354a',
    }),
  ],
})
