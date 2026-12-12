/** Desplaza la página solo si el elemento no se ve completo (evita saltos innecesarios en los tutoriales) */
export function mostrarSiHaceFalta(el: Element | null | undefined) {
  if (!el || el.closest('.fixed')) return
  const r = el.getBoundingClientRect()
  const arriba = 70, abajo = window.innerHeight - 170
  if (r.top >= arriba && r.bottom <= abajo) return
  el.scrollIntoView({ block: r.height > abajo - arriba ? 'start' : 'center', behavior: 'smooth' })
}
