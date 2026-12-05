/**
 * The tool inventory.
 *
 * This module is the single source of truth for what the server exposes.
 * Every entry here is a read. `set_app_availability` is the only tool that
 * changes the state of an app, and it does not change it at all: it simulates
 * the change and writes nothing. The runtime inventory test asserts that the
 * registered set matches this list exactly and that no registered tool writes.
 */

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
  /**
   * MCP annotations that describe the behaviour of the tool.
   *
   * A read tool is marked `readOnlyHint`. The simulation tool is marked
   * `readOnlyHint: false` and `destructiveHint: true`, because the operation
   * it describes (retirar o reactivar la venta de una app) is destructive,
   * even though the tool itself writes nothing.
   */
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

/**
 * Verb prefixes that indicate a mutating operation.
 *
 * A tool whose name uses one of them is a write. The inventory test checks
 * that no registered tool uses one of them, so a write cannot enter the
 * inventory without being noticed.
 */
export const WRITE_VERB_PREFIXES = [
  'create',
  'update',
  'delete',
  'remove',
  'add',
  'set',
  'put',
  'post',
  'patch',
  'write',
  'modify',
  'upload',
  'submit',
  'cancel',
  'revoke',
  'rotate',
];

/**
 * The tools that write to the App Store Connect API.
 *
 * The set is **empty**: this server does not write anything. The tool
 * `set_app_availability` simulates a change of availability and writes
 * nothing, so it does not belong in this set.
 */
export const WRITE_TOOLS = new Set<string>();

/** Tools that require an `appId` argument. */
export const APP_SCOPED_TOOLS = new Set([
  'get_app',
  'list_app_store_versions',
  'list_builds',
  'list_beta_groups',
  'list_customer_reviews',
  'get_sales_report',
  'get_app_info_details',
  'get_app_pricing',
  'get_app_availability',
  'get_in_app_purchases',
  'get_analytics',
  'set_app_availability',
]);

/** Maximum number of reviews a single call may return. */
export const MAX_REVIEW_LIMIT = 200;

/** Default number of reviews returned when the caller does not specify one. */
export const DEFAULT_REVIEW_LIMIT = 50;

/**
 * The actions `set_app_availability` accepts.
 *
 * `remove` takes the app out of sale in the chosen territories.
 * `restore` puts the app back on sale in them.
 */
export const AVAILABILITY_ACTIONS = ['remove', 'restore'] as const;

