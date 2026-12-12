import { createClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

// Si en el panel renombran una invitacion, el link ya enviado sigue llevando el
// nombre anterior. La tabla invitados_alias (la llena un trigger al renombrar)
// guarda esos nombres viejos. Solo se consulta cuando el nombre NO coincide con
// ninguna invitacion: lo que hoy ya encuentra, se sigue encontrando igual.
async function idPorAlias(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  nombre: string,
  urlBoda: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('invitados_alias')
    .select('invitado_id')
    .eq('url_boda', normalizeUrl(urlBoda))
    .ilike('nombre', nombre.trim())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return (data as { invitado_id?: string } | null)?.invitado_id ?? null
}

export async function POST(req: NextRequest) {
  const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL  ?? ''
  const supabaseKey  = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
  const supabase     = createClient(supabaseUrl, supabaseKey)

  let body: {
    id?: string
    nombre?: string
    estado?: string
    pases?: number
    pases_confirmados?: number
    nombres_confirmados?: string[]
    url_boda?: string
  }

  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400, headers: CORS_HEADERS })
  }

  const { id, nombre, estado = 'confirmado', pases, pases_confirmados, nombres_confirmados, url_boda } = body

  if (!id && !nombre) {
    return Response.json({ error: 'id o nombre es requerido' }, { status: 400, headers: CORS_HEADERS })
  }

  const updateData: Record<string, unknown> = { estado }
  if (typeof pases_confirmados === 'number') {
    updateData.pases_confirmados = pases_confirmados
  }
  // Al declinar conservamos los nombres ya guardados (no se sobreescriben),
  // para que al re-confirmar el invitado no tenga que volver a escribirlos.
  if (estado !== 'declino' && Array.isArray(nombres_confirmados)) {
    updateData.nombres_confirmados = nombres_confirmados
      .map(n => (typeof n === 'string' ? n.trim() : ''))
      .filter(n => n.length > 0)
  }

  // Buscar por nombre (case-insensitive, trimmed).
  // `.eq('bloqueado', false)` deja fuera a las invitaciones bloqueadas: aunque
  // alguien tenga la página abierta desde antes, su envío ya no las toca.
  // Dos invitaciones con el MISMO nombre en la misma boda hacen que el UPDATE
  // por nombre escriba en las dos: la respuesta de una se copia en la otra y
  // salen confirmaciones dobles. Se resuelve a que fila se escribe ANTES.
  let idDestino = id
  let duplicados = 0

  if (!idDestino && url_boda) {
    const { data: candidatas } = await supabase
      .from('invitados')
      .select('id,bloqueado')
      .ilike('nombre', (nombre as string).trim())
      .eq('url_boda', normalizeUrl(url_boda))
      .order('created_at', { ascending: true })

    // Si hay varias con el mismo nombre se escribe SOLO en la mas antigua (la
    // invitacion original). Antes se escribia en todas y la respuesta de una
    // aparecia tambien en la otra. No se rechaza el envio: hay bodas que ya
    // tienen nombres repetidos y sus invitados deben poder confirmar.
    if (candidatas && candidatas.length > 0) {
      // Entre repetidas se prefiere una abierta; si todas estan bloqueadas se
      // toma la primera y el flujo de abajo responde 423 como debe ser.
      const abierta = candidatas.find(c => !c.bloqueado)
      idDestino = (abierta ?? candidatas[0]).id
      if (candidatas.length > 1) duplicados = candidatas.length
    } else {
      // Ninguna se llama asi: puede ser un link enviado antes de un renombre.
      // Si la renombrada ya no existe, el bloque de abajo responde 410.
      const alias = await idPorAlias(supabase, nombre as string, url_boda)
      if (alias) idDestino = alias
    }
  }

  let query = supabase
    .from('invitados')
    .update(updateData)
    .eq('bloqueado', false)

  // Con `id` el link sobrevive a que el cliente renombre la invitacion.
  if (idDestino) {
    query = query.eq('id', idDestino)
  } else {
    query = query.ilike('nombre', (nombre as string).trim())
  }

  if (url_boda) {
    query = query.eq('url_boda', normalizeUrl(url_boda))
  }

  // .select() devuelve las filas actualizadas → así sabemos si encontró al invitado
  const { data: updated, error } = await query.select('id')

  if (error) {
    return Response.json({ error: error.message }, { status: 500, headers: CORS_HEADERS })
  }

  const matched = Array.isArray(updated) ? updated.length : 0

  // Si no coincidió ninguna invitación (link sin ?para= o nombre nuevo),
  // creamos una nueva entrada para no perder la confirmación — siempre que
  // venga un nombre real (no el genérico "Invitado") y un url_boda.
  if (matched === 0 && idDestino) {
    // Un link por id solo existe si la invitacion se creo en el panel: aqui
    // NUNCA se recrea. O esta bloqueada, o la borraron.
    const { data: fila } = await supabase
      .from('invitados')
      .select('bloqueado')
      .eq('id', idDestino)
      .maybeSingle()

    return Response.json(
      fila
        ? { ok: false, matched: 0, error: 'respuestas_cerradas' }
        : { ok: false, matched: 0, error: 'invitacion_borrada' },
      { status: fila ? 423 : 410, headers: CORS_HEADERS }
    )
  }

  if (matched === 0) {
    const nombreLimpio = (nombre as string).trim()
    const esGenerico = nombreLimpio.toLowerCase() === 'invitado'

    if (esGenerico || !url_boda) {
      return Response.json(
        { ok: false, matched: 0, error: 'no_match' },
        { status: 404, headers: CORS_HEADERS }
      )
    }

    // La invitación puede existir y estar BLOQUEADA: el UPDATE la excluyó y
    // por eso matched es 0. Sin este corte se crearía un duplicado con el
    // mismo nombre, que es peor que no registrar nada.
    const { data: bloqueada } = await supabase
      .from('invitados')
      .select('id')
      .ilike('nombre', nombreLimpio)
      .eq('url_boda', normalizeUrl(url_boda))
      .eq('bloqueado', true)
      .limit(1)
      .maybeSingle()

    if (bloqueada) {
      return Response.json(
        { ok: false, matched: 0, error: 'respuestas_cerradas' },
        { status: 423, headers: CORS_HEADERS }
      )
    }

    // Borrado definitivo (opt-in por boda): si la boda tiene la bandera
    // encendida y esta invitación fue borrada a propósito desde el panel, NO
    // la recreamos. Sin la bandera, el comportamiento es el de siempre —
    // las bodas ya entregadas no cambian.
    const urlNormalizada = normalizeUrl(url_boda)
    const { data: boda } = await supabase
      .from('bodas')
      .select('borrado_definitivo')
      .eq('url_boda', urlNormalizada)
      .maybeSingle()

    if (boda?.borrado_definitivo) {
      const { data: lapida } = await supabase
        .from('invitados_borrados')
        .select('id')
        .ilike('nombre', nombreLimpio)
        .eq('url_boda', urlNormalizada)
        .limit(1)
        .maybeSingle()

      if (lapida) {
        return Response.json(
          { ok: false, matched: 0, error: 'invitacion_borrada' },
          { status: 410, headers: CORS_HEADERS }
        )
      }
    }

    const nombresLimpios = Array.isArray(nombres_confirmados)
      ? nombres_confirmados.map(n => (typeof n === 'string' ? n.trim() : '')).filter(n => n.length > 0)
      : []
    const capacidad = Math.max(
      1,
      typeof pases === 'number' ? pases : 0,
      typeof pases_confirmados === 'number' ? pases_confirmados : 0,
      nombresLimpios.length,
    )

    const { error: insError } = await supabase.from('invitados').insert({
      nombre: nombreLimpio,
      url_boda: urlNormalizada,
      estado,
      pases: capacidad,
      pases_menores: 0,
      pases_confirmados: typeof pases_confirmados === 'number' ? pases_confirmados : 0,
      nombres_confirmados: nombresLimpios,
    })

    if (insError) {
      return Response.json({ error: insError.message }, { status: 500, headers: CORS_HEADERS })
    }

    return Response.json({ ok: true, matched: 0, created: true, estado }, { headers: CORS_HEADERS })
  }

  return Response.json({ ok: true, matched, estado, pases_confirmados, ...(duplicados > 1 ? { duplicados } : {}) }, { headers: CORS_HEADERS })
}

