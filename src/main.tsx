import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { CallProvider } from './call/CallProvider.tsx'
import AppErrorBoundary from './components/AppErrorBoundary.tsx'
import { initNativeShell } from './lib/nativeBootstrap.ts'
import { isChunkLoadError, reloadOnceForChunkError } from './lib/chunkErrors.ts'

void initNativeShell()

// A new deployment can replace hashed lazy chunks while a tab is still open.
// Reload once automatically so the member is not stranded on a blank screen.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForChunkError()) event.preventDefault()
})

window.addEventListener('unhandledrejection', (event) => {
  if (isChunkLoadError(event.reason) && reloadOnceForChunkError()) {
    event.preventDefault()
  }
})

document.getElementById('boot-fallback')?.remove()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <AuthProvider>
        <CallProvider>
          <App />
        </CallProvider>
      </AuthProvider>
    </AppErrorBoundary>
  </StrictMode>,
)
