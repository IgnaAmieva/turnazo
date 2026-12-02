/**
 * Legales: datos del titular en un solo archivo y aceptación de los términos
 * en el registro de dueños (Supabase y captcha simulados: no se crea ninguna
 * cuenta real ni se manda ningún mail).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LEGAL, legalPending, legalUpdatedLabel } from "@/lib/legal-config";

const h = vi.hoisted(() => ({
  signUp: vi.fn(),
  updateUserById: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signUp: h.signUp } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: { updateUserById: h.updateUserById } } }) }));
vi.mock("@/lib/abuse", () => ({ checkAuthAbuse: vi.fn(async () => null) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error("NEXT_REDIRECT " + u); } }));

import { registerAction } from "@/app/actions/auth";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
const OK = { email: "nuevo@turnazo.test", password: "ClaveSegura123", confirm: "ClaveSegura123" };

describe("legal-config", () => {
  it("los datos del titular salen de un solo lugar; pendiente = algún valor entre corchetes", () => {
    expect(LEGAL.localidad).toBe("Tunuyán, Mendoza");
    const anyBracket = [LEGAL.titular, LEGAL.cuit, LEGAL.domicilio, LEGAL.mail].some((v) => v.startsWith("["));
    expect(legalPending()).toBe(anyBracket);
  });
  it("fecha de última actualización en castellano", () => {
    expect(legalUpdatedLabel()).toBe("1 de diciembre de 2026");
  });
});

describe("registro: aceptación de los términos", () => {
  beforeEach(() => {
    h.signUp.mockReset();
    h.updateUserById.mockReset();
    h.updateUserById.mockResolvedValue({ error: null });
  });

  it("sin la casilla: error en el campo y no se crea la cuenta", async () => {
    const r = await registerAction({}, form(OK));
    expect(r.fieldErrors?.terms?.[0]).toMatch(/aceptar los términos/);
    expect(h.signUp).not.toHaveBeenCalled();
  });

  it("con la casilla: guarda fecha y versión en la cuenta (user_metadata y app_metadata)", async () => {
    h.signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{ id: "i1" }] }, session: null }, error: null });
    const before = Date.now();
    const r = await registerAction({}, form({ ...OK, terms: "on" }));
    expect(r.message).toMatch(/confirmar la cuenta/);

    const opts = h.signUp.mock.calls[0][0].options.data;
    expect(opts.terms_version).toBe(LEGAL.version);
    expect(new Date(opts.terms_accepted_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(h.updateUserById).toHaveBeenCalledWith("u1", { app_metadata: opts });
  });

  it("mail ya registrado (sin identities): no toca app_metadata y responde igual", async () => {
    h.signUp.mockResolvedValue({ data: { user: { id: "fake", identities: [] }, session: null }, error: null });
    const r = await registerAction({}, form({ ...OK, terms: "on" }));
    expect(r.message).toMatch(/confirmar la cuenta/);
    expect(h.updateUserById).not.toHaveBeenCalled();
  });

  it("con sesión (sin confirmación por mail): entra al panel", async () => {
    h.signUp.mockResolvedValue({ data: { user: { id: "u2", identities: [{ id: "i" }] }, session: { access_token: "x" } }, error: null });
    await expect(registerAction({}, form({ ...OK, terms: "on" }))).rejects.toThrow("NEXT_REDIRECT /panel");
    expect(h.updateUserById).toHaveBeenCalledTimes(1);
  });
});
