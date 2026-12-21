'use client'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { Camera, ImagePlus, Check, Clock, Lock, AlertCircle, CirclePlay } from 'lucide-react'
import { albumDb, infoAlbum, infoHistorias, fechaBonita, type InfoAlbum, type InfoHistorias } from '@/lib/album'
import { pareceFoto, reducirConRespaldo, usaRespaldo } from '@/lib/foto-respaldo'
import { aceptaVideo, esVideoArchivo, videoMuyPesado, tipoVideo, miniaturaVideo, subirVideo, MAX_VIDEO_MB } from '@/lib/video-album'
import HistoriasAlbum from '@/components/HistoriasAlbum'
import { usePrefs } from '@/lib/prefs'

/** Reduce la foto en el celular antes de subirla: sube rápido aunque haya mala señal. */
async function reducir(file: File, lado: number, calidad: number): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * escala)
  const h = Math.round(bmp.height * escala)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  return new Promise((ok, mal) => canvas.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', calidad))
}

const MAX_POR_VEZ = 30

function resumen(fotos: number, videos: number, l: 'es' | 'en'): string {
  const f = l === 'es' ? (fotos === 1 ? '1 foto' : `${fotos} fotos`) : (fotos === 1 ? '1 photo' : `${fotos} photos`)
  const v = l === 'es' ? (videos === 1 ? '1 video' : `${videos} videos`) : (videos === 1 ? '1 video' : `${videos} videos`)
  const enviados = l === 'es' ? (fotos + videos === 1 ? (fotos ? 'enviada.' : 'enviado.') : 'enviados.') : 'sent.'
  if (!fotos) return `${v} ${enviados}`
  return `${f} ${l === 'es' ? 'y' : 'and'} ${v} ${enviados}`
}

