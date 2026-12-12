# Inscripciones y matrículas 2027

Página de **continuidad 2027** del colegio **La Católica**: convence a las familias de que sus hijos sigan en el colegio (sobre todo en los pasos de Inicial 5 años a 1.º de Primaria y de 6.º de Primaria a Secundaria) y les pide reservar la vacante 2027 con un formulario. Usa el mismo servidor Node.js, la consulta de DNI con ApisPerú (RENIEC), el registro en el Google Sheet existente y la confirmación por WhatsApp. El portal **no genera PDF**. Estilos según la guía de estilos de La Católica: `public/css/tokens.css` (colores, tipografía, sombras y movimiento) y `public/css/site.css` (página y formulario).

## Estructura del proyecto

```
.
├── public/                    Frontend estático (lo único que publica el servidor)
│   ├── index.html
│   ├── css/
│   │   ├── tokens.css         Tokens de la guía de estilos (navy, oro, rojo; Bitter y Poppins)
│   │   └── site.css           Portada, secciones, formulario de reserva y diálogos
│   ├── js/
│   │   ├── etapas.js          Los 14 grados (Inicial 3 años a 5.º de Secundaria) y el grado siguiente
│   │   ├── landing.js         Selector de grado, línea de trayectoria, comparador y animaciones
│   │   └── reserva.js         Formulario en tres pasos, consulta DNI, envío y WhatsApp
│   └── assets/img/            Logo, ícono y foto del colegio (WebP)
├── api/index.js               Entrada de Vercel (expone la app Express como función)
├── backend/                   Servidor Express: API, validación y consulta de DNI
├── google-apps-script/        Script que escribe en el Google Sheet
├── scripts/iniciar.ps1        Arranque en Windows
├── docs/                      Guías de despliegue (Vercel y subdominio)
├── tests/                     Pruebas con node:test
├── vercel.json                Configuración de Vercel (rutas, función y encabezados)
├── .vscode/launch.json        Perfil F5 de Visual Studio Code
└── .env.example               Variables de entorno necesarias
```

## Página de continuidad

Secciones, en orden: portada con el **selector de grado** («¿En qué grado está su hijo hoy?»), cifras del colegio, **línea de trayectoria** de los 14 grados («un mismo currículo»), los dos **grandes cambios** (5 años → 1.º grado y 6.º grado → 1.º año), seis **razones para quedarse**, el comparador **«Si se queda / Si cambia de colegio»**, marquesina, **formulario de reserva**, preguntas frecuentes, pre-footer y footer. El botón flotante de WhatsApp se aparta mientras se llena el formulario.

- El selector calcula el grado 2027, pinta la trayectoria («le quedan N años») y su botón lleva al formulario con el grado ya elegido. Quien está en 5.º de Secundaria ve una felicitación y no puede reservar.
- Los datos del colegio (horarios, horas semanales, tamaño de aulas, Cubicol, Cambridge English, psicólogo por nivel, desde 2005) salen de la landing oficial `la-catolica-landing.vercel.app`. La cuenta regresiva apunta al 1 de enero de 2027, cuando se abren las vacantes para estudiantes nuevos, y desaparece después.
- Movimiento: curvas `ease-out` propias, botones que se hunden al presionar, apariciones al hacer scroll una sola vez, hover solo con mouse. Con «reducir movimiento» no hay desplazamientos ni marquesina.

### Formulario de reserva

Tres pasos: **Estudiante** (nombre, DNI y grado que cursa en 2026; hasta seis hijos), **Familia** (DNI y celular de la madre y del padre con autocompletado de nombres, correo y dirección) y **Confirmar** (resumen y aceptación de términos y Ley N.° 29733). Se envía a `POST /api/matriculas` con `tipo: 'promovido'` y el **grado 2027** de cada estudiante, así cada uno queda en la pestaña de su grado del Google Sheet, igual que una matrícula de alumno promovido. Inicial 3, 4 y 5 años corresponden a `Kinder I`, `II` y `III`. El servidor y el Apps Script no cambiaron.

## Ejecutar

Requiere Node.js 22 o superior. Instalar dependencias con `pnpm install --frozen-lockfile` (o `npm install`). Copiar `.env.example` a `.env` y ejecutar `npm start`. Abrir http://localhost:3000. No abrir `public/index.html` directamente ni usar Live Server: las rutas `/api` requieren el servidor.

