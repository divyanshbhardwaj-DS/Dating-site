import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { CallProvider } from './call/CallProvider.tsx'
import { initNativeShell } from './lib/nativeBootstrap.ts'

void initNativeShell()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <CallProvider>
        <App />
      </CallProvider>
    </AuthProvider>
  </StrictMode>,
)
