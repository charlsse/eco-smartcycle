import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../src/App'
import '../src/styles.css'

// Dedicated operational entry: the original kiosk, registration and SMS flow.
// Never import the phone-free demo entry here.
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
