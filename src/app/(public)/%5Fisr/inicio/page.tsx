import type { Metadata } from "next";
import HomePage from "../../page";

/** El inicio sin parámetros, pre-armado (ver src/lib/pre-rendered.ts). */
export const revalidate = 20;
export const metadata: Metadata = { title: "¿Jugamos hoy?" };

export default function PreHomePage() {
  return <HomePage searchParams={Promise.resolve({})} />;
}
