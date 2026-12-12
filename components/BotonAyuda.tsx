'use client'
// Botón flotante para volver a ver el tutorial: píldora dorada con destello y halo.
import { PlayCircle } from 'lucide-react'

export function BotonAyuda({ texto, onClick }: { texto: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={texto}
      className="ayuda-pill fixed right-4 bottom-[4.25rem] z-40 flex items-center gap-2 pl-3 pr-4 h-11 rounded-full text-white text-sm font-semibold active:scale-95 transition-transform overflow-hidden">
      <PlayCircle size={18} strokeWidth={2} className="relative" />
      <span className="relative">{texto}</span>
      <style>{`.ayuda-pill{background:linear-gradient(135deg,#C9A961,#A88A4B 60%,#876338);box-shadow:0 8px 22px rgba(135,99,56,.38);animation:ayuda-flota 3.2s ease-in-out infinite,ayuda-halo 2.4s ease-out infinite}
.ayuda-pill::before{content:'';position:absolute;top:0;bottom:0;left:-60%;width:45%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-18deg);animation:ayuda-brillo 3.2s ease-in-out infinite}
@keyframes ayuda-brillo{0%,55%{left:-60%}85%,100%{left:130%}}
@keyframes ayuda-flota{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes ayuda-halo{0%{box-shadow:0 8px 22px rgba(135,99,56,.38),0 0 0 0 rgba(201,169,97,.55)}70%{box-shadow:0 8px 22px rgba(135,99,56,.38),0 0 0 14px rgba(201,169,97,0)}100%{box-shadow:0 8px 22px rgba(135,99,56,.38),0 0 0 0 rgba(201,169,97,0)}}
@media (prefers-reduced-motion:reduce){.ayuda-pill,.ayuda-pill::before{animation:none}}`}</style>
    </button>
  )
}
