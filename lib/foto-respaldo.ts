/**
 * Lectura de fotos con respaldo, para celulares donde `createImageBitmap` falla
 * (HEIC de Samsung en Chrome, fotos de 50–200 MP que agotan la memoria).
 * Solo para los álbumes de esta lista; el resto sigue con el camino de siempre.
 */
const CON_RESPALDO = new Set(['georgina-y-andres'])

export const usaRespaldo = (slug: string) => CON_RESPALDO.has(slug)

/** Algunos Android entregan los HEIC sin tipo: se reconocen por la extensión. */
export const pareceFoto = (f: File) =>
  f.type.startsWith('image/') || (!f.type && /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name))

type Fuente = { img: CanvasImageSource; w: number; h: number; soltar: () => void }

async function comoBitmap(b: Blob): Promise<Fuente> {
  const bmp = await createImageBitmap(b, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  return { img: bmp, w: bmp.width, h: bmp.height, soltar: () => bmp.close?.() }
}

function comoImagen(b: Blob): Promise<Fuente> {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(b)
    const img = new Image()
    img.onload = () => ok({ img, w: img.naturalWidth, h: img.naturalHeight, soltar: () => URL.revokeObjectURL(url) })
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la foto')) }
    img.src = url
  })
}

async function comoHeic(b: Blob): Promise<Fuente> {
  const { heicTo } = await import('heic-to')
  return comoImagen(await heicTo({ blob: b, type: 'image/jpeg', quality: 0.9 }))
}

function aJpeg(f: Fuente, lado: number, calidad: number): Promise<{ blob: Blob; canvas: HTMLCanvasElement }> {
  const escala = Math.min(1, lado / Math.max(f.w, f.h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(f.w * escala)
  canvas.height = Math.round(f.h * escala)
  canvas.getContext('2d')!.drawImage(f.img, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, mal) =>
    canvas.toBlob(b => (b ? ok({ blob: b, canvas }) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', calidad))
}

/** Abre la foto UNA vez y saca de ahí la grande y la miniatura. */
export async function reducirConRespaldo(file: File): Promise<[Blob, Blob]> {
  let error: unknown
  for (const abrir of [comoBitmap, comoImagen, comoHeic]) {
    try {
      const f = await abrir(file)
      try {
        const grande = await aJpeg(f, 2048, 0.82)
        const c = grande.canvas
        const mini = await aJpeg({ img: c, w: c.width, h: c.height, soltar: () => {} }, 480, 0.72)
        return [grande.blob, mini.blob]
      } finally { f.soltar() }
    } catch (e) { error = e }
  }
  throw error
}