En Visual Studio Code, abre la carpeta raíz del proyecto y pulsa **F5** con el perfil **Matrículas: servidor y API de DNI**. Cuando la terminal muestre `Matrículas: http://localhost:3000`, abre o recarga esa dirección. En Windows, el perfil usa `scripts/iniciar.ps1`, que también puede encontrar el Node.js de Codex si no hay una instalación en el PATH. Para que ApisPerú responda, el archivo local `.env` debe contener `APISPERU_TOKEN`.

`npm test` ejecuta la validación, la consulta DNI simulada, el flujo del formulario y de la confirmación por WhatsApp, el puente de Google Sheets simulado y las pruebas de la API, sin escribir en Google ni consumir consultas de ApisPerú.

En esta PC también se puede ejecutar `.\scripts\iniciar.ps1` desde PowerShell: usa Node instalado o el runtime local de Codex. Mantener la terminal abierta mientras se usa el sitio. La conexión de Google ya fue configurada localmente en `.env`; ese archivo no se comparte por Git.

## Conectar el Google Sheet

1. En el archivo https://docs.google.com/spreadsheets/d/1oOGKUDzX903fU2YVHHEI5ObxZYpP-Xeo7wuXhT2aZM8/edit abrir **Extensiones → Apps Script**.
2. Copiar `google-apps-script/Code.gs` al editor. Configurar el manifiesto según `appsscript.json` para usar únicamente el permiso de hojas de cálculo.
3. Generar una clave aleatoria larga (32 bytes o más). Guardarla en **Configuración del proyecto → Propiedades del script**, nombre `BACKEND_SECRET`. Guardar la misma clave en `.env` como `GOOGLE_SCRIPT_SECRET`. Nunca incluirla en el frontend ni en Git.
4. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como propietario, acceso **Cualquier usuario**. Autorizar el acceso a Google Sheets. El script verifica la clave del servidor antes de acceder al documento y no ofrece lectura pública.
5. Pegar la URL terminada en `/exec` en `GOOGLE_SCRIPT_URL` de `.env` y reiniciar el servidor. Al cambiar el script, actualizar la implementación a una versión nueva.

### Datos y plantilla

- Cada alumno se ubica según grado y nivel: `Kinder I` a `Kinder III`, `1ro PRIM` a `6to PRIM`, `1ro SEC` a `5to SEC`.
- Se llena la primera fila libre desde la 6, columnas B:L: número, nombre, grado, DNI, colegio de procedencia, madre/apoderado y celular, padre/apoderado y celular, dirección, correo.
- Nunca se escriben las columnas de pagos M en adelante. El portal no muestra montos ni emite comprobantes.
- La pestaña `REGISTROS WEB` conserva la solicitud completa en JSON (todos los alumnos, parentescos, DNI, teléfonos, correo, dirección, ocupación), fecha, tipo e identificador. Las notas de los nombres guardan el identificador para recuperar envíos interrumpidos.
- Se usa un bloqueo para escrituras simultáneas y un identificador para reintentos. Un DNI ya registrado en el mismo grado no se sobrescribe. Los errores o filas agotadas aparecen en el formulario; no se anuncia éxito sin confirmación de Google.
- Si se agotan las filas preparadas, ampliar la plantilla con su formato antes de volver a enviar.

## Consulta DNI y formulario

Activar el plan de Consultas DNI/RUC en ApisPerú y configurar `APISPERU_TOKEN` en `.env`. La cuenta de esta PC ya quedó activada en el plan gratuito y el token está configurado. No incluir `.env` en Git.

El servidor consulta `https://dniruc.apisperu.com/api/v1/dni/{dni}` con `Authorization: Bearer` y devuelve únicamente nombres y dirección, si existe. El frontend consulta al completar 8 dígitos, reutiliza resultados en memoria y descarta respuestas anteriores si el DNI cambió. El DNI se envía en el cuerpo del POST, no en la URL de la web. El endpoint tiene un límite adicional de 10 consultas por minuto por IP.

