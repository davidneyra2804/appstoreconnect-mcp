# 🍎 appstoreconnect-mcp

[![npm](https://img.shields.io/npm/v/@davidneyra2804/appstoreconnect-mcp.svg)](https://www.npmjs.com/package/@davidneyra2804/appstoreconnect-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)

Un servidor MCP (Model Context Protocol) para la API de App Store Connect de Apple, con
**13 herramientas**: **12 de lectura** y **1 de simulación** (`set_app_availability`, que
simula retirar una app de la venta o volverla a poner en venta).

**El servidor no escribe nada.** No sale ninguna solicitud `POST`, `PATCH` o `DELETE` hacia
App Store Connect. La operación real de retirar o reactivar la venta de una app publicada queda
**pendiente**, porque la documentación de Apple no describe cómo hacerla mediante la API.

El transporte local **stdio** conecta con **Claude Desktop**, **Cursor**, **Windsurf**, o
cualquier otro cliente MCP.

📦 **npm**: [`@davidneyra2804/appstoreconnect-mcp`](https://www.npmjs.com/package/@davidneyra2804/appstoreconnect-mcp)
🍎 **Datos**: apps, versiones del App Store, compilaciones de TestFlight, grupos beta, reseñas, informes de ventas, información de la app, precios, disponibilidad, compras in-app y analítica
🔒 **Escrituras**: ninguna. La herramienta `set_app_availability` solo simula el cambio
🔑 **Credenciales**: clave de la API de App Store Connect (`.p8`), pegada en línea como `APPLE_PRIVATE_KEY`
📄 **Licencia**: MIT — [LICENSE](LICENSE) y [NOTICE](NOTICE)

---

## 💡 Inicio rápido

### 1. Genera una clave de API

1. Ve a [App Store Connect](https://appstoreconnect.apple.com/) → **Users and Access** → **Integrations** → **App Store Connect API**.
2. Crea una clave `.p8` y anota su **Key ID** y su **Issuer ID**. El contenido del archivo
   descargado es lo que va en `APPLE_PRIVATE_KEY`.

### 2. Añade el servidor a tu cliente MCP

```json
{
  "mcpServers": {
    "appstoreconnect": {
      "command": "npx",
      "args": ["-y", "@davidneyra2804/appstoreconnect-mcp"],
      "env": {
        "APPLE_KEY_ID": "TU_KEY_ID",
        "APPLE_ISSUER_ID": "TU_ISSUER_ID",
        "APPLE_PRIVATE_KEY": "[REDACTED PRIVATE KEY]"
      }
    }
  }
}
```

Rutas de los archivos de configuración: Claude Desktop `~/Library/Application Support/Claude/claude_desktop_config.json`,
Cursor `~/.cursor/mcp.json`, Windsurf `~/.codeium/windsurf/mcp_config.json`, VS Code `.vscode/mcp.json`.

`APPLE_PRIVATE_KEY` toma el texto PEM de la clave `.p8`. Se aceptan tres formas: el PEM con
saltos de línea reales, el mismo PEM con los saltos de línea escapados como `\n` (la forma de
arriba, la que sobrevive a un archivo JSON) y el base64 de todo el PEM. La forma en línea es la
recomendada, porque un cliente que corre en otro entorno puede no poder leer una ruta de tu
disco.

Si el cliente corre en la misma máquina que el archivo `.p8`, `APPLE_PRIVATE_KEY_PATH` es una
alternativa a `APPLE_PRIVATE_KEY`:

```json
"env": {
  "APPLE_KEY_ID": "TU_KEY_ID",
  "APPLE_ISSUER_ID": "TU_ISSUER_ID",
  "APPLE_PRIVATE_KEY_PATH": "/ruta/a/la/clave.p8"
}
```

Si están las dos, `APPLE_PRIVATE_KEY` tiene prioridad.

> El servidor intercambia mensajes JSON-RPC por `stdin` y `stdout`. Se espera una terminal
> inactiva.

---

## 🛠️ Herramientas

12 de las 13 herramientas son de lectura. La treceava, `set_app_availability`, **solo
simula** (ver la sección siguiente).

| Herramienta | Argumentos | Devuelve |
| --- | --- | --- |
| `list_apps` | — | Apps visibles para la cuenta: ID, nombre, bundle ID, SKU y estado |
| `get_app` | `appId` | Una app |
| `list_app_store_versions` | `appId` | Versiones del App Store, de la más reciente a la más antigua |
| `list_builds` | `appId` | Compilaciones de TestFlight, de la más reciente a la más antigua |
| `list_beta_groups` | `appId` | Grupos beta de TestFlight |
| `list_customer_reviews` | `appId`, `limit` (1–200, 50 por defecto) | Reseñas de clientes |
| `get_sales_report` | `appId`, `date` (`YYYY-MM-DD`, por defecto ayer) | Unidades e ingresos por moneda |
| `get_app_info_details` | `appId` | Información de la app: estado, clasificación por edad, categorías, y nombre, subtítulo y política de privacidad por idioma |
| `get_app_pricing` | `appId` | Precios por territorio: precio al cliente, ingresos del desarrollador y moneda |
| `get_app_availability` | `appId` | Disponibilidad por territorio: si la app está disponible, fecha de publicación, detalles de reserva y estados de contenido |
| `get_in_app_purchases` | `appId` | Compras in-app: nombre, product ID, tipo y estado |
| `get_analytics` | `appId` | Solicitudes de informes de analítica de la app y los informes que produjeron |
| `set_app_availability` | `appId`, `action` (`remove`\|`restore`), `territories` (opcional), `confirm` (opcional) | Simula retirar una app de la venta o volverla a poner en venta, por territorio. **Nunca escribe nada** |

---

## 🔎 `set_app_availability`

La herramienta simula el cambio de disponibilidad de una app: si deja de estar en venta o
vuelve a estarlo, en un territorio, en varios o en todos los territorios de la app.

> ⚠️ **La operación real está PENDIENTE.** El servidor nunca llama a la API de App Store
> Connect para esta herramienta, ni siquiera con `"confirm": true`. La respuesta indica que no
> se escribió nada y muestra el plan (estado antes y después) como una **simulación**. El
> motivo: la documentación de Apple no describe cómo retirar de la venta una app ya publicada
> mediante la API, ni si `POST /v2/appAvailabilities` reemplaza o combina la disponibilidad
> existente.

### Parámetros que admite la simulación

| Argumento | Obligatorio | Descripción |
| --- | --- | --- |
| `appId` | Sí | El id de la app en App Store Connect (el id opaco del recurso `apps`, no el App Store ID que ve el cliente) |
| `action` | Sí | `remove` simula retirar la app de la venta, `restore` simula volver a ponerla en venta |
| `territories` | No | Códigos de territorio como `["USA","ESP"]`. Si se omite, se simulan todos los territorios de la app |
| `confirm` | No | Debe ser exactamente `true` para confirmar la simulación. **No habilita ninguna escritura** |

El simulador se rechaza, y no devuelve plan, cuando:

- la app tiene **más de un registro de disponibilidad** (por ejemplo, durante un periodo de
  reserva), porque el alcance del cambio sería ambiguo;
- la **lista de territorios no se pudo leer completa**, porque una lista parcial no puede decir
  qué territorios existen;
- el código de territorio es desconocido;
- la lista `territories` está vacía (se leería como *todos los territorios*);
- la app está **fuera del alcance configurado**;
- `action` no es `remove` ni `restore`, o `confirm` no es el booleano `true`.

La herramienta nunca elimina la app y nunca cambia el precio.

### Roles del portal frente al rol de la clave de API

Conviene separar dos conceptos que se confunden con frecuencia:

- **Los roles del portal de App Store Connect** describen qué puede hacer una persona en la
  interfaz web. La ayuda de Apple describe *Remove App From Sale* únicamente en la **interfaz
  web**, para los roles **Account Holder** (titular de la cuenta), **Admin** (administrador) y
  **App Manager** (gestor de apps).
- **El rol de una clave de API** es un atributo distinto, que se asigna a la clave al crearla.
  La [página de Program Roles](https://developer.apple.com/support/roles/) de Apple lista *Edit
  app pricing and availability* con acceso completo para **Account Holder**, **Admin** y **App
  Manager**.

**Lo que sigue sin confirmar:** la documentación nombra el permiso *Edit app pricing and
availability*, pero **no** nombra el rol que una clave de API necesita para una escritura de
este tipo, ni confirma que ese permiso baste para retirar de la venta una app ya publicada. El
permiso *Remove and restore apps*, que Apple concede solo a **Account Holder** y **Admin**, es un
permiso **distinto**: cubre **eliminar** la app de la cuenta, no cambiar su disponibilidad por
territorio. Este servidor nunca elimina la app.

**Endpoints.** El estado se lee con `GET /v1/apps/{id}/appAvailabilityV2` y
`GET /v2/appAvailabilities/{id}/territoryAvailabilities`. La escritura, que **no está integrada
en este candidato**, usaría `POST /v2/appAvailabilities`. Las referencias oficiales son
[App availability](https://developer.apple.com/documentation/appstoreconnectapi/app-availability),
[GET /v1/apps/{id}/appAvailabilityV2](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-apps-_id_-appavailabilityv2),
[GET /v2/appAvailabilities/{id}/territoryAvailabilities](https://developer.apple.com/documentation/appstoreconnectapi/get-v2-appavailabilities-_id_-territoryavailabilities)
y [POST /v2/appAvailabilities](https://developer.apple.com/documentation/appstoreconnectapi/post-v2-appavailabilities).

El detalle completo está en [NOTES.md](NOTES.md), sección 7.

---

## 💬 Ejemplos de peticiones

- "Muéstrame las últimas compilaciones de TestFlight de mi app y su estado de procesamiento."
- "¿Qué temas se repiten en las reseñas de una estrella de la semana pasada?"
- "Dame el informe de ventas de ayer, desglosado por moneda."
- "¿Qué versiones del App Store tiene mi app publicadas y en qué estado está cada una?"
- "¿En qué países está disponible mi app y cuánto cuesta en cada uno?"
- "¿Qué compras in-app tiene mi app ahora y en qué estado está cada una?"
- "¿Cuál es la clasificación por edad de mi app en cada país?"
- "Retira mi app de la venta en España y México." (devuelve el plan simulado; no escribe nada)

---

## 🔑 Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `APPLE_KEY_ID` | Sí | Key ID de la clave `.p8` |
| `APPLE_ISSUER_ID` | Sí | Issuer ID de App Store Connect (team ID) |
| `APPLE_PRIVATE_KEY` | Sí\* | Texto PEM de la clave `.p8`: saltos de línea reales, escapes `\n`, o base64. Recomendada |
| `APPLE_PRIVATE_KEY_PATH` | Sí\* | Ruta al archivo `.p8`, como alternativa a `APPLE_PRIVATE_KEY` |
| `APPLE_APP_ID` | No | Restringe el servidor a una app (App Store Connect ID) |
| `APPLE_BUNDLE_ID` | No | Restringe el servidor a una app (bundle ID) |
| `APPLE_APP_STORE_SKU` | No | Restringe el servidor a una app (App Store ID) |
| `APPLE_VENDOR_NUMBER` | No | Vendor number. Necesario para `get_sales_report` |
| `LOG_LEVEL` | No | `debug`, `info` (por defecto), `warn` o `error` |

\* Configura una de las dos: `APPLE_PRIVATE_KEY` (recomendada) o `APPLE_PRIVATE_KEY_PATH`.

**No hay ninguna variable que habilite una escritura.** El candidato anterior tenía
`APPSTORE_ENABLE_AVAILABILITY_WRITE=1`; este candidato no la lee, y el objeto de configuración no
tiene ningún campo para ella. El cliente no tiene ningún método de escritura, así que ninguna
solicitud de escritura puede salir del proceso.

Si defines varias variables de alcance, **todas** deben identificar la misma app. El alcance
sigue limitado a esa app. Ver [NOTES.md](NOTES.md) para el detalle.

---

## 💻 Desarrollo local

```bash
git clone https://github.com/davidneyra2804/appstoreconnect-mcp.git
cd appstoreconnect-mcp
npm install
npm run build
npm test
```

| Comando | Para qué sirve |
| --- | --- |
| `npm run build` | Compila a `dist/` |
| `npm start` | Arranca el servidor sobre stdio |
| `npm run dev` | Arranca el servidor en modo desarrollo (`tsx`) |
| `npm test` | Ejecuta la suite completa sin conexión y sin credenciales reales |

---

## 🔒 Garantías

- **Ninguna escritura.** El inventario vive en `src/tools.ts`. La suite de pruebas comprueba que
  las herramientas registradas coinciden exactamente con esa lista y que ninguna herramienta
  escribe. El cliente no tiene un método `request` genérico ni ningún método de escritura, así
  que ningún verbo distinto de `GET` se puede expresar.
- **La simulación no escribe nunca.** `set_app_availability` no envía ningún `POST`, ni
  siquiera con `"confirm": true` y aunque la variable experimental del candidato anterior esté
  presente en el entorno. Hay una prueba que lo demuestra y que cuenta las solicitudes de
  escritura que llegan a la API falsa.
- **El alcance se comprueba antes de cada solicitud.** Si restringes el servidor a una app,
  comprueba el alcance antes de llamar a la API.
- **El protocolo es dueño de `stdout`.** Los diagnósticos y las trazas van a `stderr`, y el
  servidor oculta los secretos antes de escribir en el log.

---

## 📄 Más detalles

[NOTES.md](NOTES.md) cubre la arquitectura, el contrato del informe de ventas, el endpoint y
las limitaciones de cada herramienta, la publicación en npm, la resolución de problemas y una
comparación con
[`ryaker/appstore-connect-mcp`](https://github.com/ryaker/appstore-connect-mcp), el proyecto que
inspiró el diseño.

## 🤝 Cómo contribuir

Las incidencias y los pull requests son bienvenidos. Usa el
[rastreador de incidencias](https://github.com/davidneyra2804/appstoreconnect-mcp/issues) para
informar de problemas o proponer cambios. Envía el código desde una rama (`feature/...`,
`fix/...`) en un pull request dirigido a `main`.

## 📄 Licencia

MIT — [LICENSE](LICENSE). Atribución del proyecto original: [NOTICE](NOTICE).
