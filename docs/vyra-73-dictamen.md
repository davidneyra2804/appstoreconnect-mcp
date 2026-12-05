# Dictamen — VYRA-73: PR #14 como entrega de lectura y simulación, en español

**Issue:** [VYRA-73](/VYRA/issues/VYRA-73) · **PR:** [#14](https://github.com/davidneyra2804/appstoreconnect-mcp/pull/14) · **Responsable:** Apolo

## Dictamen

**APTO PARA REVISIÓN EJECUTIVA, como entrega de lectura y simulación.**

El PR #14 ya no escribe nada en la API de App Store Connect. La operación real de
retirar o reactivar la venta de una app publicada queda **pendiente**, con su causa
documentada.

## Identificadores

| Concepto | Valor |
| --- | --- |
| Rama del PR | `feature/vyra-67-availability` |
| SHA base (`origin/main`) | `0baaaf9f38342d9aa03f8f7f00aaaaaae5884369` (v0.3.1) |
| SHA revisado (código) | `2e4cb5ef5310d2a9fd7c27fccfc1b8118232f2c2` |
| Rama del PR en el remoto | `feature/vyra-67-availability` → `git rev-parse origin/feature/vyra-67-availability` (la cabeza avanza con cada commit de documentación) |
| SHA del candidato anterior | `d551521da5f18e3ede7a44298a5804ef1ab89d1c` |
| Rama experimental | `experimental/vyra-67-write-path` @ `d551521da5f18e3ede7a44298a5804ef1ab89d1c` |
| Estado del PR | OPEN, MERGEABLE, base `main` |

Commits del candidato, sobre `d551521`:

- `f7e0c36` — feat: eliminar el camino de escritura de `set_app_availability`
- `f59ae16` — test: acreditar cero solicitudes de escritura con confirmación expresa
- `0163e7f` — docs: documentar la simulación en español

## Qué cambió

### 1. Cero escrituras en el candidato

Eliminado del candidato:

| Antes | Ahora |
| --- | --- |
| `createAppAvailability` (método `POST /v2/appAvailabilities`) | eliminado |
| `AppAvailabilityCreateRequest` (cuerpo del `POST`) | eliminado |
| `availabilityWriteEnabled` en la configuración | eliminado |
| `resolveAvailabilityWriteEnabled` | eliminado |
| `APPSTORE_ENABLE_AVAILABILITY_WRITE` como interruptor | ya no se lee |
| `WRITE_TOOLS = {'set_app_availability'}` | `WRITE_TOOLS` vacío |

Auditoría estática sobre un clon limpio de la rama del PR:

- `grep -rn "method: *'POST'|'PATCH'|'PUT'|'DELETE'" src/` → **ningún resultado**
- Los dos únicos puntos de salida HTTP (`src/appstore-client.ts:325` y `:386`) usan
  `method: 'GET'`
- `grep -rn "createAppAvailability" src/` → **ausente**
- No existe un método `request` genérico que acepte un verbo cualquiera

`set_app_availability` **siempre simula**: lee la disponibilidad, valida la petición y
devuelve el plan por territorio. El `confirm` ya no cambia el resultado.

### 2. Conservado

- Corrección del límite: `limit[territoryAvailabilities]=50` en
  `GET /v1/apps/{id}/appAvailabilityV2`, y `limit=200` en
  `GET /v2/appAvailabilities/{id}/territoryAvailabilities`.
- Paginación: se sigue el `links.next` de los dos endpoints y del `include`.
- Alcance por app: `APP_SCOPED_TOOLS`, `checkAppScope` y la comprobación previa a
  cualquier solicitud.
- Plan territorial simulado: estado antes y después, por territorio.

### 3. Trabajo experimental, fuera del candidato

Rama `experimental/vyra-67-write-path` en el remoto, en el SHA `d551521`. Contiene el
método `createAppAvailability`, el interruptor
`APPSTORE_ENABLE_AVAILABILITY_WRITE=1` y las guardas de la escritura. **No está
integrado** en el candidato.

### 4. Español

Todo el texto nuevo o modificado dirigido al usuario está en español:

- Descripción de la herramienta `set_app_availability` y de sus parámetros.
- Mensajes de la simulación (`SIMULACIÓN: no se escribió nada…`).
- Errores de validación (`territories`, `action`, `confirm`, territorio desconocido,
  registro de disponibilidad múltiple, lista incompleta, `403`).
- Advertencia de lista de territorios incompleta en `get_app_availability`.
- `README.md` completo y sección 7 de `NOTES.md`, más `NOTICE`, `.env.example` y la
  descripción de `package.json`.

Se conservan los textos que son identificadores técnicos o rutas reales de la
interfaz de Apple (`"confirm": true`, `Users and Access > Integrations > App Store
Connect API`, `APPLE_KEY_ID`, etc.).

### 5. Documentación

- Explica los parámetros que admite la simulación: `appId`, `action`
  (`remove` \| `restore`), `territories` (opcional) y `confirm` (opcional).
- Declara que la operación de retirar o reactivar la venta de apps publicadas queda
  **pendiente**.
- Conserva los enlaces a Apple y añade
  [app availability](https://developer.apple.com/documentation/appstoreconnectapi/app-availability).
- Distingue los **roles del portal** (Account Holder, Admin, App Manager — la ayuda de
  Apple describe *Remove App From Sale* solo en la interfaz web) del **rol de una
  clave de API** (atributo distinto, asignado al crear la clave). Se deja constancia
  de que el rol de clave API específico para esta escritura **sigue sin confirmar**,
  y de que *Remove and restore apps* es un permiso distinto (eliminar la app de la
  cuenta, no cambiar su disponibilidad por territorio).

## Comandos ejecutados y resultados

```bash
# rama experimental (preservación del trabajo de escritura)
git branch -f experimental-write-path-vyra-67 d551521da5f18e3ede7a44298a5804ef1ab89d1c
git push -u push-ssh experimental-write-path-vyra-67:refs/heads/experimental/vyra-67-write-path

# candidato
npm run build     # tsc → sin errores
npm test          # 150 pruebas, 33 suites, 0 fallos, 0 omitidas

# verificación sobre un clon limpio del SHA publicado
git clone --branch feature/vyra-67-availability --single-branch git@github.com:davidneyra2804/appstoreconnect-mcp.git
npm ci && npm run build && npm test
# → 150 pruebas, 33 suites, 0 fallos
```

**Nuevo total de pruebas: 150** (referencia previa del candidato: 167). La diferencia
son las pruebas de escritura que este candidato ya no necesita: se sustituyen por las
pruebas de **cero escritura**, que son la prueba de aceptación pedida.

Salida completa: [Salida de pruebas del PR #14 (SHA final 0163e7f)](/api/attachments/e5f9a2c0-9947-4bcb-8de9-ff8cd2ebac89/content)

## Prueba de aceptación

`test/availability-tools.test.ts` → `set_app_availability never writes` →
*"sends zero write requests with confirm true and the experimental variable present"*.

Fija `APPSTORE_ENABLE_AVAILABILITY_WRITE=1` en el entorno, llama con `confirm: true` y
comprueba: todos los verbos son `GET`, no hay cuerpo de petición, cero `POST`/`PATCH`/`DELETE`,
y que no se alcanza el endpoint de escritura de `appAvailabilities`.

## Pruebas no ejecutadas y limitaciones

- **Ninguna llamada real a la API de Apple.** Toda la suite es offline, con fixtures y
  un `fetch` falso. No se cambió la disponibilidad de ninguna app real.
- **El comportamiento de `POST /v2/appAvailabilities` contra la API en vivo sigue sin
  verificarse.** Requiere una cuenta real y una app publicada, y cambiaría su
  disponibilidad. Por eso la escritura no se integra.
- **El rol de clave de API para esta escritura sigue sin confirmarse.** La documentación
  nombra el permiso *Edit app pricing and availability*, pero no el rol.
- **`availableInNewTerritories`** solo se lee y se muestra; no hay forma de cambiarlo.
- La simulación no reserva nada: el estado real puede cambiar entre la simulación y la
  operación que se haga en la interfaz de App Store Connect.

## Restricciones respetadas

Sin merge, sin push a `main`, sin `npm publish`, sin despliegue. Push solo a
`feature/vyra-67-availability` y a la rama experimental. Sin secretos expuestos en el
log, en los comentarios ni en la documentación.
