import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site from a folder named after the repo.
export default defineConfig({ base: '/Gym-Tracker/', plugins: [react()] })
