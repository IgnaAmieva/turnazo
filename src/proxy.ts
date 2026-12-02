import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { PRE_PREFIX, preRenderedPath } from '@/lib/pre-rendered'

/** Rutas que necesitan saber quién es (y renovar la sesión). El resto (la web pública) no pregunta a Supabase Auth. */
const AUTH_PATHS = ['/panel', '/admin', '/login', '/registro', '/cuenta', '/mis-turnos']

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Páginas públicas pre-armadas (ISR): /_isr solo se llega desviado desde acá
  if (pathname === PRE_PREFIX || pathname.startsWith(`${PRE_PREFIX}/`)) {
    return new NextResponse(null, { status: 404 })
  }
  const pre = preRenderedPath({
    method: request.method, pathname, search: request.nextUrl.search, rsc: request.headers.has('rsc'),
  })
  if (pre) {
    const url = request.nextUrl.clone()
    url.pathname = pre
    return NextResponse.rewrite(url)
  }
  if (!AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // /admin: además, el layout verifica el rol con is_superadmin() en el servidor
  if (!user && (pathname.startsWith('/panel') || pathname.startsWith('/admin'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && (pathname === '/login' || pathname === '/registro')) {
    const url = request.nextUrl.clone()
    url.pathname = '/panel'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
