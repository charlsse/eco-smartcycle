import { useEffect, useState } from 'react'
import { Recycle, Coins, Leaf, Scale, Archive, ClipboardCheck, Sprout, ShieldCheck, ScanLine } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Translation, Language } from '../i18n/translations'
import { attractCopy } from '../i18n/attract'
import { RecyclingIllustration } from '../components/RecyclingIllustration'
import { BrandMark } from '../components/BrandMark'

const slideIcons = [[Leaf], [Leaf, Leaf, Leaf, Leaf], [Coins, ClipboardCheck, ShieldCheck], [ScanLine, Scale, Archive, ClipboardCheck], [Recycle, Sprout, Leaf]]
export function IdleScreen({ copy, language = 'en', onStart, onCreateAccount }: { copy: Translation; language?: Language; onStart: () => void; onCreateAccount?: () => void }) {
  const [index, setIndex] = useState(0)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    let timer: ReturnType<typeof setInterval> | undefined
    const schedule = () => {
      clearInterval(timer)
      if (!document.hidden) timer = setInterval(() => setIndex(value => (value + 1) % 5), 6000)
    }
    schedule(); document.addEventListener('visibilitychange', schedule)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', schedule) }
  }, [reduced])
  const slide = attractCopy[language][index]!
  return <section className="idle-screen" aria-label={copy.names.idle} data-slide={index}>
      <div className="attract-window" aria-live="off">
        <AnimatePresence initial={false}>
          <motion.div className={`attract-slide attract-slide--${index}`} key={index} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ duration: reduced ? 0 : .65, ease: [.22, 1, .36, 1] }}>
            <div className="attract-copy"><p className="eyebrow">{slide.eyebrow}</p><h1>{slide.title}<span>{slide.accent}</span></h1><p className="attract-description">{slide.description}</p><p className="attract-note">{slide.note}</p></div>
            <div className="attract-art">
              {index === 0 ? <RecyclingIllustration copy={copy}/> : <div className={`promo-board promo-board--${index}`}>
                <div className="promo-emblem">{index === 2 ? <><Coins size={80}/><strong>Eco-Points</strong></> : index === 4 ? <><BrandMark/><strong>CEMBO</strong></> : <Recycle size={60}/>}</div>
                <ol className="promo-items">{slide.items.map((item, i) => { const Icon = slideIcons[index]?.[i] ?? Leaf; return <li key={item}><span className="promo-icon">{index === 1 ? <b>{i + 1}</b> : <Icon size={27}/>}</span><span>{item}</span></li> })}</ol>
              </div>}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    <div className="attract-action"><button type="button" className="start-prompt" onClick={onStart}>{copy.start}</button>{onCreateAccount && <button type="button" className="touch-button touch-button--secondary create-account-entry" onClick={onCreateAccount}>{language === 'fil' ? 'Bagong user? Gumawa ng account' : 'New user? Create account'}</button>}</div>
  </section>
}
