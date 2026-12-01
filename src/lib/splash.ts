/**
 * Animación de apertura del inicio (src/components/splash.tsx + globals.css).
 *
 * Este script va en el <head> (antes de pintar) y decide si se muestra:
 *   - solo en la primera carga de la sesión (sessionStorage) y solo en "/";
 *   - nunca en navegadores automatizados (navigator.webdriver: tests E2E);
 *   - nunca bloquea: se saca sola a los 1,5 s (0,4 s con "reducir movimiento")
 *     aunque React no haya cargado, y tocar la pantalla la saltea.
 * Mostrar = poner la clase "splash" en <html>; el dibujo ya viene en el HTML del inicio.
 */
export const SPLASH_KEY = 'depoturnos-apertura';
export const SPLASH_MS = 1500;
export const SPLASH_REDUCED_MS = 400;

export const SPLASH_SCRIPT = `(function(){try{
if(location.pathname!=='/'||navigator.webdriver)return;
if(sessionStorage.getItem(${JSON.stringify(SPLASH_KEY)}))return;
sessionStorage.setItem(${JSON.stringify(SPLASH_KEY)},'1');
var root=document.documentElement;root.classList.add('splash');
var reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var done=function(){root.classList.remove('splash');removeEventListener('pointerdown',done,true);removeEventListener('keydown',done,true);};
setTimeout(done,reduced?${SPLASH_REDUCED_MS}:${SPLASH_MS});
addEventListener('pointerdown',done,true);addEventListener('keydown',done,true);
}catch(e){}})();`;