export default function SubirFotosPage() {
  const { slug } = useParams<{ slug: string }>()
  const { tr, idioma } = usePrefs()
  const [info, setInfo] = useState<InfoAlbum | null | undefined>(undefined)
  const [nombre, setNombre] = useState('')
  const [subiendo, setSubiendo] = useState<{ hechas: number; total: number; avance?: number } | null>(null)
  const [videosListos, setVideosListos] = useState(0)
  const [pesados, setPesados] = useState(0)
  const [listas, setListas] = useState(0)
  const [errores, setErrores] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  const [historias, setHistorias] = useState<InfoHistorias | null>(null)
  const [viendo, setViendo] = useState<{ paths: string[]; nonce: number } | null>(null)
  const [fallidas, setFallidas] = useState(0)
  const galeria = useRef<HTMLInputElement>(null)
  const camara = useRef<HTMLInputElement>(null)

  useEffect(() => {
    infoAlbum(slug).then(setInfo)
    infoHistorias(slug).then(setHistorias)
    try { setNombre(localStorage.getItem('album_nombre') ?? '') } catch {}
  }, [slug])

  async function subir(files: FileList | null) {
    if (!files || !files.length || !info) return
    const conVideo = aceptaVideo(slug)
    const esFoto = (f: File) => (usaRespaldo(slug) ? pareceFoto(f) : f.type.startsWith('image/'))
    const validos = Array.from(files).filter(f => esFoto(f) || (conVideo && esVideoArchivo(f)))
    const muyPesados = conVideo ? validos.filter(f => esVideoArchivo(f) && videoMuyPesado(f)).length : 0
    const lista = validos.filter(f => !(conVideo && esVideoArchivo(f) && videoMuyPesado(f))).slice(0, MAX_POR_VEZ)
    setPesados(muyPesados)
    if (!lista.length) {
      if (galeria.current) galeria.current.value = ''
      if (camara.current) camara.current.value = ''
      return
    }
    if (files.length > MAX_POR_VEZ) setAviso(tr(`Se suben ${MAX_POR_VEZ} a la vez; después puedes elegir más.`, `Up to ${MAX_POR_VEZ} at a time; you can add more after.`))
    else setAviso(null)
    try { localStorage.setItem('album_nombre', nombre) } catch {}
    if (usaRespaldo(slug)) setErrores(0)
    setSubiendo({ hechas: 0, total: lista.length })
    const db = albumDb()
    let ok = 0
    let mal = 0
    let vids = 0
    const subidas: string[] = []
    for (const f of lista) {
      try {
        if (conVideo && esVideoArchivo(f)) {
          const { ext, tipo } = tipoVideo(f)
          const id = crypto.randomUUID()
          const path = `${slug}/${id}.${ext}`
          const thumb = `${slug}/t/${id}.jpg`
          const mini = await miniaturaVideo(f)
          const hechas = ok + mal
          await subirVideo(path, f, tipo, p => setSubiendo({ hechas, total: lista.length, avance: p }))
          const b = await db.storage.from('album').upload(thumb, mini, { contentType: 'image/jpeg', upsert: false })
          if (b.error) throw b.error
          const r = await db.rpc('album_registrar', { p_slug: slug, p_path: path, p_thumb: thumb, p_invitado: nombre })
          if (r.error) throw r.error
          subidas.push(path)
          ok++
          vids++
          setSubiendo({ hechas: ok + mal, total: lista.length })
          continue
        }
        const [grande, mini] = usaRespaldo(slug)
          ? await reducirConRespaldo(f)
          : await Promise.all([reducir(f, 2048, 0.82), reducir(f, 480, 0.72)])
        const id = crypto.randomUUID()
        const path = `${slug}/${id}.jpg`
        const thumb = `${slug}/t/${id}.jpg`
        const a = await db.storage.from('album').upload(path, grande, { contentType: 'image/jpeg', upsert: false })
        if (a.error) throw a.error
        const b = await db.storage.from('album').upload(thumb, mini, { contentType: 'image/jpeg', upsert: false })
        if (b.error) throw b.error
        const r = await db.rpc('album_registrar', { p_slug: slug, p_path: path, p_thumb: thumb, p_invitado: nombre })
        if (r.error) throw r.error
        subidas.push(path)
        ok++
      } catch {
        mal++
      }
      setSubiendo({ hechas: ok + mal, total: lista.length })
    }
    setListas(n => n + ok)
    setVideosListos(n => n + vids)
    setErrores(n => n + mal)
    setSubiendo(null)
    if (galeria.current) galeria.current.value = ''
    if (camara.current) camara.current.value = ''
    setFallidas(mal)
    if (historias?.activa && ok > 0) {
      setViendo({ paths: subidas, nonce: Date.now() })
      infoHistorias(slug).then(setHistorias)
    }
  }

  function cerrarHistorias() {
    setViendo(null)
    setFallidas(0)
    infoHistorias(slug).then(setHistorias)
  }

  if (info === undefined) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div className="w-9 h-9 rounded-full border-2 animate-spin" style={{ borderColor: 'rgba(168,138,75,0.25)', borderTopColor: 'var(--gold-t)' }} />
      </div>
    )
  }

  const cerrado = !info || info.estado !== 'abierto'
  const verHistorias = historias?.activa && historias.total > 0 && (
    <button
      type="button"
      onClick={() => setViendo({ paths: [], nonce: Date.now() })}
      className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-[15px] font-semibold cursor-pointer"
      style={{ border: '1.5px solid var(--gold-t)', color: 'var(--gold-t)', background: 'rgb(var(--surface-rgb) / 0.6)' }}
    >
      <CirclePlay size={19} />{tr('Ver las historias', 'View the stories')} ({historias.total})
    </button>
  )

  return (
    <>
    <main className="min-h-dvh flex items-center justify-center px-4 py-10">
      <div className="glass rounded-3xl p-7 sm:p-9 w-full max-w-md animate-in text-center">
        <p className="text-[10px] uppercase tracking-[0.28em]" style={{ color: 'var(--gold-t)' }}>
          {tr('Álbum de fotos', 'Photo album')}
        </p>
        <h1 className="serif text-3xl font-semibold mt-2" style={{ color: 'var(--ink)' }}>
          {info?.nombre ?? tr('Álbum no encontrado', 'Album not found')}
        </h1>
        {info && (
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>{fechaBonita(info.fecha_evento, idioma)}</p>
        )}

        {cerrado ? (
          <div className="mt-8 rounded-2xl px-5 py-6" style={{ background: 'rgb(var(--surface-rgb) / 0.7)', border: '1px solid var(--line)' }}>
            {info?.estado === 'antes' ? (
              <>
                <Clock size={26} className="mx-auto" style={{ color: 'var(--gold-t)' }} />
                <p className="mt-3 text-[15px]" style={{ color: 'var(--ink)' }}>
                  {tr('El álbum se habilita el día del evento.', 'The album opens on the day of the event.')}
                </p>
                <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                  {tr('Regresa aquí y sube todas tus fotos de la noche.', 'Come back here and upload all your photos from the night.')}
                </p>
              </>
            ) : (
              <>
                <Lock size={24} className="mx-auto" style={{ color: 'var(--muted)' }} />
                <p className="mt-3 text-[15px]" style={{ color: 'var(--ink)' }}>
                  {info ? tr('El álbum ya cerró. ¡Gracias por compartir!', 'The album is closed. Thank you for sharing!') : tr('Verifica que el enlace sea correcto.', 'Please check the link.')}
                </p>
              </>
            )}
            {verHistorias && <div className="mt-5">{verHistorias}</div>}
          </div>
        ) : (
          <>
            <p className="mt-5 text-[15px]" style={{ color: 'var(--ink)' }}>
              {aceptaVideo(slug)
                ? (historias?.activa
                  ? tr('Comparte las fotos y videos que tomaste. Todos los invitados podrán verlos en las historias.', 'Share the photos and videos you took. All guests will be able to see them in the stories.')
                  : tr('Comparte las fotos y videos que tomaste. Los novios los recibirán todos.', 'Share the photos and videos you took. The couple will receive them all.'))
                : historias?.activa
                ? tr('Comparte las fotos que tomaste. Todos los invitados podrán verlas en las historias.', 'Share the photos you took. All guests will be able to see them in the stories.')
                : tr('Comparte las fotos que tomaste. Los novios las recibirán todas.', 'Share the photos you took. The couple will receive them all.')}
            </p>

            <label className="block text-left mt-6">
              <span className="block text-xs uppercase tracking-wider mb-1.5" style={{ color: 'var(--muted)' }}>
                {tr('Tu nombre (opcional)', 'Your name (optional)')}
              </span>
              <input
                value={nombre}
                onChange={e => setNombre(e.target.value)}
                maxLength={60}
                autoComplete="name"
                placeholder={tr('Para que sepan de quién son', 'So they know who sent them')}
                className="w-full rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2"
                style={{ background: 'rgb(var(--surface-rgb) / 0.85)', border: '1px solid var(--line)', color: 'var(--ink)' }}
              />
            </label>

            <input ref={galeria} type="file" accept={aceptaVideo(slug) ? 'image/*,video/*' : 'image/*'} multiple hidden onChange={e => subir(e.target.files)} />
            <input ref={camara} type="file" accept={aceptaVideo(slug) ? 'image/*,video/*' : 'image/*'} capture="environment" hidden onChange={e => subir(e.target.files)} />

            <div className="grid gap-3 mt-5">
              <button
                type="button"
                disabled={!!subiendo}
                onClick={() => galeria.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-4 text-base font-semibold text-white disabled:opacity-60 cursor-pointer"
                style={{ background: 'linear-gradient(135deg, #C9A961 0%, #A88A4B 100%)', boxShadow: '0 8px 22px rgba(168,138,75,0.28)' }}
              >
                <ImagePlus size={20} />{aceptaVideo(slug) ? tr('Elegir fotos o videos', 'Choose photos or videos') : tr('Elegir fotos', 'Choose photos')}
              </button>
              <button
                type="button"
                disabled={!!subiendo}
                onClick={() => camara.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-[15px] font-medium disabled:opacity-60 cursor-pointer"
                style={{ border: '1px solid var(--line)', color: 'var(--ink)', background: 'rgb(var(--surface-rgb) / 0.6)' }}
              >
                <Camera size={18} />{aceptaVideo(slug) ? tr('Tomar foto o video', 'Take a photo or video') : tr('Tomar una foto', 'Take a photo')}
              </button>
              {verHistorias}
            </div>

            <div aria-live="polite" className="mt-5 min-h-[44px]">
              {subiendo && (
                <div>
                  <p className="text-sm" style={{ color: 'var(--ink)' }}>
                    {tr('Subiendo', 'Uploading')} {subiendo.hechas} / {subiendo.total}…
                    {subiendo.avance != null && ` ${Math.round(subiendo.avance * 100)}%`}
                  </p>
                  <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--line)' }}>
                    <div className="h-full transition-all" style={{ width: `${((subiendo.hechas + (subiendo.avance ?? 0)) / subiendo.total) * 100}%`, background: 'var(--gold-t)' }} />
                  </div>
                </div>
              )}
              {!subiendo && listas > 0 && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--ok-t)' }}>
                  <Check size={16} />
                  {videosListos > 0
                    ? tr(`¡Listo! ${resumen(listas - videosListos, videosListos, 'es')} Gracias.`, `Done! ${resumen(listas - videosListos, videosListos, 'en')} Thank you.`)
                    : listas === 1 ? tr('¡1 foto enviada! Gracias.', '1 photo sent! Thank you.') : tr(`¡${listas} fotos enviadas! Gracias.`, `${listas} photos sent! Thank you.`)}
                </p>
              )}
              {!subiendo && errores > 0 && (
                <p className="inline-flex items-center gap-1.5 text-sm mt-1" style={{ color: 'var(--err-t)' }}>
                  <AlertCircle size={15} />
                  {tr(`${errores} no se pudieron subir. Intenta de nuevo con esas.`, `${errores} could not be uploaded. Please try those again.`)}
                </p>
              )}
              {!subiendo && errores > 0 && usaRespaldo(slug) && (
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                  {tr('Si la foto está guardada en la nube, ábrela primero en tu galería para que se descargue. También puedes subir una captura de pantalla de la foto.', 'If the photo is stored in the cloud, open it in your gallery first so it downloads. You can also upload a screenshot of the photo.')}
                </p>
              )}
              {!subiendo && pesados > 0 && (
                <p className="text-xs mt-1" style={{ color: 'var(--err-t)' }}>
                  {pesados === 1
                    ? tr(`1 video pesa más de ${MAX_VIDEO_MB} MB. Recórtalo o elige uno más corto.`, `1 video is over ${MAX_VIDEO_MB} MB. Trim it or choose a shorter one.`)
                    : tr(`${pesados} videos pesan más de ${MAX_VIDEO_MB} MB. Recórtalos o elige unos más cortos.`, `${pesados} videos are over ${MAX_VIDEO_MB} MB. Trim them or choose shorter ones.`)}
                </p>
              )}
              {aviso && <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{aviso}</p>}
            </div>
          </>
        )}

        <p className="text-xs mt-8" style={{ color: 'var(--gold-t)', opacity: 0.6 }}>© {new Date().getFullYear()} Elysium Invitaciones</p>
      </div>
    </main>
    {viendo && (
      <HistoriasAlbum
        slug={slug}
        cancion={historias?.cancion ?? null}
        puedeSubir={!cerrado}
        conVideo={aceptaVideo(slug)}
        subiendo={subiendo}
        fallidas={fallidas}
        nuevas={viendo}
        onAgregar={() => galeria.current?.click()}
        onCerrar={cerrarHistorias}
      />
    )}
    </>
  )
}
