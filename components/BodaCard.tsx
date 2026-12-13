'use client'
import { useState, useEffect } from 'react'
import { Copy, Check, ExternalLink, Users, Trash2, KeyRound, RefreshCw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cambiarClaveAlbum } from '@/lib/album'
import { mensajeClave } from '@/lib/mensajeClave'
import type { Boda, Invitado } from '@/lib/supabase'

interface Props {
  boda: Boda
  onDeleted: () => void
}

export function BodaCard({ boda, onDeleted }: Props) {
  const [copied, setCopied] = useState<'panel' | 'pass' | 'mensaje' | null>(null)
  /** Contraseña recién cambiada: se queda a la vista para mandarla al cliente */
  const [nueva, setNueva] = useState<{ clave: string; anterior: string; albumOk: boolean } | null>(null)
  const [cambiando, setCambiando] = useState(false)
  const [stats, setStats] = useState({ total: 0, confirmados: 0, pendientes: 0 })

  const panelUrl = typeof window !== 'undefined' ? `${window.location.origin}/${boda.slug}` : ''

  useEffect(() => {
    async function loadStats() {
      const { data } = await supabase
        .from('invitados')
        .select('estado')
        .eq('url_boda', boda.url_boda)
      if (!data) return
      const invitados = data as Pick<Invitado, 'estado'>[]
      setStats({
        total: invitados.length,
        confirmados: invitados.filter(i => i.estado === 'confirmado').length,
        pendientes: invitados.filter(i => i.estado === 'pendiente').length,
      })
    }
    loadStats()
  }, [boda.url_boda])

  async function copyText(text: string, type: 'panel' | 'pass' | 'mensaje') {
    await navigator.clipboard.writeText(text)
    setCopied(type)
    setTimeout(() => setCopied(null), 2000)
  }

  async function deleteBoda() {
    if (!confirm(`¿Eliminar el panel de ${boda.nombre}? Los invitados también se borrarán.`)) return
    const { data, error } = await supabase.rpc('panel_borrar_evento', { p_id: boda.id })
    if (error || !data?.ok) {
      alert('No se pudo eliminar el panel. Vuelve a entrar e intenta de nuevo.')
      return
    }
    onDeleted()
  }

  async function nuevaClave() {
    if (!confirm(
      `¿Crear una contraseña nueva para ${boda.nombre}? La actual deja de servir y se cierran las sesiones abiertas. Al terminar podrás copiar el mensaje para el cliente.`
    )) return
    setCambiando(true)
    const { data, error } = await supabase.rpc('panel_nueva_clave', { p_id: boda.id })
    if (error || !data?.ok) {
      setCambiando(false)
      alert('No se pudo cambiar la contraseña. Vuelve a entrar e intenta de nuevo.')
      return
    }
    const { clave, anterior } = data as { clave: string; anterior: string }
    const albumOk = await cambiarClaveAlbum(boda.slug, anterior, clave)
    setNueva({ clave, anterior, albumOk })
    setCambiando(false)
    onDeleted()
  }

  async function reintentarAlbum() {
    if (!nueva) return
    setCambiando(true)
    const albumOk = await cambiarClaveAlbum(boda.slug, nueva.anterior, nueva.clave)
    setNueva({ ...nueva, albumOk })
    setCambiando(false)
  }

  return (
    <div className="glass-sm rounded-2xl p-5 animate-in">
      {/* Header */}
      <div className="flex items-start justify-between mb-3 gap-3">
        <div className="min-w-0">
          <h3 className="serif font-semibold text-lg leading-tight" style={{ color: 'var(--ink)' }}>
            {boda.nombre}
          </h3>
          <p className="text-xs mt-1 font-mono truncate max-w-[260px]" style={{ color: 'var(--muted)' }}>
            /{boda.slug}
          </p>
        </div>
        <a
          href={boda.url_boda}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir invitación de ${boda.nombre}`}
          className="p-2 rounded-xl transition-all duration-200 shrink-0"
          style={{ color: 'var(--muted)' }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--gold-t)'; e.currentTarget.style.background = 'rgba(168,138,75,0.10)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--muted)'; e.currentTarget.style.background = 'transparent' }}
        >
          <ExternalLink size={15} strokeWidth={1.8} />
        </a>
      </div>

      {/* Stats */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-4 text-xs">
        <div className="flex items-center gap-1.5" style={{ color: 'var(--ink-2)' }}>
          <Users size={13} strokeWidth={2} style={{ color: 'var(--gold-t)' }} />
          <span><strong className="font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>{stats.total}</strong> invitaciones</span>
        </div>
        <div className="tabular-nums" style={{ color: 'var(--ok-t)' }}>
          <strong className="font-semibold">{stats.confirmados}</strong> confirmadas
        </div>
        <div className="tabular-nums" style={{ color: 'var(--warn-t)' }}>
          <strong className="font-semibold">{stats.pendientes}</strong> pendientes
        </div>
      </div>

      {/* Acciones */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => copyText(panelUrl, 'panel')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
          style={
            copied === 'panel'
              ? { background: 'rgba(107,155,100,0.14)', color: 'var(--ok-t)', border: '1px solid rgba(107,155,100,0.30)' }
              : { background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }
          }
        >
          {copied === 'panel'
            ? <><Check size={13} /> Copiado</>
            : <><Copy size={13} /> Copiar link del panel</>
          }
        </button>

        <button
          onClick={() => copyText(boda.password, 'pass')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
          style={
            copied === 'pass'
              ? { background: 'rgba(107,155,100,0.14)', color: 'var(--ok-t)', border: '1px solid rgba(107,155,100,0.30)' }
              : { background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }
          }
        >
          {copied === 'pass'
            ? <><Check size={13} /> Copiado</>
            : <><KeyRound size={13} /> Copiar contraseña</>
          }
        </button>

        <button
          onClick={nuevaClave}
          disabled={cambiando}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95 disabled:opacity-50"
          style={{ background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}
        >
          <RefreshCw size={13} /> Nueva contraseña
        </button>

        <button
          onClick={deleteBoda}
          aria-label={`Eliminar panel de ${boda.nombre}`}
          className="p-2 rounded-xl transition-all duration-200 active:scale-95 ml-auto"
          style={{ color: 'var(--muted)' }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.background = 'rgba(184,80,66,0.08)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--muted)'; e.currentTarget.style.background = 'transparent' }}
        >
          <Trash2 size={14} strokeWidth={1.8} />
        </button>
      </div>

      {nueva && (
        <div
          role="status"
          className="mt-3 rounded-xl px-4 py-3 text-xs space-y-2"
          style={{ background: 'rgba(168,138,75,0.07)', border: '1px solid rgba(168,138,75,0.18)', color: 'var(--ink)' }}
        >
          <p>Contraseña nueva: <span className="font-mono">{nueva.clave}</span></p>
          {!nueva.albumOk && (
            <p style={{ color: 'var(--warn-t)' }}>
              La clave del álbum de fotos no se actualizó: el cliente no podrá ver sus fotos hasta corregirla.{' '}
              <button type="button" onClick={reintentarAlbum} disabled={cambiando} className="underline">Reintentar</button>
            </p>
          )}
          <button
            type="button"
            onClick={() => copyText(mensajeClave(boda.nombre, panelUrl, nueva.clave), 'mensaje')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
            style={{ background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}
          >
            {copied === 'mensaje'
              ? <><Check size={13} /> Copiado</>
              : <><Copy size={13} /> Copiar mensaje para el cliente</>
            }
          </button>
        </div>
      )}
    </div>
  )
}
