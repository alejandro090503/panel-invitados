'use client'
import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { Invitado } from '@/lib/supabase'
import { supabase } from '@/lib/supabase'
import { usePrefs } from '@/lib/prefs'

/*
 * El cliente registra desde su panel la respuesta que le dieron por WhatsApp o
 * llamada. Escribe lo mismo que manda la invitación (estado, cuántos y quiénes)
 * y marca `respondido_por = 'panel'`. El link del invitado sigue pudiendo
 * cambiarla (gana la última), salvo que aquí se cierre su link.
 */

interface Props {
  invitado: Invitado
  /** Nombre por nombre asignado: true si ya cuenta como confirmado */
  asignadosOk: boolean[]
  onCerrar: () => void
  onGuardado: () => void
}

export function RegistrarRespuesta({ invitado, asignadosOk, onCerrar, onGuardado }: Props) {
  const { tr } = usePrefs()
  const asignados = invitado.nombres_asignados ?? []
  const modoNombres = asignados.length > 0
  const cupo = modoNombres ? asignados.length : invitado.pases + (invitado.pases_menores || 0)
  const previos = (invitado.nombres_confirmados ?? []).filter(Boolean)

  const [asiste, setAsiste] = useState<boolean | null>(
    invitado.estado === 'confirmado' ? true : invitado.estado === 'declino' ? false : null
  )
  // Nombres asignados: quiénes van. Si aún no respondía, todos marcados.
  const [marcados, setMarcados] = useState<boolean[]>(
    invitado.estado === 'confirmado' ? asignadosOk : asignados.map(() => true)
  )
  // X pases: cuántos y el nombre de cada uno
  const [cuantos, setCuantos] = useState(() => {
    const n = invitado.estado === 'confirmado' ? (invitado.pases_confirmados || previos.length) : cupo
    return Math.min(cupo, Math.max(1, n))
  })
  const [nombres, setNombres] = useState<string[]>(() =>
    Array.from({ length: Math.max(cupo, 1) }, (_, i) => previos[i] ?? (i === 0 && cupo === 1 ? invitado.nombre : ''))
  )
  const [cerrarLink, setCerrarLink] = useState(!!invitado.bloqueado)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const inputStyle: React.CSSProperties = {
    background: 'rgb(var(--surface-rgb) / 0.9)',
    border: '1px solid rgba(168,138,75,0.35)',
    color: 'var(--ink)',
  }

  async function guardar(cambios: Record<string, unknown>) {
    setGuardando(true)
    setError('')
    const { error: err } = await supabase.from('invitados').update(cambios).eq('id', invitado.id)
    setGuardando(false)
    if (err) {
      setError(tr('No se pudo guardar. Intenta de nuevo.', 'Could not save. Please try again.'))
      return
    }
    onGuardado()
  }

  function registrar() {
    if (asiste === null) {
      setError(tr('Elige si asistirán o no.', 'Choose whether they will attend.'))
      return
    }
    const base = { respondido_por: 'panel', bloqueado: cerrarLink }
    if (!asiste) {
      // Igual que la invitación: al declinar se conservan los nombres guardados.
      void guardar({ ...base, estado: 'declino', pases_confirmados: 0 })
      return
    }
    let lista: string[]
    if (modoNombres) {
      lista = asignados.filter((_, i) => marcados[i])
      if (lista.length === 0) {
        setError(tr('Marca al menos a una persona, o elige "No asistirán".', 'Select at least one person, or choose "Not attending".'))
        return
      }
    } else {
      lista = nombres.slice(0, cuantos).map(n => n.trim())
      if (lista.some(n => !n)) {
        setError(tr('Escribe el nombre de cada persona que asistirá.', 'Write the name of each person attending.'))
        return
      }
    }
    void guardar({ ...base, estado: 'confirmado', pases_confirmados: lista.length, nombres_confirmados: lista })
  }

  function sinRespuesta() {
    void guardar({ estado: 'pendiente', pases_confirmados: 0, respondido_por: null, bloqueado: cerrarLink })
  }

  const btnEleccion = (activo: boolean, si: boolean): React.CSSProperties => activo
    ? (si
        ? { background: 'rgba(47,90,40,0.14)', color: 'var(--ok-t)', border: '1px solid rgba(47,90,40,0.45)' }
        : { background: 'rgba(184,80,66,0.10)', color: 'var(--danger)', border: '1px solid rgba(184,80,66,0.40)' })
    : { background: 'rgb(var(--surface-rgb) / 0.6)', color: 'var(--muted)', border: '1px solid rgba(168,138,75,0.22)' }

  return (
    <div className="flex flex-col gap-2.5" role="group" aria-label={tr(`Registrar respuesta de ${invitado.nombre}`, `Record response for ${invitado.nombre}`)}>
      <p className="serif font-semibold text-base leading-tight truncate" style={{ color: 'var(--ink)' }}>
        {invitado.nombre}
      </p>
      <p className="text-[11px] -mt-1.5" style={{ color: 'var(--muted)' }}>
        {tr('¿Qué te respondieron?', 'What did they answer?')}
      </p>

      <div className="flex gap-2">
        <button type="button" onClick={() => { setAsiste(true); setError('') }}
          className="flex-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95"
          style={btnEleccion(asiste === true, true)} aria-pressed={asiste === true}>
          {cupo === 1 ? tr('Asistirá', 'Attending') : tr('Asistirán', 'Attending')}
        </button>
        <button type="button" onClick={() => { setAsiste(false); setError('') }}
          className="flex-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95"
          style={btnEleccion(asiste === false, false)} aria-pressed={asiste === false}>
          {cupo === 1 ? tr('No asistirá', 'Not attending') : tr('No asistirán', 'Not attending')}
        </button>
      </div>

      {asiste === true && modoNombres && (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            {tr('Toca para quitar a quien no va', 'Tap to remove whoever is not going')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {asignados.map((n, i) => (
              <button key={i} type="button" aria-pressed={marcados[i]}
                onClick={() => setMarcados(m => m.map((v, j) => (j === i ? !v : v)))}
                className="text-[12px] px-2.5 py-1 rounded-full font-medium transition-all active:scale-95"
                style={marcados[i]
                  ? { background: 'rgba(47,90,40,0.10)', color: 'var(--ok-t)', border: '1px solid rgba(47,90,40,0.30)' }
                  : { background: 'rgba(184,80,66,0.06)', color: 'var(--danger)', border: '1px solid rgba(184,80,66,0.22)', textDecoration: 'line-through' }}>
                {n} {marcados[i] ? '✓' : '✗'}
              </button>
            ))}
          </div>
        </div>
      )}

      {asiste === true && !modoNombres && (
        <div className="flex flex-col gap-1.5">
          {cupo > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px]" style={{ color: 'var(--muted)' }}>{tr('¿Cuántos asistirán?', 'How many will attend?')}</span>
              <button type="button" onClick={() => setCuantos(c => Math.max(1, c - 1))} disabled={cuantos <= 1}
                aria-label={tr('Uno menos', 'One less')} className="btn-icono p-1 rounded-lg disabled:opacity-40"><Minus size={13} /></button>
              <span className="text-sm font-semibold w-10 text-center" style={{ color: 'var(--ink)' }}>{cuantos}/{cupo}</span>
              <button type="button" onClick={() => setCuantos(c => Math.min(cupo, c + 1))} disabled={cuantos >= cupo}
                aria-label={tr('Uno más', 'One more')} className="btn-icono p-1 rounded-lg disabled:opacity-40"><Plus size={13} /></button>
            </div>
          )}
          {Array.from({ length: cuantos }, (_, i) => (
            <input key={i} type="text" value={nombres[i] ?? ''}
              onChange={e => { const v = e.target.value; setError(''); setNombres(ns => ns.map((x, j) => (j === i ? v : x))) }}
              placeholder={tr(`Nombre de la persona ${i + 1}`, `Name of person ${i + 1}`)}
              className="w-full px-3 py-1.5 rounded-lg text-sm outline-none" style={inputStyle} />
          ))}
        </div>
      )}

      <label className="flex items-start gap-2 text-[11px] cursor-pointer" style={{ color: 'var(--muted)' }}>
        <input type="checkbox" checked={cerrarLink} onChange={e => setCerrarLink(e.target.checked)} className="mt-0.5" />
        <span>{tr('Cerrar su link: ya no podrá cambiar la respuesta desde la invitación', 'Close their link: they can no longer change the answer from the invitation')}</span>
      </label>

      {error && <p className="text-[11px]" style={{ color: 'var(--danger)' }}>{error}</p>}

      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={registrar} disabled={guardando}
          className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg, #C9A961, #A88A4B)', color: '#FFFCF6' }}>
          {guardando ? tr('Guardando…', 'Saving…') : tr('Guardar respuesta', 'Save response')}
        </button>
        <button type="button" onClick={onCerrar} disabled={guardando}
          className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 disabled:opacity-50"
          style={{ background: 'rgb(var(--surface-rgb) / 0.6)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}>
          {tr('Cancelar', 'Cancel')}
        </button>
        {invitado.estado !== 'pendiente' && (
          <button type="button" onClick={sinRespuesta} disabled={guardando}
            className="ml-auto text-[11px] underline disabled:opacity-50" style={{ color: 'var(--muted)' }}>
            {tr('Dejar sin respuesta', 'Clear response')}
          </button>
        )}
      </div>
    </div>
  )
}
