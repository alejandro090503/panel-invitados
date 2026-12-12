'use client'
// Tutorial con voz del panel Eterna (solo en los paneles de lib/pruebas.ts).
// El audio manda: el segundo en que va decide el paso. Usa una invitación de ejemplo
// que solo existe en pantalla: nunca se guarda, se envía ni se borra nada.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, X, MousePointer2, Download, Images } from 'lucide-react'
import { usePrefs } from '@/lib/prefs'
import { BotonAyuda } from './BotonAyuda'
import { mostrarSiHaceFalta } from '@/lib/tour'
import { PASOS_EN_PASES, PALABRAS_PASES } from './recorridoEternaPases'
import { PASOS_EN_NOMBRES, PALABRAS_NOMBRES } from './recorridoEternaNombres'

const MODOS = {
  pases: { audio: '/recorrido/eterna-pases.mp3', pasos: PASOS_EN_PASES, palabras: PALABRAS_PASES, visto: 'tutorial_eterna_pases_visto' },
  nombres: { audio: '/recorrido/eterna-nombres.mp3', pasos: PASOS_EN_NOMBRES, palabras: PALABRAS_NOMBRES, visto: 'tutorial_eterna_nombres_visto' },
}

/** false = sin ejemplo · 'pendiente' = recién creada · 'confirmado' = ya respondió (sale en la lista y el resumen) */
export type EstadoEjemplo = false | 'pendiente' | 'confirmado'

interface Paso {
  donde: () => Element | null | undefined
  hacer?: () => void | Promise<void>
}

const espera = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const ejemplo = () => $('[data-tour="demo"]')
const enEjemplo = (sel: string) => ejemplo()?.querySelector(sel)
const formulario = () => $('#nombre')?.closest('form')
const botonPDF = () => [...document.querySelectorAll('[data-tour="confirmados"] button')].find(b => /PDF/.test(b.textContent ?? ''))

