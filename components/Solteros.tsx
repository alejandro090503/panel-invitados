'use client'
import { useState } from 'react'
import { Heart, X } from 'lucide-react'
import type { Soltero } from '@/lib/solteros'
import { usePrefs } from '@/lib/prefs'

/* Sección "Solteros" — solo la pintan los eventos de lib/solteros.ts */

function Foto({ s, size, onOpen }: { s: Soltero; size: number; onOpen: (s: Soltero) => void }) {
  return (
    <button type="button" onClick={() => onOpen(s)} aria-label={s.nombre}
      className="shrink-0 rounded-full overflow-hidden transition-transform active:scale-95"
      style={{ width: size, height: size, border: '2px solid rgba(168,138,75,0.45)' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.foto} alt="" className="w-full h-full object-cover" loading="lazy" />
    </button>
  )
}

function Visor({ s, onClose }: { s: Soltero | null; onClose: () => void }) {
  const { tr } = usePrefs()
  if (!s) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(20,16,10,0.82)' }} onClick={onClose}>
      <div className="relative max-w-sm w-full" onClick={e => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label={tr('Cerrar', 'Close')}
          className="absolute -top-3 -right-3 w-9 h-9 rounded-full flex items-center justify-center"
          style={{ background: '#FFFCF6', color: 'var(--ink)' }}><X size={18} /></button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.foto} alt={s.nombre} className="w-full rounded-2xl" />
        <p className="serif text-xl text-center mt-3" style={{ color: '#FFFCF6' }}>{s.nombre} · {s.edad} {tr('años', 'y/o')}</p>
        {s.invitacion && <p className="text-xs text-center mt-1" style={{ color: 'rgba(255,252,246,0.7)' }}>{tr('Invitación', 'Invitation')}: {s.invitacion}</p>}
      </div>
    </div>
  )
}

/** Listado completo, debajo de la lista de confirmados */
export function SolterosSeccion({ solteros }: { solteros: Soltero[] }) {
  const { tr } = usePrefs()
  const [abierto, setAbierto] = useState(true)
  const [visor, setVisor] = useState<Soltero | null>(null)
  return (
    <section className="glass rounded-3xl px-5 py-5" aria-label={tr('Solteros', 'Singles')}>
      <button type="button" onClick={() => setAbierto(a => !a)} className="w-full flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <Heart size={16} style={{ color: 'var(--gold-t)' }} />
          <span className="serif text-lg font-semibold" style={{ color: 'var(--ink)' }}>{tr('Solteros', 'Singles')}</span>
          <span className="text-xs tabular-nums px-2 py-0.5 rounded-full" style={{ background: 'rgba(168,138,75,0.12)', color: 'var(--gold-t)' }}>{solteros.length}</span>
        </span>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>{abierto ? tr('Ocultar', 'Hide') : tr('Ver', 'Show')}</span>
      </button>
      {abierto && (solteros.length === 0 ? (
        <p className="text-sm mt-3" style={{ color: 'var(--muted)' }}>
          {tr('Aún nadie ha dejado sus datos en la sección "¿Estás soltero(a)?" de tu invitación.', 'No one has left their details in the "Are you single?" section yet.')}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
          {solteros.map(s => (
            <div key={s.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: 'rgb(var(--surface-rgb) / 0.55)', border: '1px solid rgba(168,138,75,0.18)' }}>
              <Foto s={s} size={52} onOpen={setVisor} />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{s.nombre}</p>
                <p className="text-xs" style={{ color: 'var(--bronze-t)' }}>{s.edad} {tr('años', 'years old')}</p>
                {s.invitacion && <p className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>{tr('Invitación', 'Invitation')}: {s.invitacion}</p>}
              </div>
            </div>
          ))}
        </div>
      ))}
      <Visor s={visor} onClose={() => setVisor(null)} />
    </section>
  )
}

/** Franja dentro de la tarjeta del invitado que dejó sus datos */
export function SolterosEnTarjeta({ solteros }: { solteros: Soltero[] }) {
  const { tr } = usePrefs()
  const [visor, setVisor] = useState<Soltero | null>(null)
  if (!solteros.length) return null
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {solteros.map(s => (
        <div key={s.id} className="flex items-center gap-2 rounded-full pl-1 pr-3 py-1" style={{ background: 'rgba(196,120,140,0.10)', border: '1px solid rgba(196,120,140,0.30)' }}>
          <Foto s={s} size={28} onOpen={setVisor} />
          <span className="text-xs" style={{ color: 'var(--ink)' }}>
            <Heart size={11} className="inline -mt-0.5 mr-1" style={{ color: '#C4788C' }} />
            {tr('Soltero(a)', 'Single')}: <b>{s.nombre}</b>, {s.edad}
          </span>
        </div>
      ))}
      <Visor s={visor} onClose={() => setVisor(null)} />
    </div>
  )
}
