import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { leerToken } from './token'

export type EstadoInvitado = 'pendiente' | 'confirmado' | 'declino'

export interface Boda {
  id: string
  slug: string
  nombre: string
  url_boda: string
  password: string
  borrado_definitivo: boolean
  created_at: string
}

export interface Invitado {
  id: string
  nombre: string
  pases: number
  pases_menores: number
  pases_confirmados: number
  nombres_confirmados: string[] | null
  nombres_asignados: string[] | null
  telefono: string | null
  estado: EstadoInvitado
  /** Quién registró la última respuesta: 'panel' | 'invitado' | 'invitado_cambio' */
  respondido_por?: string | null
  /** Link cerrado: la invitación ya no puede cambiar su respuesta */
  bloqueado?: boolean
  url_boda: string
  created_at: string
}

let _client: SupabaseClient | null = null

/** Cada petición lleva la sesión del panel que se está viendo; la base decide qué puede leer o cambiar */
const fetchConSesion: typeof fetch = (entrada, opciones) => {
  const token = leerToken()
  if (!token) return fetch(entrada, opciones)
  const headers = new Headers(opciones?.headers)
  headers.set('x-panel-token', token)
  return fetch(entrada, { ...opciones, headers })
}

export function getSupabase(): SupabaseClient {
  if (!_client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL  ?? 'https://placeholder.supabase.co'
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder'
    _client = createClient(url, key, { global: { fetch: fetchConSesion } })
  }
  return _client
}

export const supabase = {
  get from() { return getSupabase().from.bind(getSupabase()) },
  get rpc() { return getSupabase().rpc.bind(getSupabase()) },
  get channel() { return getSupabase().channel.bind(getSupabase()) },
  get removeChannel() { return getSupabase().removeChannel.bind(getSupabase()) },
}
