/**
 * Apertura del inicio (ver src/lib/splash.ts): fondo verde de la marca, caen y
 * rebotan la pelota de fútbol (0–0,4 s), la de tenis (0,25–0,65 s) y la de
 * pádel (0,5–0,9 s); se juntan al centro y se transforman en el logo +
 * "depoturnos" (0,9–1,25 s) y todo se va con un fundido (1,25–1,5 s).
 * Solo SVG + CSS (keyframes "splash-*" en globals.css). Está oculta salvo que
 * <html> tenga la clase "splash", que pone el script del <head>.
 */
export function Splash() {
  return (
    <div className="splash-overlay" aria-hidden="true" data-testid="apertura">
      <div className="splash-stage">
        {/* Fútbol */}
        <div className="splash-ball" style={{ ['--x' as string]: '-72px', ['--d' as string]: '0s' }}>
          <div className="splash-drop">
            <svg viewBox="0 0 48 48" width="48" height="48">
              <defs><clipPath id="splash-futbol"><circle cx="24" cy="24" r="22" /></clipPath></defs>
              <circle cx="24" cy="24" r="22" fill="#FFFFFF" />
              <g clipPath="url(#splash-futbol)" fill="#0B3D2E">
                <path d="M24 16l7.6 5.5-2.9 8.9h-9.4l-2.9-8.9z" />
                <path d="M19 1h10l1 6-6 3.5-6-3.5z" /><path d="M43 14l4 9-4.5 4.5-5.5-2 .5-7z" /><path d="M5 14l-4 9 4.5 4.5 5.5-2-.5-7z" />
                <path d="M34 44l-6 5-3-6 4-5.5 6 .5z" /><path d="M14 44l6 5 3-6-4-5.5-6 .5z" />
              </g>
              <path d="M24 16V9.5M31.6 21.5l6.4-2.4M28.7 30.4l3.6 6M19.3 30.4l-3.6 6M16.4 21.5 10 19.1" stroke="#0B3D2E" strokeWidth="1.6" fill="none" />
              <circle cx="24" cy="24" r="22" fill="none" stroke="#0B3D2E" strokeOpacity="0.25" strokeWidth="1" />
            </svg>
          </div>
        </div>
        {/* Tenis */}
        <div className="splash-ball" style={{ ['--x' as string]: '0px', ['--d' as string]: '0.25s' }}>
          <div className="splash-drop">
            <svg viewBox="0 0 48 48" width="44" height="44">
              <circle cx="24" cy="24" r="22" fill="#E6F75A" />
              <path d="M8.5 8.5c8.6 8.6 8.6 22.4 0 31M39.5 8.5c-8.6 8.6-8.6 22.4 0 31" stroke="#FFFFFF" strokeWidth="2.8" fill="none" strokeLinecap="round" />
            </svg>
          </div>
        </div>
        {/* Pádel */}
        <div className="splash-ball" style={{ ['--x' as string]: '72px', ['--d' as string]: '0.5s' }}>
          <div className="splash-drop">
            <svg viewBox="0 0 48 48" width="38" height="38">
              <circle cx="24" cy="24" r="22" fill="#F7D046" />
              <path d="M8.5 8.5c8.6 8.6 8.6 22.4 0 31M39.5 8.5c-8.6 8.6-8.6 22.4 0 31" stroke="#FFFFFF" strokeWidth="2.8" fill="none" strokeLinecap="round" />
            </svg>
          </div>
        </div>
        {/* Logo: pin lima de contorno con la pelota + "depo" blanco y "turnos" lima (Outfit) */}
        <div className="splash-logo">
          <svg viewBox="10 1 76 94" width="52" height="64">
            <path d="M48 92 C22 62 14 50 14 38 A34 34 0 0 1 82 38 C82 50 74 62 48 92 Z" fill="none" stroke="#D4F34A" strokeWidth="5" strokeLinejoin="round" />
            <circle cx="48" cy="38" r="20" fill="#D4F34A" />
            <path d="M34 28 Q46 38 34 48 M62 28 Q50 38 62 48" stroke="#0B3D2E" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          </svg>
          <span className="splash-word">
            <span className="font-medium text-white">depo</span>
            <span className="font-extrabold text-[#D4F34A]">turnos</span>
          </span>
        </div>
      </div>
    </div>
  );
}