/** Escribe en un campo como si fuera la persona, letra por letra */
async function escribir(sel: string, valor: string, ms = 70) {
  const el = $<HTMLInputElement>(sel)
  if (!el) return
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const set = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  const pon = (v: string) => { set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  if (!valor) { pon(''); return }
  for (let i = 1; i <= valor.length; i++) { pon(valor.slice(0, i)); await espera(ms) }
}

/** Subtítulos en bloques cortos, como en TikTok: corta en puntuación, pausas o cada 4 palabras */
function bloques(palabras: { w: string; s: number; e: number }[]) {
  const out: { palabras: typeof palabras; s: number; e: number }[] = []
  let actual: typeof palabras = []
  palabras.forEach((p, i) => {
    actual.push(p)
    const sig = palabras[i + 1]
    if (!sig || /[.,!?;:»]$/.test(p.w) || actual.length >= 4 || sig.s - p.e > 0.45) {
      out.push({ palabras: actual, s: actual[0].s, e: p.e })
      actual = []
    }
  })
  return out
}

const FOTOS = [1, 2, 3, 4, 5, 6].map(n => `/recorrido/album/${n}.webp`)
const FAMILIA = ['Juan Pérez', 'María Pérez', 'Óscar Pérez']

export function RecorridoEterna({ onEjemplo, evento, nombres = false }: { onEjemplo: (e: EstadoEjemplo) => void; evento: string; nombres?: boolean }) {
  const { audio: AUDIO, pasos: PASOS_EN, palabras: PALABRAS, visto: YA_VISTO } = MODOS[nombres ? 'nombres' : 'pases']
  const { tr } = usePrefs()
  const [paso, setPaso] = useState<number | null>(null)
  const [tiempo, setTiempo] = useState(0)
  const [visto, setVisto] = useState<boolean | null>(null)
  const [caja, setCaja] = useState<{ x: number; y: number; w: number; h: number; oculto?: boolean } | null>(null)
  /** Pantallas de ejemplo que se ponen encima del panel: la invitación y el álbum */
  const [capa, setCapa] = useState<null | 'invitacion' | 'album'>(null)
  const objetivo = useRef<Paso['donde'] | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const salirRef = useRef<() => void>(() => {})
  const ultimo = useRef({ t: -1, en: 0 })
  const subs = useMemo(() => bloques(PALABRAS), [PALABRAS])

  useEffect(() => {
    try { setVisto(localStorage.getItem(YA_VISTO) === '1') } catch { setVisto(true) }
    return () => audio.current?.pause()
  }, [YA_VISTO])

  // Contadores: el recuadro pasa por cada tarjeta justo cuando la voz la nombra
  // ("las invitaciones creadas, los pases generados, las personas que ya confirmaron,
  // las que siguen pendientes y las que no podrán asistir")
  const inicioContadores = useMemo(() => {
    const i0 = PALABRAS.findIndex(p => /^contadores/i.test(p.w))
    if (i0 < 0) return []
    const t: number[] = []
    for (let i = i0 + 1; i < PALABRAS.length; i++) {
      const prev = PALABRAS[i - 1].w
      if (i === i0 + 1 || /,$/.test(prev) || PALABRAS[i].w === 'y') t.push(PALABRAS[i].s - 0.15)
      if (/[.!?]$/.test(PALABRAS[i].w)) break
    }
    return t
  }, [PALABRAS])
  const contadorActual = () => {
    const cajas = $('[data-tour="resumen"]')?.firstElementChild
    const ct = audio.current?.currentTime ?? 0
    const n = inicioContadores.filter(t => ct >= t).length - 1
    return n < 0 ? $('[data-tour="resumen"]') : cajas?.children[n] ?? $('[data-tour="resumen"]')
  }

  const sinCapa = () => setCapa(null)
  const tarjeta = (estado: EstadoEjemplo = 'pendiente') => { sinCapa(); onEjemplo(estado) }

  // Un paso por cada momento de PASOS_EN (mismo orden que el audio)
  const comunes: Paso[] = [
    { donde: () => enEjemplo('a[aria-label*="WhatsApp"]')?.parentElement, hacer: () => tarjeta() },
    { donde: () => enEjemplo('a[aria-label*="WhatsApp"]'), hacer: () => tarjeta() },
    { donde: () => enEjemplo('button[aria-label^="Copiar"], button[aria-label^="Copy"]'), hacer: () => tarjeta() },
    { donde: () => enEjemplo('button[aria-label^="Editar"], button[aria-label^="Edit"]'), hacer: () => tarjeta() },
    { donde: () => enEjemplo('button[aria-label^="Eliminar"], button[aria-label^="Delete"]'), hacer: () => tarjeta() },
  ]
  const final: Paso[] = [
    { donde: () => $('[data-tour="confirmados"]'), hacer: () => tarjeta('confirmado') },
    { donde: botonPDF, hacer: () => tarjeta('confirmado') },
    { donde: contadorActual, hacer: () => tarjeta('confirmado') },
    { donde: () => $('[data-tour="album-btn"]'), hacer: () => tarjeta('confirmado') },
    { donde: () => $('[data-tour="album-demo"]'), hacer: () => setCapa('album') },
    { donde: () => null, hacer: () => { sinCapa(); onEjemplo(false) } },
  ]
  const pasos: Paso[] = nombres
    ? [
        { donde: formulario, hacer: () => onEjemplo(false) },
        { donde: () => $('#nombre'), hacer: () => escribir('#nombre', 'Familia Pérez') },
        { donde: () => $('#nombres_asignados') },
        { donde: () => $('#nombres_asignados'), hacer: () => escribir('#nombres_asignados', FAMILIA.join('\n'), 55) },
        // Una sola persona: su nombre arriba y otra vez abajo (solo para mostrarlo)
        { donde: () => $('#nombres_asignados'), hacer: async () => { await escribir('#nombre', 'Ana López', 45); await escribir('#nombres_asignados', 'Ana López', 45) } },
        { donde: () => $('#telefono')?.parentElement, hacer: async () => {
          await escribir('#nombre', 'Familia Pérez', 25); await escribir('#nombres_asignados', FAMILIA.join('\n'), 20); await escribir('#telefono', '5512345678')
        } },
        { donde: () => formulario()?.querySelector('button[type="submit"]') },
        { donde: ejemplo, hacer: () => tarjeta() },
        ...comunes,
        { donde: () => $('[data-tour="invitacion-demo"]'), hacer: () => setCapa('invitacion') },
        ...final,
      ]
    : [
        { donde: formulario, hacer: () => onEjemplo(false) },
        { donde: () => $('#nombre'), hacer: () => escribir('#nombre', 'Familia Ejemplo') },
        { donde: () => $('#pases'), hacer: () => escribir('#pases', '2') },
        { donde: () => $('#telefono')?.parentElement, hacer: () => escribir('#telefono', '5512345678') },
        { donde: () => formulario()?.querySelector('button[type="submit"]') },
        { donde: ejemplo, hacer: () => tarjeta() },
        ...comunes,
        ...final,
      ]
  const pasosRef = useRef(pasos)
  pasosRef.current = pasos

  const marcarVisto = () => {
    setVisto(true)
    try { localStorage.setItem(YA_VISTO, '1') } catch {}
  }

  /** Al salir todo queda como estaba: campos vacíos, sin ejemplo y arriba */
  const salir = useCallback(async () => {
    audio.current?.pause()
    setPaso(null); setCaja(null); setTiempo(0); setCapa(null)
    objetivo.current = null
    onEjemplo(false)
    marcarVisto()
    window.scrollTo({ top: 0, behavior: 'smooth' })
    await escribir('#nombre', ''); await escribir('#telefono', '')
    if (nombres) await escribir('#nombres_asignados', ''); else await escribir('#pases', '1')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onEjemplo, nombres])
  salirRef.current = () => { void salir() }

  function empezar() {
    const a = audio.current ?? new Audio(AUDIO)
    audio.current = a
    ultimo.current = { t: -1, en: performance.now() }
    a.currentTime = 0
    marcarVisto()
    window.scrollTo({ top: 0 })
    setPaso(0)
    // play() sale directo del toque: si no, el iPhone no deja sonar
    a.play().catch(() => salirRef.current())
  }

  const corriendo = paso !== null
  useEffect(() => {
    if (!corriendo) return
    let id = 0
    const tic = () => {
      // Vigilante: si el audio terminó, se atoró o el celular lo pausó, el tutorial se cierra solo
      const au = audio.current
      if (au) {
        const ahora = performance.now()
        if (au.currentTime !== ultimo.current.t) ultimo.current = { t: au.currentTime, en: ahora }
        const acabo = au.ended || (au.duration > 0 && au.currentTime >= au.duration - 0.15)
        if (acabo || ahora - ultimo.current.en > (au.currentTime > 0 ? 4000 : 12000)) { salirRef.current(); return }
        const ct = au.currentTime
        setTiempo(ct)
        let i = 0
        while (i + 1 < PASOS_EN.length && ct >= PASOS_EN[i + 1]) i++
        setPaso(p => (p === i ? p : i))
      }
      id = requestAnimationFrame(tic)
    }
    tic()
    return () => cancelAnimationFrame(id)
  }, [corriendo, PASOS_EN])

  useEffect(() => {
    if (paso === null) return
    const p = pasosRef.current[paso]
    let vivo = true
    ;(async () => {
      // El recuadro llega al elemento ANTES de escribir en él
      if (p.donde()) { objetivo.current = p.donde; mostrarSiHaceFalta(p.donde()) }
      await p.hacer?.()
      await espera(120)
      if (!vivo) return
      objetivo.current = p.donde
      mostrarSiHaceFalta(p.donde())
    })()
    return () => { vivo = false }
  }, [paso])

  // El recuadro sigue a su elemento mientras la pantalla se desplaza
  useEffect(() => {
    if (!corriendo) return
    let id = 0
    const seguir = () => {
      const r0 = objetivo.current?.()?.getBoundingClientRect()
      const r = r0 && { x: r0.x + window.scrollX, y: r0.y + window.scrollY, width: r0.width, height: r0.height }
      if (r && r.width) {
        setCaja(c => (c && Math.abs(c.x - r.x) < 0.5 && Math.abs(c.y - r.y) < 0.5 && Math.abs(c.w - r.width) < 0.5 && Math.abs(c.h - r.height) < 0.5 && !c.oculto ? c : { x: r.x, y: r.y, w: r.width, h: r.height }))
      } else setCaja(c => (c && !c.oculto ? { ...c, oculto: true } : c)) // sin objetivo: se desvanece
      id = requestAnimationFrame(seguir)
    }
    seguir()
    return () => cancelAnimationFrame(id)
  }, [corriendo])

  if (!corriendo) {
    if (visto === null) return null
    if (!visto) {
      return (
        <div className="fixed inset-0 flex items-center justify-center p-5" style={{ zIndex: 10000, background: 'rgba(42,34,24,0.28)', backdropFilter: 'blur(6px)' }}>
          <div className="glass rounded-3xl p-7 w-full max-w-sm text-center" style={{ background: 'rgb(var(--surface-rgb) / 0.97)' }}>
            <span className="mx-auto mb-4 w-16 h-16 rounded-full flex items-center justify-center text-white" style={{ background: 'linear-gradient(135deg, #C9A961, #A88A4B)', boxShadow: '0 8px 24px rgba(168,138,75,0.38)' }}>
              <Play size={26} fill="currentColor" />
            </span>
            <h2 className="serif text-2xl font-semibold" style={{ color: 'var(--ink)' }}>{tr('¡Empecemos con el tutorial!', 'Let’s start the tutorial!')}</h2>
            <p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>{tr('En un minuto les mostramos cómo crear y enviar sus invitaciones. Suban el volumen.', 'In one minute we’ll show you how to create and send your invitations. Turn up the volume.')}</p>
            <button type="button" onClick={empezar} className="w-full mt-6 py-3 rounded-xl text-sm font-semibold active:scale-[.98]" style={{ background: 'linear-gradient(135deg, #C9A961, #A88A4B)', color: '#FFFCF6', boxShadow: '0 4px 14px rgba(168,138,75,0.32)' }}>
              {tr('Ver tutorial', 'Watch tutorial')}
            </button>
            <button type="button" onClick={marcarVisto} className="w-full mt-2 py-2 text-xs" style={{ color: 'var(--muted)' }}>
              {tr('Ahora no', 'Not now')}
            </button>
          </div>
        </div>
      )
    }
    return <BotonAyuda texto={tr('Ver tutorial', 'Watch tutorial')} onClick={empezar} />
  }

  // Subtítulo del momento (desaparece en las pausas entre ideas)
  const sub = subs.find(b => tiempo >= b.s - 0.05 && tiempo <= b.e + 0.35)
  const respuesta = (i: number) => (tiempo >= PASOS_EN[13] + 1.2 + i * 0.9 ? (i < 2 ? 'si' : 'no') : null)

  return (
    <>
      {/* Capa invisible: durante el tutorial no se puede tocar nada por error */}
      <div className="fixed inset-0" style={{ zIndex: 80 }} />

      {/* Portada: mientras da la bienvenida, el panel se ve difuminado detrás */}
      <div aria-hidden={paso !== 0} className="fixed inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none"
        style={{ zIndex: 9000, opacity: paso === 0 ? 1 : 0, transition: 'opacity .9s ease', background: 'rgb(var(--surface-rgb) / 0.55)', backdropFilter: paso === 0 ? 'blur(14px)' : 'blur(0px)', WebkitBackdropFilter: paso === 0 ? 'blur(14px)' : 'blur(0px)' }}>
        <p className="text-[11px] uppercase tracking-[0.32em] mb-4" style={{ color: 'var(--gold-t)', animation: paso === 0 ? 'rc-sube .9s .1s both' : undefined }}>{evento}</p>
        <h2 className="serif font-semibold leading-tight" style={{ color: 'var(--ink)', fontSize: 'clamp(34px, 8vw, 64px)', animation: paso === 0 ? 'rc-sube 1s .35s both' : undefined }}>
          {tr('Bienvenidos', 'Welcome')}
        </h2>
        <p className="serif mt-2" style={{ color: 'var(--bronze-t)', fontSize: 'clamp(18px, 4.2vw, 28px)', animation: paso === 0 ? 'rc-sube 1s .8s both' : undefined }}>
          {tr('a su panel de invitados', 'to your guest panel')}
        </p>
        <span className="block mt-6 h-px w-24" style={{ background: 'linear-gradient(90deg, transparent, #C9A961, transparent)', animation: paso === 0 ? 'rc-sube 1s 1.1s both' : undefined }} />
      </div>

      {/* Ejemplos que solo existen en pantalla: la invitación que abre el invitado y el álbum */}
      {capa && (
        <div className="fixed inset-0 flex items-center justify-center p-5" style={{ zIndex: 79, background: 'rgba(42,34,24,0.30)', backdropFilter: 'blur(5px)', animation: 'rc-sube .45s ease-out both' }}>
          {capa === 'invitacion' ? (
            <div data-tour="invitacion-demo" className="glass rounded-3xl p-6 w-full max-w-sm text-center" style={{ background: 'rgb(var(--surface-rgb) / 0.98)' }}>
              <p className="text-[10px] uppercase tracking-[0.22em]" style={{ color: 'var(--gold-t)' }}>{tr('Esta invitación es para', 'This invitation is for')}</p>
              <p className="serif text-2xl font-semibold mt-1" style={{ color: 'var(--ink)' }}>Familia Pérez</p>
              <div className="mt-5 space-y-3 text-left">
                {FAMILIA.map((n, i) => {
                  const r = respuesta(i)
                  return (
                    <div key={n} className="rounded-2xl px-3.5 py-3" style={{ background: 'rgba(168,138,75,0.07)', border: '1px solid rgba(168,138,75,0.22)' }}>
                      <p className="text-sm font-medium" style={{ color: 'var(--ink)' }}>{n}</p>
                      <div className="flex gap-2 mt-2">
                        <span className="flex-1 text-center text-xs font-semibold py-1.5 rounded-lg transition-all duration-300" style={r === 'si' ? { background: '#6B9B64', color: '#fff' } : { border: '1px solid rgba(107,155,100,0.4)', color: 'var(--ok-t)' }}>{tr('Sí asistiré', 'I will attend')}</span>
                        <span className="flex-1 text-center text-xs font-semibold py-1.5 rounded-lg transition-all duration-300" style={r === 'no' ? { background: '#B85042', color: '#fff' } : { border: '1px solid rgba(184,80,66,0.35)', color: 'var(--err-t)' }}>{tr('No asistiré', 'I will not attend')}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="glass rounded-3xl p-5 w-full max-w-md" style={{ background: 'rgb(var(--surface-rgb) / 0.98)' }}>
              <div className="flex items-center justify-between gap-3">
                <p className="serif text-xl font-semibold flex items-center gap-2" style={{ color: 'var(--ink)' }}><Images size={18} style={{ color: 'var(--gold-t)' }} />{tr('Álbum de fotos', 'Photo album')}</p>
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium" style={{ background: 'linear-gradient(135deg, #C9A961, #A88A4B)', color: '#FFFCF6' }}><Download size={13} />ZIP</span>
              </div>
              <ul data-tour="album-demo" className="grid grid-cols-3 gap-1.5 mt-4">
                {FOTOS.map((f, i) => (
                  <li key={f} className="aspect-square rounded-lg overflow-hidden" style={{ animation: `rc-sube .5s ${0.15 + i * 0.12}s both` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f} alt="" className="w-full h-full object-cover" />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {caja && paso !== 0 && createPortal(
        <>
          <div aria-hidden="true" className="absolute pointer-events-none rounded-2xl recorrido-foco" style={{
            zIndex: 81, opacity: caja.oculto ? 0 : 1, left: caja.x - 7, top: caja.y - 7, width: caja.w + 14, height: caja.h + 14,
          }} />
          <MousePointer2 aria-hidden="true" size={30} fill="#2A2218" color="#fff" className="absolute pointer-events-none" style={{
            zIndex: 82, opacity: caja.oculto ? 0 : 1, left: caja.x + Math.min(caja.w * 0.7, caja.w - 8), top: caja.y + caja.h * 0.6,
            transition: 'left .85s cubic-bezier(.65,0,.35,1), top .85s cubic-bezier(.65,0,.35,1), opacity .4s ease', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.3))',
          }} />
        </>,
        document.body,
      )}
      <style>{`.recorrido-foco{border:3px solid #F59E0B;box-shadow:0 0 0 5px rgba(245,158,11,.22),0 0 26px rgba(245,158,11,.55);transition:left .75s cubic-bezier(.65,0,.35,1),top .75s cubic-bezier(.65,0,.35,1),width .75s cubic-bezier(.65,0,.35,1),height .75s cubic-bezier(.65,0,.35,1),opacity .4s ease;animation:recorrido-pulso 1.6s ease-in-out infinite}
@keyframes recorrido-pulso{50%{box-shadow:0 0 0 9px rgba(245,158,11,.10),0 0 34px rgba(245,158,11,.7)}}
.tt-sub{font:900 clamp(24px,6vw,38px)/1.18 system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff;-webkit-text-stroke:7px #111;paint-order:stroke fill;letter-spacing:-.01em;text-shadow:0 4px 14px rgba(0,0,0,.35)}
.tt-pal{display:inline-block;margin:0 .14em;transition:transform .12s,color .12s}
.tt-on{color:#E9C46A;transform:scale(1.1)}
@keyframes rc-sube{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes tt-entra{from{opacity:0;transform:translateY(10px) scale(.94)}to{opacity:1;transform:none}}`}</style>

      {/* Subtítulos estilo TikTok */}
      <div aria-live="polite" className="fixed left-0 right-0 pointer-events-none text-center px-5" style={{ zIndex: 10001, bottom: 'max(96px, 13vh)' }}>
        {sub && (
          <p key={sub.s} className="tt-sub mx-auto max-w-2xl" style={{ animation: 'tt-entra .18s ease-out' }}>
            {sub.palabras.map((p, i) => (
              <span key={i} className={`tt-pal ${tiempo >= p.s && tiempo < (sub.palabras[i + 1]?.s ?? sub.e + 0.35) ? 'tt-on' : ''}`}>{p.w}</span>
            ))}
          </p>
        )}
      </div>

      <button type="button" onClick={salir} aria-label={tr('Salir del tutorial', 'Exit tutorial')}
        className="fixed top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center text-white"
        style={{ zIndex: 10002, background: 'rgba(17,17,17,0.55)', backdropFilter: 'blur(6px)' }}>
        <X size={18} />
      </button>
    </>
  )
}
