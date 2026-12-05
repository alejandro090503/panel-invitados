import { ALBUM_URL } from './album'

/**
 * "¿Estás soltero(a)?" — sección hecha a la medida de UNA invitación.
 * La invitación sube foto + JSON a Storage del Supabase del formulario
 * (fotos-clientes/solteros/<slug>/). Aquí solo se LEEN.
 *
 * Solo se activa para los eventos de esta lista: los demás paneles
 * no hacen ninguna petición ni muestran nada nuevo.
 */
const EVENTOS_CON_SOLTEROS = ['boda-hillary-e-ivan']

export function slugSolteros(urlBoda: string): string | null {
  return EVENTOS_CON_SOLTEROS.find(s => urlBoda.includes(s)) ?? null
}

export interface Soltero {
  id: string
  nombre: string
  edad: number
  foto: string
  fecha: string
  invitacion: string | null
}

const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJzam9lbHhrdGJ2bGF2Zm9vemhrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc2NDYwNTIsImV4cCI6MjA5MzIyMjA1Mn0.jZlKZuH-KXlBLl5njadkKPmOemrj9cdm92nVZxBjFHI'
const STORAGE = `${ALBUM_URL}/storage/v1`

export async function listarSolteros(slug: string): Promise<Soltero[]> {
  const dir = `solteros/${slug}`
  const r = await fetch(`${STORAGE}/object/list/fotos-clientes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ANON}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix: dir, limit: 1000, sortBy: { column: 'created_at', order: 'desc' } }),
  })
  if (!r.ok) return []
  const archivos = (await r.json()) as Array<{ name: string }>
  const jsons = archivos.filter(a => a.name.endsWith('.json'))
  const datos = await Promise.all(jsons.map(async a => {
    try {
      const res = await fetch(`${STORAGE}/object/public/fotos-clientes/${dir}/${a.name}?t=${Date.now()}`)
      if (!res.ok) return null
      const d = await res.json()
      return {
        id: a.name.replace(/\.json$/, ''),
        nombre: String(d.nombre ?? ''),
        edad: Number(d.edad) || 0,
        foto: String(d.foto ?? ''),
        fecha: String(d.fecha ?? ''),
        invitacion: d.invitacion ? String(d.invitacion) : null,
      } as Soltero
    } catch { return null }
  }))
  return datos.filter((d): d is Soltero => !!d && !!d.nombre)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export const claveNombre = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
