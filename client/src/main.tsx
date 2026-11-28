import React from 'react'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { store } from './store/store.ts'
import { ToastProvider } from './context/ToastContext.tsx'
import { AuthProvider } from './context/AuthContext.tsx'
import { ThemeProvider } from './context/ThemeContext.tsx'
import './index.css'
import { captureInstallPrompt } from './lib/install'
import AppErrorBoundary from './components/AppErrorBoundary.tsx'
import ConnectionBanner from './components/ConnectionBanner.tsx'

captureInstallPrompt()

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Service worker registration failed:', error)
    })
  })
}

/** The app's stylesheet loads without blocking the startup screen: show the app once it is there. */
function appCssReady(): Promise<boolean> {
  const link = document.querySelector<HTMLLinkElement>('link[data-app-css]')
  if (!link || link.media === 'all') return Promise.resolve(true)
  return new Promise((resolve) => {
    link.addEventListener('load', () => resolve(true), { once: true })
    link.addEventListener('error', () => resolve(false), { once: true }) // startup screen explains + « Réessayer »
  })
}

void appCssReady().then((ok) => {
  if (!ok) return
  renderApp()
})

function renderApp() {
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
    <Provider store={store}>
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <ConnectionBanner />
              <App />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </Provider>
    </AppErrorBoundary>
  </React.StrictMode>,
)
}
