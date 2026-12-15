const local = "http://127.0.0.1:54321";
if (
  process.env.NEXT_PUBLIC_SUPABASE_URL !== local ||
  process.env.MP_PLATFORM_ACCESS_TOKEN ||
  process.env.MP_CLIENT_SECRET
) {
  throw new Error(
    "Las pruebas con escritura requieren Supabase local en " + local,
  );
}
export const SUPABASE_URL = local;
