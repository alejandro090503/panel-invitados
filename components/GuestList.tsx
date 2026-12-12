'use client'
import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import type { Invitado } from '@/lib/supabase'
import { GuestCard } from './GuestCard'
import { ResumenCards } from './ResumenCards'
import { AddGuestForm } from './AddGuestForm'
import { ImportarLista } from './ImportarLista'
import { RecorridoEterna, type EstadoEjemplo } from './RecorridoEterna'
import { conTutorial } from '@/lib/pruebas'
import { ListaConfirmados } from './ListaConfirmados'
import { declinadosDe, sinUsarDe } from '@/lib/conteo'
import { usePrefs } from '@/lib/prefs'
import { slugSolteros, listarSolteros, claveNombre, type Soltero } from '@/lib/solteros'
import { SolterosSeccion, SolterosEnTarjeta } from './Solteros'

const IMPORTAR_SLUGS: string[] = ['boda-bruno-y-mafer']

interface Props {
  urlBoda: string
  nombreBoda: string
}

export function GuestList({ urlBoda, nombreBoda }: Props) {
  const { tr } = usePrefs()
  const [invitados, setInvitados] = useState<Invitado[]>([])
  const [loading, setLoading]     = useState(true)
  const [filter, setFilter]       = useState<'todos' | 'pendiente' | 'confirmado' | 'declino' | 'sin_usar'>('todos')

  const fetchInvitados = useCallback(async () => {
    const normalizedUrl = urlBoda.trim().replace(/\/+$/, '')
    const { data, error } = await supabase
      .from('invitados')
      .select('*')
      .eq('url_boda', normalizedUrl)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Fetch invitados error:', error)
    }
    setInvitados((data as Invitado[]) ?? [])
    setLoading(false)
  }, [urlBoda])

  // Solteros: solo los eventos de lib/solteros.ts (los demás no piden nada)
  const eventoSolteros = slugSolteros(urlBoda)
  const [solteros, setSolteros] = useState<Soltero[]>([])
  useEffect(() => {
    if (!eventoSolteros) return
    const cargar = () => listarSolteros(eventoSolteros).then(setSolteros).catch(() => {})
    cargar()
    const t = setInterval(cargar, 60000)
    return () => clearInterval(t)
  }, [eventoSolteros])
  const solterosDe = (nombre: string) => solteros.filter(s => s.invitacion && claveNombre(s.invitacion) === claveNombre(nombre))

  useEffect(() => {
    fetchInvitados()

    // Tiempo real — escucha cambios en la tabla
    const normalizedUrl = urlBoda.trim().replace(/\/+$/, '')
    const channel = supabase
      .channel(`invitados-${normalizedUrl}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'invitados',
        filter: `url_boda=eq.${normalizedUrl}`,
      }, () => {
        fetchInvitados()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchInvitados, urlBoda])

  // La pestaña Declinaron muestra a TODAS las invitaciones que suman en la
  // tarjeta "Personas que declinaron" (también las familias donde alguien no va).
  const tieneBaja  = (i: Invitado) => declinadosDe(i) > 0
  const tieneLibre = (i: Invitado) => sinUsarDe(i) > 0
  const nSinUsar   = invitados.filter(tieneLibre).length
  const filtered =
    filter === 'todos'    ? invitados :
    filter === 'declino'  ? invitados.filter(tieneBaja) :
    filter === 'sin_usar' ? invitados.filter(tieneLibre) :
    invitados.filter(i => i.estado === filter)

  const filters: Array<{ key: typeof filter; label: string }> = [
    { key: 'todos',     label: tr('Todas', 'All') },
    { key: 'pendiente', label: tr('Pendientes', 'Pending') },
    { key: 'confirmado',label: tr('Confirmadas', 'Confirmed') },
    { key: 'declino',   label: tr('Declinaron', 'Declined') },
    ...(nSinUsar > 0 ? [{ key: 'sin_usar' as const, label: tr('Lugares sin usar', 'Unused seats') }] : []),
  ]

  const usaMenores = urlBoda.includes('mariana-y-pedro') || urlBoda.includes('alejandro-y-mayreli') || urlBoda.includes('xv-melissa') || urlBoda.includes('hector-y-cecilia') || urlBoda.includes('xv-ailin') || urlBoda.includes('laura-y-jorge') || urlBoda.includes('dulce-y-david') || urlBoda.includes('zeltzin-y-gabriel') || urlBoda.includes('xv-mia-psi') || urlBoda.includes('neidy-y-cesar') || urlBoda.includes('amanda-y-jorge') || urlBoda.includes('yasareth-y-luis') || urlBoda.includes('cumple-iris-araceli-troncoso-villafana') || urlBoda.includes('xv-alyssa-sophia') || urlBoda.includes('boda-sheyla-y-miguel')
  const usaNombres = urlBoda.includes('roxana-y-omar') || urlBoda.includes('carolina-y-alfonso') || urlBoda.includes('francisco-y-fernanda') || urlBoda.includes('rosa-y-jorge') || urlBoda.includes('abigail-y-judith') || urlBoda.includes('salvador-y-jacqueline') || urlBoda.includes('veronica-y-pedro') || urlBoda.includes('jessica-y-jesus') || urlBoda.includes('ariadna-y-carlos') || urlBoda.includes('isamar-y-erik') || urlBoda.includes('xv-valerie') || urlBoda.includes('emilio-y-monica') || urlBoda.includes('hitver-y-oriana') || urlBoda.includes('georgina-y-andres') || urlBoda.includes('eduardo-y-karen') || urlBoda.includes('xv-maria-libertad') || urlBoda.includes('maria-y-ivan') || urlBoda.includes('stephany-y-alberto') || urlBoda.includes('angel-y-jaquelinne') || urlBoda.includes('ana-karen-y-oswaldo') || urlBoda.includes('cristopher-y-tania') || urlBoda.includes('abraham-y-america') || urlBoda.includes('paola-e-ivan') || urlBoda.includes('maria-y-alvaro') || urlBoda.includes('carlos-y-yesenia') || urlBoda.includes('cinthia-y-sergio') || urlBoda.includes('sarahi-y-miguel') || urlBoda.includes('deny-y-arturo') || urlBoda.includes('xv-celeste-melgar') || urlBoda.includes('jessica-y-jessica') || urlBoda.includes('raiza-hernandez-y-orlando-acevedo') || urlBoda.includes('lorena-y-orlando') || urlBoda.includes('andy-y-marco') || urlBoda.includes('mauricio-y-brenda') || urlBoda.includes('omar-y-cari') || urlBoda.includes('xv-layla-y-litzy') || urlBoda.includes('soledad-y-pedro') || urlBoda.includes('liliana-y-jose') || urlBoda.includes('xv-fatima-vazquez') || urlBoda.includes('xv-ximena-ortega-rodriguez') || urlBoda.includes('boda-rosario-y-alejandro') || urlBoda.includes('xv-isabella-serrano') || urlBoda.includes('boda-perci-y-virsabit') || urlBoda.includes('xv-carely-santos-cruz') || urlBoda.includes('boda-joel-y-brianna') || urlBoda.includes('xv-ammy-camila') || urlBoda.includes('boda-karen-y-juan') || urlBoda.includes('demo-nombres-elysium') || urlBoda.includes('boda-edith-lopez-daniel-villegas') || urlBoda.includes('boda-shuroaid-y-daniela') || urlBoda.includes('boda-norma-delfin-y-jorge-blanco') || urlBoda.includes('xv-sophia-rincon') || urlBoda.includes('boda-marylen-y-jose-luis') || urlBoda.includes('boda-jenny-y-benja') || urlBoda.includes('boda-javier-y-ana-maria') || urlBoda.includes('boda-ali-y-tania') || urlBoda.includes('xv-renata-paola-gonzalez') || urlBoda.includes('xv-ariana-wilton') || urlBoda.includes('boda-luz-monica-y-juan-diego') || urlBoda.includes('boda-luis-y-estefania') || urlBoda.includes('xv-ana-paula-miranda-cruz') || urlBoda.includes('boda-rebeca-dorame-y-fernando-ruiz') || urlBoda.includes('xv-kiara-nieto') || urlBoda.includes('boda-johanna-y-leonardo') || urlBoda.includes('boda-paulette-y-alberto') || urlBoda.includes('boda-valeria-y-yuliana') || urlBoda.includes('boda-yolanda-esteve-y-refugio-gonzalez') || urlBoda.includes('boda-cadmiel-y-leonardo') || urlBoda.includes('boda-ana-rebeca-y-ramon-uriel') || urlBoda.includes('boda-laura-y-samir') || urlBoda.includes('cumple-yajaira-resendiz') || urlBoda.includes('boda-jesus-y-carmen')

  // Importar lista desde Excel: solo en estos paneles (lo pidió cada cliente).
  const usaImportar = IMPORTAR_SLUGS.some(sl => urlBoda.includes(sl))

  // Tutorial (solo paneles de lib/pruebas.ts): invitación de ejemplo que solo existe en pantalla
  const tutorial = conTutorial(urlBoda)
  const [verEjemplo, setVerEjemplo] = useState<EstadoEjemplo>(false)
  const invEjemplo: Invitado | null = verEjemplo ? {
    id: '00000000-0000-0000-0000-000000000000',
    nombre: usaNombres ? 'Familia Pérez' : 'Familia Ejemplo',
    pases: usaNombres ? 3 : 2,
    pases_menores: 0,
    pases_confirmados: verEjemplo === 'confirmado' ? 2 : 0,
    nombres_confirmados: verEjemplo === 'confirmado' ? (usaNombres ? ['Juan Pérez', 'María Pérez'] : ['Ana Ejemplo', 'Luis Ejemplo']) : null,
    nombres_asignados: usaNombres ? ['Juan Pérez', 'María Pérez', 'Óscar Pérez'] : null,
    telefono: '5512345678',
    estado: verEjemplo,
    url_boda: urlBoda,
    created_at: new Date().toISOString(),
  } : null
  const conEjemplo = invEjemplo ? [invEjemplo, ...invitados] : invitados

  return (
    <div className="space-y-6">
      {tutorial && <RecorridoEterna onEjemplo={setVerEjemplo} evento={nombreBoda} nombres={usaNombres} />}

      <div data-tour="resumen"><ResumenCards invitados={conEjemplo} /></div>

      <AddGuestForm urlBoda={urlBoda.trim().replace(/\/+$/, '')} onAdded={fetchInvitados} showMenores={usaMenores} nombresMode={usaNombres} />

      {usaImportar && (
        <ImportarLista urlBoda={urlBoda} onAdded={fetchInvitados} showMenores={usaMenores} nombresMode={usaNombres} />
      )}

      <div data-tour="confirmados"><ListaConfirmados invitados={conEjemplo} nombreBoda={nombreBoda} /></div>

      {eventoSolteros && <SolterosSeccion solteros={solteros} />}

      {/* Filtros */}
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Filtrar invitaciones', 'Filter invitations')}>
        {filters.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className="px-4 py-1.5 rounded-full text-xs font-medium uppercase tracking-wider transition-all duration-200 active:scale-95"
            style={filter === f.key
              ? {
                  background: 'linear-gradient(135deg, #C9A961, #A88A4B)',
                  color: '#FFFCF6',
                  boxShadow: '0 3px 12px rgba(168,138,75,0.32)',
                }
              : {
                  background: 'rgb(var(--surface-rgb) / 0.55)',
                  color: 'var(--bronze-t)',
                  border: '1px solid rgba(168,138,75,0.25)',
                }
            }
          >
            {f.label}
            {f.key !== 'todos' && (
              <span className="ml-1.5 opacity-70 tabular-nums">
                {f.key === 'declino' ? invitados.filter(tieneBaja).length : f.key === 'sin_usar' ? nSinUsar : invitados.filter(i => i.estado === f.key).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Invitación de ejemplo del tutorial: nunca se guarda ni se envía */}
      {invEjemplo && (
        <div data-tour="demo">
          <GuestCard invitado={invEjemplo} nombreBoda={nombreBoda} showMenores={usaMenores} onDeleted={() => {}} />
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label={tr('Cargando invitaciones', 'Loading invitations')}>
          {[1,2,3].map(i => (
            <div key={i} className="h-16 rounded-2xl animate-pulse" style={{ background: 'rgb(var(--surface-rgb) / 0.5)' }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-14" role="status">
          <p className="text-3xl mb-3" style={{ color: 'var(--gold-t)', opacity: 0.55 }}>✦</p>
          <p className="serif text-base font-medium" style={{ color: 'var(--ink)' }}>
            {filter === 'todos' ? tr('Aún no hay invitaciones', 'No invitations yet') : tr('Sin invitaciones en este filtro', 'No invitations in this filter')}
          </p>
          {filter === 'todos' && (
            <p className="text-xs mt-1.5" style={{ color: 'var(--muted)' }}>
              {tr('Usa el formulario de arriba para agregar la primera.', 'Use the form above to add the first one.')}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2.5" aria-label={tr('Lista de invitaciones', 'Invitation list')}>
          {filtered.map(inv => (
            <GuestCard key={inv.id} invitado={inv} nombreBoda={nombreBoda} showMenores={usaMenores} onDeleted={fetchInvitados}
              extra={eventoSolteros ? <SolterosEnTarjeta solteros={solterosDe(inv.nombre)} /> : undefined} />
          ))}
        </div>
      )}
    </div>
  )
}