export const TOOLS: ToolDefinition[] = [
  {
    name: 'list_apps',
    description:
      'List the apps visible to the configured App Store Connect account. Read-only. ' +
      'Returns app id, name, bundle id, SKU and App Store state.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_app',
    description:
      'Read one app by its App Store Connect app id. Read-only. ' +
      'Returns the same fields as list_apps for a single app.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'list_app_store_versions',
    description:
      'List the App Store versions of an app, newest first. Read-only. ' +
      'Returns version string, platform, state, release type and dates.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'list_builds',
    description:
      'List the TestFlight builds of an app, newest upload first. Read-only. ' +
      'Returns version, build number, processing state and upload date.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'list_beta_groups',
    description:
      'List the TestFlight beta groups of an app. Read-only. ' +
      'Returns group name, internal/external flag and public link settings.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'list_customer_reviews',
    description:
      'List the customer reviews of an app, newest first. Read-only. ' +
      'Returns rating, reviewer nickname, territory and review text.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
        limit: {
          type: 'number',
          description: `Maximum number of reviews to return (default ${DEFAULT_REVIEW_LIMIT}, maximum ${MAX_REVIEW_LIMIT}).`,
          minimum: 1,
          maximum: MAX_REVIEW_LIMIT,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_sales_report',
    description:
      'Read the daily sales report of an app, as developer proceeds per currency. Read-only. ' +
      'The date defaults to yesterday, because Apple generates the daily report the following day. ' +
      'Returns the report status (available, no sales, or not generated yet), the units sold, ' +
      'the developer proceeds per currency, and the breakdown by app. ' +
      'Requires APPLE_VENDOR_NUMBER to be configured.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
        date: {
          type: 'string',
          description:
            'The report date in YYYY-MM-DD format (optional, defaults to yesterday; Apple generates daily reports the next day).',
          pattern: '^\\d{4}-\\d{2}-\\d{2}$',
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_app_info_details',
    description:
      'Read the App Store info of an app: state, age ratings, categories and the localised name, ' +
      'subtitle and privacy policy of every locale. Read-only. ' +
      'An app has one info per App Store version, so a live app returns the info of the live ' +
      'version and the info of the version that is being prepared.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_app_pricing',
    description:
      'Read the price points of an app. Read-only. ' +
      'A price point is the price of the app in one territory, so the result holds one entry per ' +
      'territory with the customer price, the developer proceeds and the currency of the territory.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_app_availability',
    description:
      'Read the availability of an app by territory. Read-only. ' +
      'Returns one entry per territory with whether the app is available there, the release date, ' +
      'the pre-order state and the content statuses.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_in_app_purchases',
    description:
      'Read the in-app purchases of an app. Read-only. ' +
      'Covers consumables, non-consumables, non-renewing subscriptions and auto-renewable ' +
      'subscriptions. Returns the name, the product id, the type and the state of each one.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'get_analytics',
    description:
      'Read the analytics report requests of an app. Read-only. ' +
      'Returns the report requests the account already holds for the app, with the access type, ' +
      'the stopped flag and the reports each request produced (name and category). ' +
      'This tool does not create report requests, because creating one is a write.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
      },
      required: ['appId'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'set_app_availability',
    description:
      'Simula retirar de la venta una app o reactivarla, en un territorio, en varios territorios o ' +
      'en todos los territorios. ' +
      'La herramienta SOLO SIMULA: nunca escribe nada. En este candidato no existe ningún camino ' +
      'de escritura, así que no sale ninguna solicitud de escritura hacia App Store Connect, ni ' +
      'siquiera con "confirm": true. ' +
      'La respuesta indica que no se escribió nada y muestra el plan (estado antes y después) como ' +
      'simulación. ' +
      'La operación real de retirar o reactivar la venta de una app publicada queda PENDIENTE: la ' +
      'documentación de Apple no describe cómo hacerla mediante la API. ' +
      'El simulador se rechaza cuando la app tiene más de un registro de disponibilidad o cuando la ' +
      'lista de territorios no se pudo leer completa. ' +
      'Nunca elimina la app y nunca cambia el precio.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'El id de la app en App Store Connect: el id opaco del recurso apps, como lo muestra list_apps en "App id". No es el App Store ID que ve el cliente.',
          minLength: 1,
        },
        action: {
          type: 'string',
          description:
            'Qué simular: "remove" retira la app de la venta en los territorios elegidos, "restore" la vuelve a poner en venta.',
          enum: ['remove', 'restore'],
        },
        territories: {
          type: 'array',
          description:
            'Los códigos de territorio que se simularán, por ejemplo ["USA","ESP"]. Omite el argumento para simular todos los territorios de la app. ' +
            'Un código de territorio es el id de territorio de App Store Connect, como USA, ESP, MEX o JPN.',
          items: { type: 'string', minLength: 2 },
        },
        confirm: {
          type: 'boolean',
          description:
            'Debe ser exactamente true para confirmar la simulación. La confirmación no habilita ninguna escritura: la operación sigue siendo una simulación.',
        },
      },
      required: ['appId', 'action'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
];

/** The set of tool names this server exposes. */
export const TOOL_NAMES: string[] = TOOLS.map((tool) => tool.name);

/**
 * The tools whose name looks like a mutation but that do not mutate.
 *
 * `set_app_availability` starts with "set", but it only simulates the change
 * of the availability of an app: it reads the state and writes nothing. The
 * exception is listed here on purpose, so the name-based check stays
 * conservative: every other tool whose name starts with a mutation verb is
 * still reported as a write.
 */
export const SIMULATION_TOOLS = new Set(['set_app_availability']);

/**
 * True when the name looks like a mutating operation.
 *
 * The check is deliberately name-based: a tool that writes is excluded by
 * construction, so a write capability can never enter the inventory. The only
 * exception is a tool that is declared as a simulation, which writes nothing
 * even though its name looks like a mutation.
 */
export function isWriteToolName(name: string): boolean {
  if (SIMULATION_TOOLS.has(name)) return false;

  const normalized = name.toLowerCase();
  return WRITE_VERB_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
