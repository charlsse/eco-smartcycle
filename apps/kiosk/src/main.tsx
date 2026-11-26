import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// The local presentation is entirely simulated; keep the operational app unchanged.
const LocalDemo = import.meta.env.DEV && import.meta.env.MODE !== 'test' && import.meta.env.VITE_HARDWARE_ADAPTER !== 'usb-serial' && import.meta.env.VITE_GUIDED_DEMO !== 'false'
  ? lazy(() => import('./demo/DemoApp')) : null

createRoot(document.getElementById('root')!).render(<StrictMode>{LocalDemo
  ? <Suspense fallback={<p>Loading SmartCycle demo…</p>}><LocalDemo /></Suspense>
  : <App />}</StrictMode>)
