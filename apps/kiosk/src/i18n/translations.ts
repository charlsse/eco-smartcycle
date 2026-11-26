export type Language = 'en' | 'fil'
export const screenIds = ['idle', 'qr', 'welcome', 'ready', 'inspection', 'accepted', 'rejected', 'summary', 'maintenance'] as const
export type ScreenId = typeof screenIds[number]
const en = {
  partner: 'In partnership with', community: 'Barangay Cembo', tagline: 'Recycle Today, A Cleaner Cembo Tomorrow.',
  eyebrow: 'SMALL ACTIONS. GREENER TOMORROWS.', title: 'Turn Your Bottles', titleAccent: 'Into Rewards!',
  subtitle: 'Recycle PET bottles and earn Eco-Points.', start: 'Touch to start', tap: 'Tap anywhere to begin.',
  demo: 'E.CO SmartCycle', availability: 'Not accepting bottles', preview: 'Screen previews', previewLabel: 'Design preview',
  close: 'Close previews', home: 'Back to start', language: 'Choose language',
  steps: ['Bring your PET bottles', 'Give them a new beginning', 'Earn Eco-Points'],
  stepLabels: ['RECYCLE', 'REIMAGINE', 'GET REWARDED'],
  footer: 'Together for a cleaner Cembo.', pet: 'PET BOTTLES', illustration: 'Illustration of a PET bottle and a recycling machine with one bottle opening',
  service: 'Local service', checking: 'Checking connection', online: 'Connected', degraded: 'Database unavailable', offline: 'Local service unavailable', retry: 'Check connection',
  safety: 'Follow the on-screen instructions. Points appear after confirmation.',
  screens: {
    idle: { title: 'Idle screen', description: 'A greener tomorrow starts here.' },
    qr: { title: 'Let’s get to know you.', description: 'Your resident QR code will be used here to identify your account.' },
    welcome: { title: 'Welcome to a greener habit.', description: 'Your resident greeting will appear here after identification.' },
    ready: { title: 'One bottle. One small change.', description: 'This screen will guide you to place one PET bottle in the opening.' },
    inspection: { title: 'A closer look at your bottle.', description: 'Bottle inspection progress will appear here when confirmed by the machine.' },
    accepted: { title: 'A bottle with a new beginning.', description: 'A confirmed bottle deposit will be acknowledged here. Eco-Points require separate confirmation.' },
    rejected: { title: 'Let’s try another bottle.', description: 'This screen will ask you to remove a rejected bottle from the same opening.' },
    summary: { title: 'Every small action adds up.', description: 'Your recycling summary and confirmed Eco-Points will appear here.' },
    maintenance: { title: 'Taking a little green break.', description: 'This screen will appear when the machine is unavailable. Please come back later.' },
  },
  names: { idle: 'Idle', qr: 'QR Identification', welcome: 'Resident Welcome', ready: 'Ready to Recycle', inspection: 'Inspection', accepted: 'Accepted', rejected: 'Rejected', summary: 'Summary', maintenance: 'Maintenance' },
  qrHint: 'QR identification area', noAccount: 'No resident identified', awaiting: 'Awaiting machine confirmation', noDeposit: 'No deposit recorded', noPoints: 'No confirmed Eco-Points',
}
type Copy = { [K in keyof typeof en]: typeof en[K] }
const fil: Copy = {
  partner: 'Katuwang ang', community: 'Barangay Cembo', tagline: 'Mag-recycle Ngayon, Mas Malinis na Cembo Bukas.',
  eyebrow: 'MALIIT NA HAKBANG. MAS LUNTIANG BUKAS.', title: 'Gawing Gantimpala', titleAccent: 'ang Iyong mga Bote!',
  subtitle: 'I-recycle ang mga PET bottle at kumita ng Eco-Points.', start: 'Pindutin para magsimula', tap: 'Pindutin ang screen upang magsimula.',
  demo: 'E.CO SmartCycle', availability: 'Hindi tumatanggap ng bote', preview: 'Mga preview ng screen', previewLabel: 'Preview ng disenyo',
  close: 'Isara ang mga preview', home: 'Bumalik sa simula', language: 'Pumili ng wika',
  steps: ['Dalhin ang mga PET bottle', 'Bigyan ng bagong simula', 'Kumita ng Eco-Points'],
  stepLabels: ['I-RECYCLE', 'BIGYANG-BUHAY', 'MAGKAGANTIMPALA'],
  footer: 'Sama-sama para sa mas malinis na Cembo.', pet: 'MGA PET BOTTLE', illustration: 'Larawan ng PET bottle at recycling machine na may iisang bukasan para sa bote',
  service: 'Lokal na serbisyo', checking: 'Sinusuri ang koneksyon', online: 'Konektado', degraded: 'Hindi magamit ang database', offline: 'Hindi magamit ang lokal na serbisyo', retry: 'Suriin ang koneksyon',
  safety: 'Sundin ang mga tagubilin sa screen. Lalabas ang puntos matapos makumpirma.',
  screens: {
    idle: { title: 'Panimulang screen', description: 'Dito nagsisimula ang mas luntiang bukas.' },
    qr: { title: 'Magpakilala muna tayo.', description: 'Dito gagamitin ang iyong resident QR code para matukoy ang iyong account.' },
    welcome: { title: 'Simulan ang luntiang gawi.', description: 'Dito lalabas ang pagbati sa iyo matapos ang pagkilala.' },
    ready: { title: 'Isang bote. Isang pagbabago.', description: 'Gagabayan ka rito na maglagay ng isang PET bottle sa bukasan.' },
    inspection: { title: 'Sinusuring mabuti ang bote.', description: 'Dito lalabas ang progreso ng pagsusuri kapag kinumpirma ng makina.' },
    accepted: { title: 'Bagong simula para sa bote.', description: 'Dito kikilalanin ang kumpirmadong hulog ng bote. Hiwalay ang kumpirmasyon ng Eco-Points.' },
    rejected: { title: 'Subukan ang ibang bote.', description: 'Ipapakuha rito ang hindi tinanggap na bote mula sa parehong bukasan.' },
    summary: { title: 'Mahalaga ang bawat hakbang.', description: 'Dito lalabas ang buod ng pagre-recycle at kumpirmadong Eco-Points.' },
    maintenance: { title: 'Sandaling pahinga muna.', description: 'Lalabas ito kapag hindi magamit ang makina. Mangyaring bumalik na lamang.' },
  },
  names: { idle: 'Simula', qr: 'Pagkilala gamit ang QR', welcome: 'Pagbati sa Residente', ready: 'Handa sa Pag-recycle', inspection: 'Pagsusuri', accepted: 'Tinanggap', rejected: 'Hindi Tinanggap', summary: 'Buod', maintenance: 'Pagpapanatili' },
  qrHint: 'Lugar para sa pagkilala gamit ang QR', noAccount: 'Wala pang nakikilalang residente', awaiting: 'Naghihintay ng kumpirmasyon ng makina', noDeposit: 'Walang naitalang hulog', noPoints: 'Walang kumpirmadong Eco-Points',
}
export const translations = { en, fil }
export type Translation = typeof en
