<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## DepoTurnos

- Antes de ejecutar integración o Playwright, comprobar el destino real. Las suites históricas cargan `.env.local` y escriben o eliminan registros. Para la validación con datos ficticios ver `docs/VALIDACION-042.md`.
- Mantener inmutables las migraciones aplicadas. La 041 ya se aplicó en el proyecto compartido. La 042 requiere validación y aprobación para producción.
- Validar permisos en servidor y base por complejo. Nunca ampliar permisos de un empleado si falla la lectura.
