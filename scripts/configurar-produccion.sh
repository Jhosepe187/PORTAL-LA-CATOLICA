#!/usr/bin/env bash
# Configura las claves de producción en Vercel sin mostrarlas en pantalla y despliega.
# Uso (macOS, desde la carpeta repo):  bash scripts/configurar-produccion.sh
# Requisitos: `vercel login` hecho y el Apps Script ya implementado como aplicación web.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v vercel >/dev/null || { echo "Falta Vercel CLI: npm i -g vercel"; exit 1; }

read -r -p "1/2 · URL /exec de la aplicación web de Apps Script: " SCRIPT_URL
if [[ ! "$SCRIPT_URL" =~ ^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$ ]]; then
  echo "La URL debe tener la forma https://script.google.com/macros/s/…/exec"; exit 1
fi
read -r -s -p "2/2 · Token de ApisPerú (no se mostrará al escribir): " DNI_TOKEN; echo
[[ -n "$DNI_TOKEN" ]] || { echo "Falta el token."; exit 1; }

# Clave compartida servidor ↔ Apps Script: aleatoria, nunca se imprime.
SECRET=$(openssl rand -hex 32)

add() { printf %s "$2" | vercel env add "$1" --environment production --sensitive --force --yes >/dev/null && echo "  ✓ $1 guardada en Vercel (sensible)"; }
echo "Guardando variables en Vercel…"
add GOOGLE_SCRIPT_URL "$SCRIPT_URL"
add GOOGLE_SCRIPT_SECRET "$SECRET"
add APISPERU_TOKEN "$DNI_TOKEN"

# Copia local para probar con `npm start`. .env está en .gitignore y .vercelignore.
umask 077
printf 'PORT=3000\nGOOGLE_SCRIPT_URL=%s\nGOOGLE_SCRIPT_SECRET=%s\nAPISPERU_TOKEN=%s\n' "$SCRIPT_URL" "$SECRET" "$DNI_TOKEN" > .env
echo "  ✓ .env local actualizado (solo en esta Mac)"

printf %s "$SECRET" | pbcopy
unset SECRET DNI_TOKEN
cat <<'EOF'

La clave compartida está en tu portapapeles. En el editor de Apps Script:
  Configuración del proyecto (⚙) → Propiedades del script → Agregar propiedad
  Propiedad: BACKEND_SECRET   Valor: (pegar con Cmd+V) → Guardar
EOF
read -r -p "Presiona Enter cuando la hayas guardado… " _
printf '' | pbcopy
echo "Portapapeles limpiado. Desplegando a producción…"
vercel deploy --prod
