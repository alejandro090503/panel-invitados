'use client'
import { useMemo, useState } from 'react'
import { FileSpreadsheet, ChevronDown } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { usePrefs } from '@/lib/prefs'
import { separarTelefono, unirTelefono } from './TelefonoInput'

/* Importar muchas invitaciones de golpe: se pega la lista copiada de Excel /
   Google Sheets (o se sube un .csv) y se agregan todas juntas. Solo se muestra
   en los paneles de IMPORTAR_SLUGS (ver GuestList). */

interface Props {
  urlBoda: string
  onAdded: () => void
  nombresMode?: boolean
  showMenores?: boolean
}

interface Fila {
  linea: number
  nombre: string
  pases: number
  menores: number
  nombres: string[]
  telefono: string
  problema: string
}

const clave = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
const esTelefono = (s: string) => s.replace(/\D/g, '').length >= 7 && !/[a-zA-ZÀ-ÿ]/.test(s)
const esNumeroChico = (s: string) => /^\s*\d{1,2}\s*$/.test(s)

function separarColumnas(linea: string): string[] {
  if (linea.includes('\t')) return linea.split('\t')
  if (linea.includes(';')) return linea.split(';')
  return linea.split(',')
}

function parsear(texto: string, nombresMode: boolean, showMenores: boolean): Fila[] {
  const filas: Fila[] = []
  texto.split(/\r?\n/).forEach((raw, idx) => {
    if (!raw.trim()) return
    const cols = separarColumnas(raw).map(c => c.trim().replace(/^"|"$/g, '').trim())
    const nombre = (cols[0] || '').replace(/\s+/g, ' ')
    // Fila de encabezados ("Nombre, Pases, WhatsApp")
    if (idx === 0 && /^(nombre|invitad|familia$|name)/i.test(nombre) && !cols.slice(1).some(esNumeroChico)) return
    let resto = cols.slice(1).filter(c => c !== '')
    let telefono = ''
    const iTel = resto.findIndex(esTelefono)
    if (iTel >= 0) {
      const { iso, local } = separarTelefono(resto[iTel])
      telefono = unirTelefono(iso, local)
      resto = resto.filter((_, i) => i !== iTel)
    }
    let pases = 1
    let menores = 0
    let nombres: string[] = []
    let problema = ''
    if (nombresMode) {
      nombres = resto
        .flatMap(c => c.split(/[,/\n]/))
        .map(s => s.trim().replace(/\s+/g, ' '))
        .filter(s => s && !esNumeroChico(s))
      pases = nombres.length
      if (!nombres.length) problema = 'Faltan los nombres de las personas'
    } else {
      const nums = resto.filter(esNumeroChico).map(n => parseInt(n, 10))
      if (nums.length) pases = nums[0]
      if (showMenores && nums.length > 1) menores = nums[1]
      if (pases < 1 || pases > 20) problema = 'Pases fuera de rango (1 a 20)'
      if (menores < 0 || menores > 20) problema = 'Menores fuera de rango'
    }
    if (!nombre) problema = 'Sin nombre'
    filas.push({ linea: idx + 1, nombre, pases, menores, nombres, telefono, problema })
  })
  return filas
}

