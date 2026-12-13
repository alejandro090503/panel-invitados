/**
 * Sesión del panel en este navegador (por pestaña, como siempre).
 * La contraseña nunca se guarda: solo el token que regresa panel_entrar.
 */
export const EVENTO_VENCIDA = 'panel-sesion-vencida'

/** Evento que se está viendo: primer tramo de la ruta; en la portada es el panel de administración */
export function slugActual(): string {
  if (typeof window === 'undefined') return ''
  return decodeURIComponent(window.location.pathname.split('/')[1] ?? '') || 'admin'
}

export function leerToken(slug = slugActual()): string {
  if (typeof window === 'undefined' || !slug) return ''
  return sessionStorage.getItem(`panel_token_${slug}`) ?? ''
}

export function haySesion(slug: string): boolean {
  return sessionStorage.getItem(`panel_auth_${slug}`) === '1' && leerToken(slug) !== ''
}

export function guardarSesion(slug: string, token: string) {
  sessionStorage.setItem(`panel_token_${slug}`, token)
  sessionStorage.setItem(`panel_auth_${slug}`, '1')
  sessionStorage.removeItem(`panel_pass_${slug}`)
}

export function cerrarSesion(slug: string) {
  sessionStorage.removeItem(`panel_token_${slug}`)
  sessionStorage.removeItem(`panel_auth_${slug}`)
  sessionStorage.removeItem(`panel_pass_${slug}`)
}
