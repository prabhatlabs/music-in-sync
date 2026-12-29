import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'video.js/dist/video-js.css'
import { ThemeProvider } from './components/theme-provider'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="system" storageKey="music-in-sync:theme">
      <App />
    </ThemeProvider>
  </StrictMode>,
)
