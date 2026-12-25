'use client'
import { useRef, useState, type ReactNode } from 'react'
import { Copy, Check, Trash2, Users, UserCheck, MessageCircle, Pencil, BellRing, PhoneOff, ClipboardCheck, Lock } from 'lucide-react'
import type { Invitado, EstadoInvitado } from '@/lib/supabase'
import { supabase } from '@/lib/supabase'
import { waLink, mensajeInvitacion, mensajeRecordatorio, normalizarTelefono } from '@/lib/whatsapp'
import { nombreYaExiste, avisoNombreDuplicado } from '@/lib/duplicados'
import { usePrefs } from '@/lib/prefs'
import { TelefonoInput } from './TelefonoInput'
import { RegistrarRespuesta } from './RegistrarRespuesta'
import { registroManual } from '@/lib/registro-manual'

interface Props {
  invitado: Invitado
  nombreBoda: string
  showMenores?: boolean
  onDeleted: () => void
  /** Contenido a la medida de un evento (ej. solteros de boda-hillary-e-ivan). Vacío en los demás. */
  extra?: ReactNode
}

const BADGE: Record<EstadoInvitado, string> = {
  pendiente:  'badge-pendiente',
  confirmado: 'badge-confirmado',
  declino:    'badge-declino',
}

const LABEL: Record<EstadoInvitado, [string, string]> = {
  pendiente:  ['Pendiente', 'Pending'],
  confirmado: ['Confirmado', 'Confirmed'],
  declino:    ['Declinó', 'Declined'],
}