export async function GET(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL  ?? ''
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
  const supabase    = createClient(supabaseUrl, supabaseKey)

  const url     = new URL(req.url)
  const id      = url.searchParams.get('id')
  const nombre  = url.searchParams.get('nombre')
  const urlBoda = url.searchParams.get('url_boda')

  if ((!id && !nombre) || !urlBoda) {
    return Response.json(
      { error: 'id (o nombre) y url_boda son requeridos' },
      { status: 400, headers: CORS_HEADERS }
    )
  }

  // El `id` va primero: el nombre puede haber cambiado desde que se envio el
  // link, y la invitacion necesita leer el nombre y los pases de AHORA.
  let consulta = supabase
    .from('invitados')
    .select('id,nombre,estado,pases,pases_menores,pases_confirmados,nombres_confirmados,nombres_asignados,bloqueado')
    .eq('url_boda', normalizeUrl(urlBoda))

  consulta = id ? consulta.eq('id', id) : consulta.ilike('nombre', (nombre as string).trim())

  const primera = await consulta.limit(1).maybeSingle()
  let data = primera.data
  const error = primera.error

  if (error) {
    return Response.json({ error: error.message }, { status: 500, headers: CORS_HEADERS })
  }

  // Link enviado antes de un renombre: se devuelve la invitacion con sus datos
  // de ahora (nombre, pases y nombres asignados actuales).
  if (!data && !id && nombre) {
    const alias = await idPorAlias(supabase, nombre, urlBoda)
    if (alias) {
      const r = await supabase
        .from('invitados')
        .select('id,nombre,estado,pases,pases_menores,pases_confirmados,nombres_confirmados,nombres_asignados,bloqueado')
        .eq('url_boda', normalizeUrl(urlBoda))
        .eq('id', alias)
        .maybeSingle()
      if (r.error) return Response.json({ error: r.error.message }, { status: 500, headers: CORS_HEADERS })
      data = r.data
    }
  }

  return Response.json({ ok: true, invitado: data ?? null }, { headers: CORS_HEADERS })
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
