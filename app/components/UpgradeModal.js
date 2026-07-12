'use client'

import { useEffect } from 'react'
import { PRO_PRICE } from '@/lib/features'

const PRO_PERKS = [
  'Unlimited AI job matching',
  'Unlimited cover letters',
  'Unlimited contact discovery & finder',
  'Priority AI processing',
]

export default function UpgradeModal({ message, onClose }) {
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-md relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-white/80 hover:text-white text-xl font-bold leading-none transition-colors z-10"
          aria-label="Close"
        >
          ✕
        </button>

        {/* Header band */}
        <div className="px-7 pt-8 pb-7 text-white" style={{ backgroundColor: '#FF4D00' }}>
          <p className="text-xs font-black uppercase tracking-widest text-white/80">StartupHub Pro</p>
          <h2 className="text-2xl font-black mt-1">Upgrade to keep going</h2>
          <p className="text-sm font-semibold text-white/90 mt-2">
            {message || "You've hit your free monthly limit. Upgrade to Pro for unlimited access."}
          </p>
        </div>

        <div className="px-7 py-6">
          <ul className="space-y-2.5 mb-6">
            {PRO_PERKS.map((perk) => (
              <li key={perk} className="flex items-center gap-2.5 text-sm font-semibold text-zinc-700">
                <span
                  className="flex items-center justify-center w-5 h-5 rounded-full text-white text-xs shrink-0"
                  style={{ backgroundColor: '#FF4D00' }}
                >
                  ✓
                </span>
                {perk}
              </li>
            ))}
          </ul>

          <button
            className="w-full py-3.5 text-white font-black text-base rounded-xl transition-all hover:bg-orange-600 active:scale-[0.98]"
            style={{ backgroundColor: '#FF4D00' }}
            onClick={() => alert('Payments coming soon! Pro will be available shortly.')}
          >
            Upgrade to Pro — {PRO_PRICE}
          </button>
          <button
            onClick={onClose}
            className="w-full mt-2 py-2.5 text-sm font-bold text-zinc-400 hover:text-zinc-600 transition-colors"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  )
}