export function ImportarLista({ urlBoda, onAdded, nombresMode = false, showMenores = false }: Props) {
  const { tr } = usePrefs()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [existentes, setExistentes] = useState<Set<string> | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')

  const url = urlBoda.trim().replace(/\/+$/, '')

  async function cargarExistentes() {
    const { data } = await supabase.from('invitados').select('nombre').eq('url_boda', url)
    setExistentes(new Set((data ?? []).map((r: { nombre: string }) => clave(r.nombre))))
  }

  function abrir() {
    const nuevo = !abierto
    setAbierto(nuevo)
    if (nuevo) cargarExistentes()
  }

  const filas = useMemo(() => {
    const base = parsear(texto, nombresMode, showMenores)
    const vistos = new Set<string>()
    return base.map(f => {
      if (f.problema) return f
      const k = clave(f.nombre)
      if (existentes?.has(k)) return { ...f, problema: 'Ya está en el panel' }
      if (vistos.has(k)) return { ...f, problema: 'Repetido en la lista' }
      vistos.add(k)
      return f
    })
  }, [texto, nombresMode, showMenores, existentes])

  const validas = filas.filter(f => !f.problema)
  const totalPases = validas.reduce((s, f) => s + f.pases + f.menores, 0)

  async function leerArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) {
      setError(tr(
        'Ese archivo es de Excel. Ábrelo, selecciona las columnas, cópialas (Ctrl+C) y pégalas en el cuadro de abajo. O guárdalo como CSV y súbelo.',
        'That is an Excel file. Open it, select the columns, copy them and paste them in the box below. Or save it as CSV and upload it.'))
      return
    }
    setError('')
    setTexto(await file.text())
  }

  async function importar() {
    if (!validas.length || guardando) return
    setGuardando(true)
    setError('')
    setMensaje('')
    try {
      const payload = validas.map(f => {
        const p: Record<string, unknown> = {
          nombre: f.nombre,
          pases: f.pases,
          pases_menores: f.menores,
          pases_confirmados: 0,
          estado: 'pendiente',
          url_boda: url,
          telefono: f.telefono || null,
        }
        if (nombresMode) p.nombres_asignados = f.nombres
        return p
      })
      for (let i = 0; i < payload.length; i += 100) {
        const { error: sbError } = await supabase.from('invitados').insert(payload.slice(i, i + 100))
        if (sbError) throw new Error(sbError.message)
      }
      // Si algún nombre se había borrado antes, se quita su lápida para que pueda confirmar.
      await supabase.from('invitados_borrados').delete().eq('url_boda', url).in('nombre', validas.map(f => f.nombre))
      setMensaje(tr(
        `Listo: se agregaron ${validas.length} invitaciones (${totalPases} pases).`,
        `Done: ${validas.length} invitations added (${totalPases} seats).`))
      setTexto('')
      await cargarExistentes()
      onAdded()
    } catch (err) {
      setError(`${tr('No se pudo guardar', 'Could not save')}: ${err instanceof Error ? err.message : ''}`)
      await cargarExistentes()
      onAdded()
    } finally {
      setGuardando(false)
    }
  }

  const ejemplo = nombresMode
    ? 'Familia López\tJuan López, Ana Pérez, Luis López\t5512345678\nTía Rosa\tRosa Martínez\t5587654321'
    : showMenores
      ? 'Familia López\t3\t1\t5512345678\nTía Rosa\t1\t0\t5587654321'
      : 'Familia López\t3\t5512345678\nTía Rosa\t1\t5587654321'

  return (
    <div className="glass rounded-2xl p-6">
      <button type="button" onClick={abrir} className="w-full flex items-center justify-between gap-2 text-left" aria-expanded={abierto}>
        <span className="serif text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
          <FileSpreadsheet size={18} strokeWidth={1.8} style={{ color: 'var(--gold-t)' }} />
          {tr('Importar lista desde Excel', 'Import list from Excel')}
        </span>
        <ChevronDown size={18} style={{ color: 'var(--muted)', transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </button>

      {abierto && (
        <div className="mt-4 space-y-3">
          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            {nombresMode
              ? tr('Copia de tu Excel o Google Sheets las columnas: Nombre de la invitación · Nombres de cada persona (separados por coma) · WhatsApp (opcional). Pégalas aquí abajo, una invitación por renglón.',
                   'Copy from Excel or Google Sheets the columns: Invitation name · Name of each person (comma separated) · WhatsApp (optional). Paste them below, one invitation per row.')
              : showMenores
                ? tr('Copia de tu Excel o Google Sheets las columnas: Nombre o familia · Pases · Menores · WhatsApp (opcional). Pégalas aquí abajo, una invitación por renglón.',
                     'Copy from Excel or Google Sheets the columns: Name or family · Seats · Children · WhatsApp (optional). Paste them below, one invitation per row.')
                : tr('Copia de tu Excel o Google Sheets las columnas: Nombre o familia · Pases · WhatsApp (opcional). Pégalas aquí abajo, una invitación por renglón.',
                     'Copy from Excel or Google Sheets the columns: Name or family · Seats · WhatsApp (optional). Paste them below, one invitation per row.')}
          </p>
          <textarea
            value={texto}
            onChange={e => { setTexto(e.target.value); setMensaje(''); setError('') }}
            rows={Math.min(14, Math.max(5, texto.split('\n').length + 1))}
            placeholder={ejemplo}
            className="w-full rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 placeholder:text-[var(--muted-3)]"
            style={{ background: 'rgb(var(--surface-rgb) / 0.85)', border: '1px solid var(--line)', color: 'var(--ink)', resize: 'vertical', fontFamily: 'inherit' }}
          />
          <label className="inline-flex items-center gap-2 text-[12px] cursor-pointer underline" style={{ color: 'var(--muted)' }}>
            <input type="file" accept=".csv,.txt,.tsv,.xls,.xlsx" onChange={leerArchivo} className="hidden" />
            {tr('o sube un archivo .csv', 'or upload a .csv file')}
          </label>

          {filas.length > 0 && (
            <div className="rounded-xl overflow-hidden" style={{ border: '1px solid var(--line)' }}>
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-[13px]">
                  <thead style={{ background: 'rgb(var(--surface-rgb) / 0.95)', color: 'var(--ink-2)' }}>
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">{tr('Invitación', 'Invitation')}</th>
                      <th className="text-center px-2 py-2 font-medium">{tr('Pases', 'Seats')}</th>
                      {showMenores && !nombresMode && <th className="text-center px-2 py-2 font-medium">{tr('Menores', 'Children')}</th>}
                      <th className="text-left px-3 py-2 font-medium">WhatsApp</th>
                      <th className="text-left px-3 py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map(f => (
                      <tr key={f.linea} style={{ borderTop: '1px solid var(--line)', color: 'var(--ink)', opacity: f.problema ? 0.6 : 1 }}>
                        <td className="px-3 py-1.5">
                          {f.nombre || '—'}
                          {nombresMode && f.nombres.length > 0 && (
                            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{f.nombres.join(', ')}</div>
                          )}
                        </td>
                        <td className="text-center px-2 py-1.5">{f.pases}</td>
                        {showMenores && !nombresMode && <td className="text-center px-2 py-1.5">{f.menores}</td>}
                        <td className="px-3 py-1.5 whitespace-nowrap">{f.telefono || '—'}</td>
                        <td className="px-3 py-1.5 text-[12px] whitespace-nowrap" style={{ color: f.problema ? 'var(--danger)' : 'var(--gold-t)' }}>
                          {f.problema ? tr(f.problema, 'Skipped') : '✓'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filas.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px]" style={{ color: 'var(--muted)' }}>
                {tr(`${validas.length} listas para agregar (${totalPases} pases)`, `${validas.length} ready to add (${totalPases} seats)`)}
                {filas.length - validas.length > 0 && tr(` · ${filas.length - validas.length} se omiten`, ` · ${filas.length - validas.length} skipped`)}
              </p>
              <button
                type="button"
                onClick={importar}
                disabled={!validas.length || guardando || !existentes}
                className="px-7 py-2.5 rounded-xl text-sm font-medium tracking-wide disabled:opacity-50 disabled:cursor-not-allowed active:scale-[.97]"
                style={{ background: 'linear-gradient(135deg, #C9A961 0%, #A88A4B 100%)', color: '#FFFCF6', boxShadow: '0 4px 14px rgba(168,138,75,0.25)' }}
              >
                {guardando ? tr('Agregando…', 'Adding…') : tr(`Agregar ${validas.length} invitaciones`, `Add ${validas.length} invitations`)}
              </button>
            </div>
          )}

          {mensaje && <p className="text-[13px]" style={{ color: 'var(--gold-t)' }}>{mensaje}</p>}
          {error && <p role="alert" className="text-xs" style={{ color: 'var(--danger)' }}>{error}</p>}
        </div>
      )}
    </div>
  )
}