La [documentación oficial de DNI](https://dniruc.apisperu.com/doc#tag/dni) incluye nombres y apellidos, **no dirección**. Por eso la dirección se solicita aparte después de la consulta; nunca se inventa ni se considera la dirección de una empresa obtenida por RUC como domicilio personal. Si falla la consulta o se agota el cupo gratuito, se ofrece completar los nombres manualmente. El formulario pide siempre **los datos de la madre y los del padre** (bloques «Datos de la madre» y «Datos del padre»): DNI y celular de cada uno son obligatorios y los nombres se completan con la consulta de DNI o manualmente. No se puede enviar la reserva sin ambos, y la madre y el padre no pueden tener el mismo DNI; el servidor vuelve a comprobarlo. El correo y la dirección son de la familia (la ocupación ya no se pide; el servidor la acepta vacía). En Sheets, cada uno ocupa su columna y su fila.

## Confirmación por WhatsApp (sin PDF)

**Reservar vacante 2027** funciona con un solo clic: guarda los datos en Google Sheets y, en cuanto Google confirma el registro, abre un cuadro con el mensaje de confirmación ya escrito y el botón **Confirmar por WhatsApp**, que abre el chat del colegio **+51 944 795 791** (`https://wa.me/51944795791?text=…`). Si Google no confirma el registro, no se ofrece WhatsApp. No se genera ni se descarga ningún archivo, y todo ocurre en el navegador de la familia: funciona igual en `localhost` y en Vercel, y el servidor no abre sesiones de WhatsApp.

El mensaje dice que la familia reservó la vacante 2027 para que su hijo o hijos continúen, lista hasta cinco estudiantes con el grado al que pasan y su DNI (si hay más, «y N estudiantes más»), el nombre y el celular de la madre y del padre, y un **código de registro**: los primeros 8 caracteres del identificador guardado en la columna ID de la pestaña `REGISTROS WEB`, para que el colegio lo ubique rápido en Sheets. Ejemplo:

```
Hola, colegio La Católica. Acabo de reservar en el portal la vacante 2027 para que mi hijo o hija continúe en el colegio.
Estudiante:
1. APELLIDOS NOMBRES · pasa a 1.º grado de Primaria · DNI 00000001
Madre: APELLIDOS NOMBRES · cel. 900000001
Padre: APELLIDOS NOMBRES · cel. 900000002
Código de registro: 1A2B3C4D
```

- **Un solo botón:** tras guardar, el botón principal pasa a **Confirmar por WhatsApp** y vuelve a abrir el cuadro sin repetir la reserva. Bajo el formulario queda además el enlace **Confirmar por WhatsApp**.
- **El mensaje solo sale cuando la familia pulsa Enviar** en WhatsApp: el portal nunca envía nada solo. Por eso, la fila en Sheets es la prueba del registro y el mensaje es el aviso al colegio.
- **Si se edita el formulario** después de enviar, el botón vuelve a **Reservar vacante 2027** y el siguiente envío es una solicitud nueva.
- Para cambiar el número del colegio hay que editar `SCHOOL_PHONE` y `SCHOOL_PHONE_LABEL` en `public/js/reserva.js` y los textos legales de `public/index.html` (términos y protección de datos). Las pruebas fallan si queda el número anterior.

## Publicar

El portal se publica en **Vercel** y se enlaza desde la landing de WordPress con un subdominio (por ejemplo `matricula.<dominio-del-colegio>`). La guía completa, con los registros DNS que debe crear el equipo de WordPress, está en [docs/DESPLIEGUE-VERCEL.md](docs/DESPLIEGUE-VERCEL.md).

- `public/` lo sirve la CDN de Vercel y `/api/*` lo atiende la función `api/index.js`, que usa la misma app Express que `npm start`.
- `vercel.json` repite en las páginas estáticas los encabezados de seguridad que `helmet` aplica a la API.
- En Vercel, la app confía en el proxy de Vercel (`trust proxy`) para que la comprobación de origen y los límites por IP vean al visitante real. En otro alojamiento detrás de un proxy, ajusta `trust proxy` según la topología antes de abrir el tráfico.
- Las variables `GOOGLE_SCRIPT_URL`, `GOOGLE_SCRIPT_SECRET` y `APISPERU_TOKEN` se cargan en **Vercel → Settings → Environment Variables**, nunca en el repositorio.

Antes de recibir datos reales, revisar los permisos del Sheet: contiene DNI y datos de menores y sus contactos. Mantener acceso solo para las personas autorizadas del colegio. No registrar cuerpos de solicitudes ni claves en los logs. El servidor limita solicitudes y solo publica la carpeta `public/`; el código del servidor, los scripts y `.env` no son accesibles como archivos estáticos.

No se necesita WhatsApp Business Platform: la familia envía el mensaje desde su propio WhatsApp. Un envío automático desde el colegio hacia la familia requeriría esa plataforma de Meta (cuenta verificada, plantilla aprobada y costo por mensaje).
