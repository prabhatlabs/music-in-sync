import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import 'video.js/dist/video-js.css'
import { ThemeProvider } from './components/theme-provider'
import './index.css'
import { router } from './app/router'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="system" storageKey="music-in-sync:theme">
      <RouterProvider router={router} />
    </ThemeProvider>
  </StrictMode>,
)
