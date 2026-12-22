/*
 * Registrar respuesta desde el panel (cuando el invitado contestó por WhatsApp
 * o llamada). Se activa por evento, solo si el cliente lo pide, igual que el
 * contador de menores. Agregar aquí un pedazo único de su url_boda.
 */
const CON_REGISTRO = [
  'boda-jessica-y-jessica', // panel demo para prospectos
  'boda-omar-y-cari',
  'boda-cadmiel-y-leonardo',
]

export function registroManual(urlBoda: string): boolean {
  return CON_REGISTRO.some(s => urlBoda.includes(s))
}