// Clave para comparar el nombre asignado contra el que escribió el invitado.
// Sin acentos: el invitado teclea "Diana Duran Trejo" y en la invitación está
// "Diana Durán Trejo"; comparando tal cual salía ✗ como si hubiera declinado.
// También ignora mayúsculas y espacios repetidos.
function claveNombre(n: string): string {
  return n
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// Empareja los nombres asignados con los que el invitado dejó registrados.
//
// No siempre son el mismo texto: quien confirmó ANTES de que se le asignaran
// los nombres escribió el suyo a mano, y suele escribirlo más corto —
// "Itzel Macias Marin" por "Jennifer Itzel Macias Marin". Comparando tal cual
// salía con ✗ como si hubiera declinado, y el cliente no sabía qué contestó.
//
// Dos pasadas: primero los que coinciden exacto (sin acentos), y solo con los
// que sobran se busca una coincidencia por palabras. Se exige que un nombre
// contenga TODAS las palabras del otro y compartan al menos dos, para no
// confundir a dos invitados con nombres parecidos.
type Emparejado = { ok: boolean; comoEscribio?: string }

function emparejarNombres(asignados: string[], confirmados: string[]): Emparejado[] {
  const conf = confirmados.map(c => ({ original: c, palabras: claveNombre(c).split(' ').filter(Boolean), usado: false }))
  const out: Emparejado[] = asignados.map(() => ({ ok: false }))

  asignados.forEach((a, i) => {
    const clave = claveNombre(a)
    const exacto = conf.find(c => !c.usado && c.palabras.join(' ') === clave)
    if (exacto) { exacto.usado = true; out[i] = { ok: true } }
  })

  asignados.forEach((a, i) => {
    if (out[i].ok) return
    const palabrasA = claveNombre(a).split(' ').filter(Boolean)
    let mejor: typeof conf[number] | null = null
    let mejorComunes = 0
    for (const c of conf) {
      if (c.usado) continue
      const comunes = palabrasA.filter(p => c.palabras.includes(p)).length
      const unoContieneAlOtro = comunes === palabrasA.length || comunes === c.palabras.length
      if (comunes >= 2 && unoContieneAlOtro && comunes > mejorComunes) { mejor = c; mejorComunes = comunes }
    }
    if (mejor) { mejor.usado = true; out[i] = { ok: true, comoEscribio: mejor.original } }
  })

  return out
}

// Codifica nombre|pases|menores en un token base64url (solo A-Z a-z 0-9 - _).
// Sin espacios, & ni % → sobrevive el linkificado y el link-shim de Messenger.
function encodeInvite(nombre: string, pases: number, menores: number): string {
  const raw = `${nombre}|${pases}|${menores}`
  const utf8 = new TextEncoder().encode(raw)
  let bin = ''
  utf8.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function GuestCard({ invitado, nombreBoda, showMenores = false, onDeleted, extra }: Props) {
  const [copied, setCopied]     = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing]   = useState(false)
  const [registrando, setRegistrando] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [editNombre, setEditNombre]     = useState(invitado.nombre)
  const [editTelefono, setEditTelefono] = useState(invitado.telefono ?? '')
  const [editPases, setEditPases]       = useState(String(invitado.pases))
  const [editMenores, setEditMenores]   = useState(String(invitado.pases_menores || 0))
  const [editAsignados, setEditAsignados] = useState((invitado.nombres_asignados ?? []).join('\n'))
  const [error, setError]       = useState('')
  /* Aviso de "¿seguro?" dentro de la tarjeta: `confirm()` no es fiable en
     iPhone (Safari permite bloquear los dialogos y entonces devuelve false). */
  const [aviso, setAviso] = useState<{ texto: string; etiqueta: string; accion: () => void } | null>(null)
  const { tr, idioma } = usePrefs()
  const etiqueta = (e: EstadoInvitado) => tr(LABEL[e][0], LABEL[e][1])
  const personasTxt = (n: number) => n === 1 ? tr('persona', 'person') : tr('personas', 'people')

  const menores = invitado.pases_menores || 0
  const asignados = invitado.nombres_asignados ?? []
  const tieneAsignados = asignados.length > 0
  // Bodas específicas usan un token único base64url (?i=...) en vez de
  // ?para=&pases= para sobrevivir Facebook Messenger: Messenger rompe la URL
  // en el primer espacio o & al pegarla, y su link-shim (l.php) elimina el
  // fragment (#). El token no tiene espacios, & ni %, así que atraviesa intacto.
  const usarToken = invitado.url_boda.includes('elsa-y-adrian')
    || invitado.url_boda.includes('boda-beatriz-y-mario')
    || invitado.url_boda.includes('xv-kenya-jiomara')
    || invitado.url_boda.includes('boda-jesus-y-carmen')
    || invitado.url_boda.includes('xv-alejandra-perez')
    || invitado.url_boda.includes('xv-viviana-juliet')
    || invitado.url_boda.includes('boda-bruno-y-mafer')
    || invitado.url_boda.includes('cumple-yajaira-resendiz')
    || invitado.url_boda.includes('anabel-y-salvador')
    || invitado.url_boda.includes('daniela-y-rafael')
    || invitado.url_boda.includes('alexis-y-edgar')
    || invitado.url_boda.includes('sarahi-y-miguel')
    || invitado.url_boda.includes('xv-ariadne-hernandez')
    || invitado.url_boda.includes('neidy-y-cesar')
    || invitado.url_boda.includes('alma-y-luis')
    || invitado.url_boda.includes('cumple-hector-y-eva')
    || invitado.url_boda.includes('ramiro-y-rosy')
    || invitado.url_boda.includes('xv-zoe-galan')
    || invitado.url_boda.includes('deny-y-arturo')
    || invitado.url_boda.includes('ana-y-wilber')
    || invitado.url_boda.includes('xv-alia-valeshka')
    || invitado.url_boda.includes('xv-celeste-melgar')
    || invitado.url_boda.includes('victoria-y-eduardo')
    || invitado.url_boda.includes('jessica-y-jessica')
    || invitado.url_boda.includes('maria-luisa-y-jorge-eduardo')
    || invitado.url_boda.includes('xv-ximena-hernandez')
    || invitado.url_boda.includes('xv-amelia-marie-de-la-rosa')
    || invitado.url_boda.includes('xv-diana-victoria')
    || invitado.url_boda.includes('xv-valentina-govea')
    || invitado.url_boda.includes('carlos-y-sarai')
    || invitado.url_boda.includes('raiza-hernandez-y-orlando-acevedo')
    || invitado.url_boda.includes('lorena-y-orlando')
    || invitado.url_boda.includes('andy-y-marco')
    || invitado.url_boda.includes('joselyn-y-felix')
    || invitado.url_boda.includes('erika-y-marin')
    || invitado.url_boda.includes('xv-xanath')
    || invitado.url_boda.includes('sebastian-y-diana')
    || invitado.url_boda.includes('amanda-y-jorge')
    || invitado.url_boda.includes('xv-amanda-diaz')
    || invitado.url_boda.includes('xv-karol-mayte-barrientos-briones')
    || invitado.url_boda.includes('boda-hillary-e-ivan')
    || invitado.url_boda.includes('xv-giselle-cervantes-castillo')
    || invitado.url_boda.includes('bautizo-jorge-esteban-ruiz')
    || invitado.url_boda.includes('mirian-y-gustavo')
    || invitado.url_boda.includes('xv-layla-y-litzy')
    || invitado.url_boda.includes('soledad-y-pedro')
    || invitado.url_boda.includes('xv-romy')
    || invitado.url_boda.includes('xv-natalia-ruiz')
    || invitado.url_boda.includes('xv-mariannie')
    || invitado.url_boda.includes('yasareth-y-luis')
    || invitado.url_boda.includes('yenisei-y-juan-carlos')
    || invitado.url_boda.includes('liliana-y-jose')
    || invitado.url_boda.includes('xv-fatima-vazquez')
    || invitado.url_boda.includes('gabriela-y-ulises')
    || invitado.url_boda.includes('boda-hugo-villarreal-y-rosario-de-la-cruz')
    || invitado.url_boda.includes('lorena-y-sergio')
    || invitado.url_boda.includes('edith-y-siddharta')
    || invitado.url_boda.includes('xv-ximena-ortega-rodriguez')
    || invitado.url_boda.includes('maria-marquez-y-carlos-morales')
    || invitado.url_boda.includes('adriana-y-mayra')
    || invitado.url_boda.includes('xv-jaira-elena-molina-sanchez')
    || invitado.url_boda.includes('xv-mariangella')
    || invitado.url_boda.includes('xv-kamila-moran')
    || invitado.url_boda.includes('boda-rosario-y-alejandro')
    || invitado.url_boda.includes('xv-isabella-serrano')
    || invitado.url_boda.includes('boda-paola-y-damian')
    || invitado.url_boda.includes('xv-olga-maria-carranza-zapien')
    || invitado.url_boda.includes('boda-perci-y-virsabit')
    || invitado.url_boda.includes('xv-carely-santos-cruz')
    || invitado.url_boda.includes('boda-rocio-y-quentin')
    || invitado.url_boda.includes('boda-coral-y-miguel')
    || invitado.url_boda.includes('boda-joel-y-brianna')
    || invitado.url_boda.includes('boda-nicte-ha-y-efren')
    || invitado.url_boda.includes('xv-ammy-camila')
    || invitado.url_boda.includes('confirmacion-vale-y-andres')
    || invitado.url_boda.includes('boda-nancy-y-vladimir')
    || invitado.url_boda.includes('boda-karen-y-juan')
    || invitado.url_boda.includes('xv-ana-zoe-rivera-avina')
    || invitado.url_boda.includes('boda-eliseo-y-arely')
    || invitado.url_boda.includes('boda-sergio-y-mary')
    || invitado.url_boda.includes('boda-edith-lopez-daniel-villegas')
    || invitado.url_boda.includes('boda-shuroaid-y-daniela')
    || invitado.url_boda.includes('boda-erika-vera')
    || invitado.url_boda.includes('boda-norma-delfin-y-jorge-blanco')
    || invitado.url_boda.includes('boda-tyler-y-lina-rutherford')
    || invitado.url_boda.includes('boda-luis-e-ivonne')
    || invitado.url_boda.includes('cumple-iris-araceli-troncoso-villafana')
    || invitado.url_boda.includes('xv-sophia-rincon')
    || invitado.url_boda.includes('boda-adriana-y-alexis')
    || invitado.url_boda.includes('boda-marylen-y-jose-luis')
    || invitado.url_boda.includes('boda-jenny-y-benja')
    || invitado.url_boda.includes('xv-alyssa-sophia') || invitado.url_boda.includes('boda-javier-y-ana-maria') || invitado.url_boda.includes('boda-ali-y-tania') || invitado.url_boda.includes('boda-sheyla-y-miguel') || invitado.url_boda.includes('xv-renata-paola-gonzalez') || invitado.url_boda.includes('xv-ariana-wilton') || invitado.url_boda.includes('sweet-16-miah-banda') || invitado.url_boda.includes('xv-biry.vercel.app') || invitado.url_boda.includes('boda-luz-monica-y-juan-diego') || invitado.url_boda.includes('boda-luis-y-estefania') || invitado.url_boda.includes('boda-montserrat-y-cecilia') || invitado.url_boda.includes('xv-ana-paula-miranda-cruz') || invitado.url_boda.includes('bautizo-andres-matias') || invitado.url_boda.includes('xv-mia-sarahi-rocha-hernandez') || invitado.url_boda.includes('boda-rebeca-dorame-y-fernando-ruiz') || invitado.url_boda.includes('xv-kiara-nieto') || invitado.url_boda.includes('xv-camila-esther-aguilar-juarez') || invitado.url_boda.includes('boda-johanna-y-leonardo') || invitado.url_boda.includes('boda-paulette-y-alberto') || invitado.url_boda.includes('boda-yolanda-esteve-y-refugio-gonzalez') || invitado.url_boda.includes('boda-cadmiel-y-leonardo') || invitado.url_boda.includes('boda-vanessa-cuesta-y-ramiro-hernandez') || invitado.url_boda.includes('boda-ana-rebeca-y-ramon-uriel') || invitado.url_boda.includes('boda-laura-y-samir') || invitado.url_boda.includes('xv-idchel') || invitado.url_boda.includes('boda-valeria-y-yuliana')
  // El token lleva el NOMBRE dentro: si el cliente renombra la invitación, el
  // link ya enviado deja de encontrarla y el invitado sigue viendo los datos
  // viejos. Con `?c=<id>` el link apunta a la fila y sobrevive al renombrado.
  const usarId = invitado.url_boda.includes('erika-y-marin')
    || invitado.url_boda.includes('xv-leticia')
    || invitado.url_boda.includes('mauricio-y-brenda')
    || invitado.url_boda.includes('omar-y-cari')

  // Messenger a veces abre el link sin su parte "?i=…" y el invitado no puede confirmar.
  // En estos eventos el token va en la ruta (dominio.app/i/<token>), que nunca se pierde;
  // la invitación lo convierte a ?i= al abrir.
  const enRuta = invitado.url_boda.includes('boda-sergio-y-mary')
  // Valeria & Yuriana: la invitación cambió de dominio. Solo cambia el link que se envía;
  // en la base de datos sus invitados siguen guardados con "yuliana".
  const base = invitado.url_boda.replace('boda-valeria-y-yuliana.vercel.app', 'boda-valeria-y-yuriana.vercel.app')
  const link = usarId
    ? `${base}?c=${invitado.id}`
    : usarToken
      ? (enRuta
          ? `${base.replace(/\/+$/, '')}/i/${encodeInvite(invitado.nombre, invitado.pases, menores)}`
          : `${base}?i=${encodeInvite(invitado.nombre, invitado.pases, menores)}`)
      : `${base}?para=${encodeURIComponent(invitado.nombre)}&pases=${invitado.pases}` + (menores > 0 ? `&menores=${menores}` : '')

  const tieneTel = normalizarTelefono(invitado.telefono).length > 0
  const waHref = waLink(invitado.telefono, mensajeInvitacion(invitado.nombre, nombreBoda, link))
  // Solo eventos con plantilla de recordatorio y solo invitaciones sin respuesta
  const textoRecordatorio = invitado.estado === 'pendiente' ? mensajeRecordatorio(invitado.nombre, link) : null
  const recordarHref = textoRecordatorio ? waLink(invitado.telefono, textoRecordatorio) : null

  // Rebote de "no" cuando no hay número; se reinicia si vuelven a tocar.
  const [negado, setNegado] = useState(false)
  const negadoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function negarWhatsApp() {
    if (negadoTimer.current) clearTimeout(negadoTimer.current)
    setNegado(false)
    requestAnimationFrame(() => setNegado(true))
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) { try { navigator.vibrate([18, 40, 18]) } catch {} }
    negadoTimer.current = setTimeout(() => setNegado(false), 1800)
  }

  async function copyLink() {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function deleteGuest() {
    // Borrar es definitivo: el link ya enviado deja de encontrar el registro y,
    // si el invitado ya había respondido, esa respuesta se pierde.
    let texto = tr(`¿Eliminar la invitación de ${invitado.nombre}?`, `Delete the invitation for ${invitado.nombre}?`) + '\n\n'
    if (invitado.estado === 'confirmado') {
      const quienes = (invitado.nombres_confirmados ?? []).filter(Boolean)
      const nConf = invitado.pases_confirmados || 0
      texto += tr('OJO: esta invitación YA ESTÁ CONFIRMADA', 'WARNING: this invitation IS ALREADY CONFIRMED') + ` (${nConf} ${personasTxt(nConf)}`
      texto += quienes.length ? `: ${quienes.join(', ')}` : ''
      texto += ').\n' + tr('Si la borras, pierdes esa respuesta y no la vas a poder recuperar.', 'If you delete it, that response is lost and cannot be recovered.') + '\n\n'
    } else if (invitado.estado === 'declino') {
      texto += tr('OJO: esta invitación ya tiene respuesta registrada (no podrán asistir).', 'WARNING: this invitation already has a response (they cannot attend).') + '\n'
      texto += tr('Si la borras, pierdes ese registro.', 'If you delete it, that record is lost.') + '\n\n'
    }
    texto += tr(
      'Si ya enviaste el link, dejará de funcionar: al abrirlo no encontrará la invitación y no van a poder confirmar.',
      'If you already sent the link, it will stop working: it will not find the invitation and they will not be able to respond.'
    )

    setAviso({ texto, etiqueta: tr('Sí, eliminar', 'Yes, delete'), accion: borrarAhora })
  }

  async function borrarAhora() {
    setDeleting(true)
    // Lápida ANTES del borrado: marca que esta invitación se borró a propósito
    // para que una confirmación posterior no la reviva. Solo surte efecto en
    // bodas con `borrado_definitivo` encendido. Si falla, seguimos: el borrado
    // en sí no debe quedar a medias.
    // El índice único es sobre lower(btrim(nombre)) — una lápida repetida
    // devuelve 23505 y se ignora sin problema.
    await supabase
      .from('invitados_borrados')
      .insert({ nombre: invitado.nombre.trim(), url_boda: invitado.url_boda })
    await supabase.from('invitados').delete().eq('id', invitado.id)
    onDeleted()
  }

  function startEdit() {
    setEditNombre(invitado.nombre)
    setEditTelefono(invitado.telefono ?? '')
    setEditPases(String(invitado.pases))
    setEditMenores(String(invitado.pases_menores || 0))
    setEditAsignados((invitado.nombres_asignados ?? []).join('\n'))
    setError('')
    setEditing(true)
  }

  async function saveEdit() {
    const nuevoNombre = editNombre.trim()
    const nuevoTel = editTelefono.trim()
    if (!nuevoNombre) {
      setError(tr('El nombre no puede quedar vacío.', 'The name cannot be empty.'))
      return
    }
    if (nuevoNombre.toLowerCase() !== invitado.nombre.trim().toLowerCase()
        && await nombreYaExiste(invitado.url_boda, nuevoNombre, invitado.id)) {
      setError(avisoNombreDuplicado(nuevoNombre, idioma))
      return
    }

    // Pases / nombres asignados según el modo de la boda.
    const cambios: Record<string, unknown> = { nombre: nuevoNombre, telefono: nuevoTel || null }
    let nuevosAsignados: string[] = []
    let nuevosPases = invitado.pases
    let nuevosMenores = invitado.pases_menores || 0

    if (tieneAsignados) {
      nuevosAsignados = editAsignados.split('\n').map(s => s.trim()).filter(s => s.length > 0)
      if (nuevosAsignados.length === 0) {
        setError(tr('Deja al menos un nombre (uno por línea).', 'Keep at least one name (one per line).'))
        return
      }
      // En modo nombres, los pases son exactamente cuántos nombres hay.
      nuevosPases = nuevosAsignados.length
      cambios.nombres_asignados = nuevosAsignados
      cambios.pases = nuevosPases
    } else {
      const p = Math.floor(Number(editPases))
      if (!Number.isFinite(p) || p < 1 || p > 20) {
        setError(tr('Los pases deben ser un número entre 1 y 20.', 'Seats must be a number between 1 and 20.'))
        return
      }
      nuevosPases = p
      cambios.pases = p
      if (showMenores) {
        const m = Math.floor(Number(editMenores))
        if (!Number.isFinite(m) || m < 0 || m > 20) {
          setError(tr('Los menores deben ser un número entre 0 y 20.', 'Children must be a number between 0 and 20.'))
          return
        }
        nuevosMenores = m
        cambios.pases_menores = m
      }
    }

    // Si ya confirmaron MÁS lugares de los que ahora tendrá, los confirmados se
    // recortan al nuevo cupo (primero quienes siguen en la lista asignada). Sin
    // esto "Personas confirmadas" quedaba por encima de "Pases" y no cuadraba.
    const nuevoCupo = nuevosPases + nuevosMenores
    const confPrevios = invitado.nombres_confirmados ?? []
    if (invitado.estado === 'confirmado' && (invitado.pases_confirmados || 0) > nuevoCupo) {
      let conservar = confPrevios
      if (tieneAsignados) {
        const pares = emparejarNombres(nuevosAsignados, confPrevios)
        const siguen = pares.flatMap((par, i) => (par.ok ? [par.comoEscribio ?? nuevosAsignados[i]] : []))
        const claves = new Set(siguen.map(claveNombre))
        conservar = [...siguen, ...confPrevios.filter(n => !claves.has(claveNombre(n)))]
      }
      cambios.nombres_confirmados = conservar.slice(0, nuevoCupo)
      cambios.pases_confirmados = nuevoCupo
    }

    // Si ya respondieron, avisar antes de alterar cupos o nombres: lo que ya
    // confirmaron puede quedar fuera de lo que ahora tienen asignado.
    const yaRespondio = invitado.estado !== 'pendiente'
    const cambioCupos = nuevosPases !== invitado.pases || nuevosMenores !== (invitado.pases_menores || 0)
    const cambioNombres = tieneAsignados &&
      nuevosAsignados.join('|') !== (invitado.nombres_asignados ?? []).join('|')
    const avisos: string[] = []
    if (yaRespondio && (cambioCupos || cambioNombres)) {
      const total = nuevosPases + nuevosMenores
      avisos.push(
        tr(
          `Esta invitación ya tiene respuesta (${etiqueta(invitado.estado).toLowerCase()}) con ${invitado.pases_confirmados || 0} confirmado(s).`,
          `This invitation already has a response (${etiqueta(invitado.estado).toLowerCase()}) with ${invitado.pases_confirmados || 0} confirmed.`
        ) + '\n' +
        (cambioNombres
          ? tr('Vas a cambiar los nombres asignados. Los que confirmaron y ya no estén en la lista dejarán de aparecer como asistentes.',
               'You are changing the assigned names. Anyone who confirmed and is no longer on the list will stop showing as attending.')
          : tr(`Vas a cambiar los lugares a ${total}. Si quedan por debajo de lo ya confirmado, tendrán que responder de nuevo.`,
               `You are changing the seats to ${total}. If that is below what was already confirmed, they will need to respond again.`)) +
        '\n' + tr('Conviene avisarles para que vuelvan a abrir su link.', 'It is a good idea to let them know so they open their link again.')
      )
    }
    // Con link por nombre (?para= o el token) el link ya enviado lleva el nombre
    // anterior: el API lo resuelve con invitados_alias (trigger al renombrar).
    // Con `?c=<id>` ni siquiera hace falta avisar.
    if (nuevoNombre !== invitado.nombre && !usarId) {
      avisos.push(
        tr(`Vas a cambiar el nombre de "${invitado.nombre}" a "${nuevoNombre}".`,
           `You are renaming "${invitado.nombre}" to "${nuevoNombre}".`) + '\n' +
        tr('El link que ya hayas enviado sigue funcionando: su confirmación llegará a esta misma invitación.',
           'Any link you already sent keeps working: their response will reach this same invitation.')
      )
    }
    if (avisos.length > 0) {
      setAviso({
        texto: avisos.join('\n\n'),
        etiqueta: tr('Guardar de todos modos', 'Save anyway'),
        accion: () => { void aplicarCambios(cambios, nuevoNombre) },
      })
      return
    }
    await aplicarCambios(cambios, nuevoNombre)
  }

  async function aplicarCambios(cambios: Record<string, unknown>, nuevoNombre: string) {
    setSaving(true)
    setError('')
    const { error: err } = await supabase
      .from('invitados')
      .update(cambios)
      .eq('id', invitado.id)
    // Si el nombre nuevo coincide con uno borrado antes, retiramos su lápida:
    // esta invitación está viva y debe poder confirmar.
    if (!err && nuevoNombre !== invitado.nombre) {
      await supabase
        .from('invitados_borrados')
        .delete()
        .ilike('nombre', nuevoNombre)
        .eq('url_boda', invitado.url_boda)
    }
    setSaving(false)
    if (err) {
      setError(tr('No se pudo guardar. Intenta de nuevo.', 'Could not save. Please try again.'))
      return
    }
    setEditing(false)
    onDeleted() // refresca la lista
  }

  const confirmados = invitado.pases_confirmados || 0
  const conRegistro = registroManual(invitado.url_boda)

  // Si confirmo todos sus lugares nadie falta, aunque el nombre que quedo
  // guardado no sea identico al asignado (lo escribieron a mano o el cliente
  // lo corrigio despues de que confirmaran).
  const paresAsignados: Emparejado[] = invitado.estado === 'declino'
    ? asignados.map(() => ({ ok: false }))
    : invitado.estado === 'confirmado' && confirmados >= asignados.length
      ? asignados.map(() => ({ ok: true }))
      : emparejarNombres(asignados, invitado.nombres_confirmados ?? [])

  const inputStyle: React.CSSProperties = {
    background: 'rgb(var(--surface-rgb) / 0.9)',
    border: '1px solid rgba(168,138,75,0.35)',
    color: 'var(--ink)',
  }

  return (
    <div className="glass-sm rounded-2xl px-4 py-4 flex flex-col sm:flex-row sm:items-center gap-3 animate-in">
      {/* Avatar dorado */}
      <div
        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 serif text-base font-semibold"
        style={{
          background: 'linear-gradient(135deg, #D4BC85 0%, #A88A4B 100%)',
          color: '#FFFCF6',
          boxShadow: '0 4px 12px rgba(168,138,75,0.22)',
        }}
        aria-hidden="true"
      >
        {invitado.nombre.charAt(0).toUpperCase()}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        {registrando ? (
          <RegistrarRespuesta
            invitado={invitado}
            asignadosOk={paresAsignados.map(p => p.ok)}
            onCerrar={() => setRegistrando(false)}
            onGuardado={() => { setRegistrando(false); onDeleted() }}
          />
        ) : editing ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="flex-1 min-w-0">
                <span className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                  {tr('Nombre o familia', 'Name or family')}
                </span>
                <input
                  type="text"
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg text-sm outline-none"
                  style={inputStyle}
                  autoFocus
                />
              </label>
              <div className="flex-1 min-w-0">
                <span className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                  {tr('WhatsApp (opcional)', 'WhatsApp (optional)')}
                </span>
                <TelefonoInput
                  value={editTelefono}
                  onChange={setEditTelefono}
                  inputClassName="px-3 py-1.5 rounded-lg text-sm outline-none"
                  inputStyle={inputStyle}
                  compacto
                />
              </div>
            </div>
            {/* Modo nombres específicos: lista editable, uno por línea */}
            {tieneAsignados ? (
              <label className="block">
                <span className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                  {tr('Nombres asignados (uno por línea)', 'Assigned names (one per line)')}
                </span>
                <textarea
                  value={editAsignados}
                  onChange={(e) => setEditAsignados(e.target.value)}
                  rows={Math.min(8, Math.max(2, editAsignados.split('\n').length))}
                  className="w-full px-3 py-1.5 rounded-lg text-sm outline-none resize-y"
                  style={inputStyle}
                />
                <span className="block text-[10px] mt-1" style={{ color: 'var(--muted-2)' }}>
                  {tr('Los pases se ajustan solos al número de nombres.', 'Seats adjust automatically to the number of names.')}
                </span>
              </label>
            ) : (
              /* Modo X pases: número de pases (y menores si la boda los usa) */
              <div className="flex gap-2">
                <label className="w-24">
                  <span className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                    {tr('Pases', 'Seats')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={editPases}
                    onChange={(e) => setEditPases(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg text-sm outline-none"
                    style={inputStyle}
                  />
                </label>
                {showMenores && (
                  <label className="w-24">
                    <span className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--muted)' }}>
                      {tr('Menores', 'Children')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={editMenores}
                      onChange={(e) => setEditMenores(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg text-sm outline-none"
                      style={inputStyle}
                    />
                  </label>
                )}
              </div>
            )}

            {error && (
              <p className="text-[11px]" style={{ color: 'var(--danger)' }}>{error}</p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={saveEdit}
                disabled={saving}
                className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #C9A961, #A88A4B)', color: '#FFFCF6' }}
              >
                {saving ? tr('Guardando…', 'Saving…') : tr('Guardar', 'Save')}
              </button>
              <button
                type="button"
                onClick={() => { setEditing(false); setError(''); setAviso(null) }}
                disabled={saving}
                className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95 disabled:opacity-50"
                style={{ background: 'rgb(var(--surface-rgb) / 0.6)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}
              >
                {tr('Cancelar', 'Cancel')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="serif font-semibold text-base leading-tight truncate" style={{ color: 'var(--ink)' }}>
              {invitado.nombre}
            </p>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--muted)' }}>
                <Users size={11} strokeWidth={2} />
                {invitado.pases + menores} {invitado.pases + menores === 1 ? tr('pase', 'seat') : tr('pases', 'seats')}
              </span>
              {invitado.estado === 'confirmado' && (
                <span className="flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--ok-t)' }}>
                  <UserCheck size={11} strokeWidth={2} />
                  {confirmados} {tr('de', 'of')} {invitado.pases + menores} {tr('asisten', 'attending')}
                </span>
              )}
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${BADGE[invitado.estado]}`}>
                {etiqueta(invitado.estado)}
              </span>
              {invitado.respondido_por === 'panel' && invitado.estado !== 'pendiente' && (
                <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ color: 'var(--bronze-t)', background: 'rgba(168,138,75,0.10)', border: '1px solid rgba(168,138,75,0.25)' }}>
                  {tr('Registrado por ti', 'Recorded by you')}
                </span>
              )}
              {invitado.respondido_por === 'invitado_cambio' && (
                <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ color: 'var(--err-t)', background: 'rgba(214,158,46,0.12)', border: '1px solid rgba(214,158,46,0.34)' }}
                  title={tr('Habías registrado su respuesta y después la cambió desde su link', 'You had recorded their response and they later changed it from their link')}>
                  {tr('El invitado cambió tu registro', 'Guest changed your record')}
                </span>
              )}
              {conRegistro && invitado.bloqueado && (
                <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full" style={{ color: 'var(--muted)', border: '1px solid rgba(168,138,75,0.22)' }}
                  title={tr('Ya no puede cambiar su respuesta desde la invitación', 'They can no longer change their response from the invitation')}>
                  <Lock size={9} /> {tr('Link cerrado', 'Link closed')}
                </span>
              )}
              {tieneTel && (
                <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--muted)' }}>
                  <MessageCircle size={11} strokeWidth={2} />
                  {invitado.telefono}
                </span>
              )}
            </div>

            {tieneAsignados && (() => {
              const pares = paresAsignados
              return (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {asignados.map((n, i) => {
                    const { ok, comoEscribio } = pares[i]
                    const decidido = invitado.estado !== 'pendiente'
                    const style: React.CSSProperties = !decidido
                      ? { background: 'rgba(168,138,75,0.08)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.22)' }
                      : ok
                        ? { background: 'rgba(47,90,40,0.10)', color: 'var(--ok-t)', border: '1px solid rgba(47,90,40,0.30)' }
                        : { background: 'rgba(184,80,66,0.08)', color: 'var(--danger)', border: '1px solid rgba(184,80,66,0.25)' }
                    return (
                      <span
                        key={i}
                        className="text-[11px] px-2 py-0.5 rounded-full font-medium"
                        style={style}
                        // Si confirmó con el nombre escrito distinto, se ve al pasar el cursor.
                        title={comoEscribio ? tr(`Confirmó escribiendo "${comoEscribio}"`, `Confirmed writing "${comoEscribio}"`) : undefined}
                      >
                        {n}{decidido ? (ok ? ' ✓' : ' ✗') : ''}
                        {comoEscribio && <span className="opacity-70"> · {tr('escribió', 'wrote')} “{comoEscribio}”</span>}
                      </span>
                    )
                  })}
                </div>
              )
            })()}
          </>
        )}
      </div>

      {/* Link preview */}
      {!editing && !registrando && !aviso && (
        <div className="hidden lg:block flex-1 min-w-0">
          <p className="text-xs truncate font-mono" style={{ color: 'var(--muted-2)' }} title={link}>
            {link.length > 55 ? link.slice(0, 55) + '…' : link}
          </p>
        </div>
      )}

      {/* Acciones */}
      {!editing && !registrando && !aviso && (
        <div className={`flex items-center gap-2 shrink-0${recordarHref || conRegistro ? ' flex-wrap' : ''}`}>
          {tieneTel ? (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr(`Enviar invitación por WhatsApp a ${invitado.nombre}`, `Send invitation on WhatsApp to ${invitado.nombre}`)}
              title={tr(`Enviar por WhatsApp a ${invitado.telefono}`, `Send on WhatsApp to ${invitado.telefono}`)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
              style={{ background: 'rgba(37,211,102,0.12)', color: 'var(--ok-t2)', border: '1px solid rgba(37,211,102,0.32)' }}
            >
              <MessageCircle size={13} />
              <span>WhatsApp</span>
            </a>
          ) : (
            /* Sin número no se abre WhatsApp: el botón rebota con un "no" y avisa */
            <button
              type="button"
              onClick={negarWhatsApp}
              aria-label={tr(`${invitado.nombre} no tiene WhatsApp. Agrégalo con el lápiz.`, `${invitado.nombre} has no WhatsApp. Add it with the pencil.`)}
              title={tr('Sin WhatsApp: agrégalo con el lápiz', 'No WhatsApp: add it with the pencil')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium ${negado ? 'wa-negado' : 'wa-sin-numero transition-all duration-200'}`}
              style={{ background: 'rgba(37,211,102,0.12)', color: 'var(--ok-t2)', border: '1px solid rgba(37,211,102,0.32)' }}
            >
              {negado ? <PhoneOff size={13} /> : <MessageCircle size={13} />}
              <span>{negado ? tr('Sin número', 'No number') : 'WhatsApp'}</span>
            </button>
          )}

          {recordarHref && (
            <a
              href={recordarHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={tr(`Recordar a ${invitado.nombre} que confirme por WhatsApp`, `Remind ${invitado.nombre} on WhatsApp to RSVP`)}
              title={tr('Enviar recordatorio por WhatsApp', 'Send a WhatsApp reminder')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
              style={{ background: 'rgba(214,158,46,0.12)', color: 'var(--bronze-t)', border: '1px solid rgba(214,158,46,0.34)' }}
            >
              <BellRing size={13} />
              <span>{tr('Recordar', 'Remind')}</span>
            </a>
          )}

          <button
            type="button"
            onClick={copyLink}
            aria-label={tr('Copiar link de invitación', 'Copy invitation link')}
            title={tr('Copiar link', 'Copy link')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
            style={
              copied
                ? { background: 'rgba(107,155,100,0.14)', color: 'var(--ok-t)', border: '1px solid rgba(107,155,100,0.30)' }
                : { background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }
            }
          >
            {copied
              ? <><Check size={13} /><span>{tr('Copiado', 'Copied')}</span></>
              : <><Copy size={13} /><span>{tr('Copiar', 'Copy')}</span></>
            }
          </button>

          {conRegistro && <button
            type="button"
            onClick={() => { setAviso(null); setRegistrando(true) }}
            aria-label={tr(`Registrar la respuesta de ${invitado.nombre}`, `Record the response for ${invitado.nombre}`)}
            title={tr('Registrar respuesta (si te confirmaron por WhatsApp o llamada)', 'Record response (if they answered by WhatsApp or call)')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 active:scale-95"
            style={{ background: 'rgba(168,138,75,0.10)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}
          >
            <ClipboardCheck size={13} />
            <span>{tr('Registrar', 'Record')}</span>
          </button>}

          <button
            onClick={startEdit}
            aria-label={tr(`Editar nombre y WhatsApp de ${invitado.nombre}`, `Edit name and WhatsApp for ${invitado.nombre}`)}
            title={tr('Editar nombre y WhatsApp', 'Edit name and WhatsApp')}
            type="button"
            className="btn-icono p-2 rounded-xl transition-all duration-200 active:scale-95"
          >
            <Pencil size={15} strokeWidth={1.8} />
          </button>

          <button
            onClick={deleteGuest}
            disabled={deleting}
            aria-label={tr(`Eliminar invitación de ${invitado.nombre}`, `Delete invitation for ${invitado.nombre}`)}
            title={tr('Eliminar invitación', 'Delete invitation')}
            type="button"
            className="btn-icono btn-icono--peligro p-2 rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-50"
          >
            <Trash2 size={15} strokeWidth={1.8} />
          </button>
        </div>
      )}

      {aviso && (
        <div
          className="w-full sm:flex-1 min-w-0 rounded-xl px-3 py-3 flex flex-col gap-2"
          style={{ background: 'rgba(184,80,66,0.06)', border: '1px solid rgba(184,80,66,0.28)' }}
          role="alertdialog"
          aria-label={tr('Confirmar acción', 'Confirm action')}
        >
          <p className="text-xs leading-relaxed" style={{ color: 'var(--err-t)', whiteSpace: 'pre-line' }}>
            {aviso.texto}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { const seguir = aviso.accion; setAviso(null); seguir() }}
              className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95"
              style={{ background: 'var(--danger)', color: '#FFFCF6' }}
            >
              {aviso.etiqueta}
            </button>
            <button
              type="button"
              onClick={() => setAviso(null)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all active:scale-95"
              style={{ background: 'rgb(var(--surface-rgb) / 0.7)', color: 'var(--bronze-t)', border: '1px solid rgba(168,138,75,0.25)' }}
            >
              {tr('Cancelar', 'Cancel')}
            </button>
          </div>
        </div>
      )}
      {extra}
    </div>
  )
}
