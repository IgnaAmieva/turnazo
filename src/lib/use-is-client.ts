import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * true en el navegador, false mientras renderiza el servidor (y en la hidratación).
 * Para lo que necesita `document` durante el render, como `createPortal(…, document.body)`:
 * en el servidor no existe y la página daba "ReferenceError: document is not defined".
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
