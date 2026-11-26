import type { Language } from './translations'
const en = {
  initializing: 'Preparing the recycling machine', initializationUnavailable: 'The machine is not ready yet',
  initializationWait: 'Checking the machine and account service. Please wait before inserting a bottle.',
  initializationConnection: 'The machine could not connect to its account service. Check the local services, then retry.',
  initializationAuthorization: 'The machine could not verify its credentials. Ask the operator to check device access.',
  initializationConfiguration: 'The account service is unavailable. Start the official kiosk services, then retry.',
  initializationHelp: 'Initialization did not complete. Retry or cancel to return to the start.',
  retryInitialization: 'Retry initialization',
  cancel: 'Cancel session', qrTitle: 'Let’s get to know you.', qrDescription: 'Scan your resident QR code to begin.',
  dev: 'Resident QR identification', payload: 'Resident QR code', hint: 'Enter the code shown on your resident QR.', scan: 'Continue', scanning: 'Identifying…',
  scannerOff: 'QR reader is not configured. Identification is unavailable.',
  invalid: 'This QR code is invalid. Please scan your resident QR again.', unknown: 'Resident account not found. Please try again.', unavailable: 'Identification is unavailable. Please try again or cancel.',
  welcome: 'Welcome,', fictional: 'Your recycling session', balance: 'Eco-Points', balanceNote: 'Your recorded Eco-Points balance.',
  continue: 'Continue to recycling', ready: 'Your recycling session is ready.', readyNote: 'Bottle processing is not available. Please do not insert a bottle.', end: 'End session',
  warning: 'Still there? This session will end soon and clear your details.', stay: 'Keep session active',
  timeout: 'Session ended after inactivity. Your details have been cleared.', sessionLabel: 'Recycling session',
}
type Copy = { [K in keyof typeof en]: string }
const fil: Copy = {
  initializing: 'Inihahanda ang recycling machine', initializationUnavailable: 'Hindi pa handa ang makina',
  initializationWait: 'Sinusuri ang makina at serbisyo ng account. Maghintay bago magpasok ng bote.',
  initializationConnection: 'Hindi makakonekta sa serbisyo ng account. Suriin ang mga lokal na serbisyo at subukang muli.',
  initializationAuthorization: 'Hindi makumpirma ang pagkakakilanlan ng makina. Ipasuri sa operator ang access ng device.',
  initializationConfiguration: 'Hindi magamit ang serbisyo ng account. Simulan ang mga serbisyo ng official kiosk at subukang muli.',
  initializationHelp: 'Hindi natapos ang paghahanda. Subukang muli o bumalik sa simula.',
  retryInitialization: 'Subukan muli ang paghahanda',
  cancel: 'Kanselahin ang session', qrTitle: 'Magpakilala muna tayo.', qrDescription: 'I-scan ang iyong resident QR code upang magsimula.',
  dev: 'Pagkilala gamit ang QR', payload: 'Resident QR code', hint: 'Ilagay ang code mula sa iyong resident QR.', scan: 'Magpatuloy', scanning: 'Kinikilala…',
  scannerOff: 'Hindi pa naka-configure ang QR reader. Hindi magagamit ang pagkilala.',
  invalid: 'Hindi wasto ang QR code. I-scan muli ang iyong resident QR.', unknown: 'Hindi nakita ang account. Subukang muli.', unavailable: 'Hindi magamit ang pagkilala. Subukang muli o kanselahin.',
  welcome: 'Maligayang pagdating,', fictional: 'Ang iyong recycling session', balance: 'Eco-Points', balanceNote: 'Ang iyong naitalang balanse ng puntos.',
  continue: 'Magpatuloy sa pag-recycle', ready: 'Handa na ang iyong recycling session.', readyNote: 'Hindi pa magagamit ang pagproseso. Huwag munang magpasok ng bote.', end: 'Tapusin ang session',
  warning: 'Nariyan ka pa ba? Malapit nang matapos ang session at mabura ang iyong detalye.', stay: 'Ipagpatuloy ang session',
  timeout: 'Natapos ang session dahil walang aktibidad. Nabura na ang iyong detalye.', sessionLabel: 'Recycling session',
}
export const sessionTranslations: Record<Language, Copy> = { en, fil }
export type SessionCopy = Copy
