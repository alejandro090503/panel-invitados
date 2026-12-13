/** Mensaje listo para mandar al cliente cuando se renueva la contraseña de su panel */
export function mensajeClave(nombre: string, link: string, clave: string): string {
  return `¡Hola! 😊 Como medida de seguridad renovamos la contraseña del panel de invitados de ${nombre}.

Panel: ${link}
Contraseña: ${clave}

Todo lo demás sigue igual: sus invitaciones y confirmaciones están completas. Cualquier duda, aquí estamos. ✨`
}
