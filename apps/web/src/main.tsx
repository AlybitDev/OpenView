import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './glass.css'
import './motion.css'
import { themeStore } from './data/theme'

// Before the first paint, so a saved white theme never flashes dark.
themeStore.get()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
