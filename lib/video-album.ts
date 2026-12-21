import { ALBUM_URL, ALBUM_ANON } from '@/lib/album'

/**
 * Videos en el álbum. Se activa POR EVENTO: los demás álbumes siguen solo con fotos.
 * El video se sube tal cual (sin recomprimir) con subida reanudable: si se corta la
 * señal, sigue donde se quedó. La miniatura (primer cuadro) se saca en el celular.
 */
const CON_VIDEO = new Set<string>(['boda-maria-marquez-y-carlos-morales', 'demo-historias-elysium'])
const TODOS = false

export function aceptaVideo(slug: string): boolean {
  return TODOS || CON_VIDEO.has(slug)
}

export const MAX_VIDEO_MB = 150
const MAX_VIDEO = MAX_VIDEO_MB * 1024 * 1024

const EXT_VIDEO = /\.(mp4|m4v|mov|webm|3gp)$/i

/** Lo que guarda la base: el video conserva su extensión; las fotos siempre son .jpg */
export function esVideoPath(path: string): boolean {
  return EXT_VIDEO.test(path)
}

export function esVideoArchivo(f: File): boolean {
  return f.type.startsWith('video/') || (!f.type && EXT_VIDEO.test(f.name))
}

export function videoMuyPesado(f: File): boolean {
  return f.size > MAX_VIDEO
}

/** Extensión y tipo que acepta el almacenamiento */
export function tipoVideo(f: File): { ext: string; tipo: string } {
  const ext = (f.name.match(EXT_VIDEO)?.[1] ?? '').toLowerCase()
  if (f.type === 'video/quicktime' || ext === 'mov') return { ext: 'mov', tipo: 'video/quicktime' }
  if (f.type === 'video/webm' || ext === 'webm') return { ext: 'webm', tipo: 'video/webm' }
  if (f.type === 'video/3gpp' || ext === '3gp') return { ext: '3gp', tipo: 'video/3gpp' }
  if (ext === 'm4v') return { ext: 'm4v', tipo: 'video/x-m4v' }
  return { ext: 'mp4', tipo: 'video/mp4' }
}

function lienzoABlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, mal) => c.toBlob(b => (b ? ok(b) : mal(new Error('sin miniatura'))), 'image/jpeg', 0.72))
}

/** Si el teléfono no puede leer el video (p. ej. HEVC en algunos Android), una portada sencilla. */
function portadaGenerica(): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = 480
  c.height = 640
  const g = c.getContext('2d')!
  const fondo = g.createLinearGradient(0, 0, 480, 640)
  fondo.addColorStop(0, '#3A3226')
  fondo.addColorStop(1, '#14110D')
  g.fillStyle = fondo
  g.fillRect(0, 0, 480, 640)
  g.fillStyle = 'rgba(232,207,148,.92)'
  g.beginPath()
  g.arc(240, 320, 58, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#14110D'
  g.beginPath()
  g.moveTo(222, 290)
  g.lineTo(222, 350)
  g.lineTo(272, 320)
  g.closePath()
  g.fill()
  return lienzoABlob(c)
}

/** Primer cuadro del video, a 480 px por lado. */
export async function miniaturaVideo(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.setAttribute('playsinline', '')
  v.setAttribute('muted', '')
  try {
    await new Promise<void>((ok, mal) => {
      const t = setTimeout(() => mal(new Error('tiempo')), 9000)
      v.onloadeddata = () => {
        v.onseeked = () => { clearTimeout(t); ok() }
        try { v.currentTime = Math.min(0.5, (v.duration || 1) / 3) } catch { clearTimeout(t); ok() }
      }
      v.onerror = () => { clearTimeout(t); mal(new Error('no se pudo leer')) }
      v.src = url
      v.load()
    })
    if (!v.videoWidth || !v.videoHeight) return await portadaGenerica()
    const escala = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * escala)
    c.height = Math.round(v.videoHeight * escala)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    return await lienzoABlob(c)
  } catch {
    return await portadaGenerica()
  } finally {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
}

/** Subida reanudable (TUS) de Supabase: trozos de 6 MB, reintenta si se cae la red. */
export async function subirVideo(path: string, f: File, tipo: string, onAvance: (p: number) => void): Promise<void> {
  const { Upload } = await import('tus-js-client')
  const host = ALBUM_URL.replace('.supabase.co', '.storage.supabase.co')
  await new Promise<void>((ok, mal) => {
    const up = new Upload(f, {
      endpoint: `${host}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${ALBUM_ANON}`, apikey: ALBUM_ANON, 'x-upsert': 'false' },
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: false,
      chunkSize: 6 * 1024 * 1024,
      metadata: { bucketName: 'album', objectName: path, contentType: tipo, cacheControl: '3600' },
      onProgress: (hecho, total) => onAvance(total ? hecho / total : 0),
      onError: e => mal(e),
      onSuccess: () => ok(),
    })
    up.start()
  })
}
