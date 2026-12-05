/**
 * The tool inventory.
 *
 * This module is the single source of truth for what the server exposes.
 * Every entry here is a read, with one exception: `set_app_availability`,
 * which takes an app out of sale or puts it back on sale. The runtime
 * inventory test asserts that the registered set matches this list exactly
 * and that the only write is the one declared here.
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
   * A read tool is marked `readOnlyHint`. The write tool is marked
   * `readOnlyHint: false` and `destructiveHint: true`, so an MCP host can
   * warn the user before it changes the availability of an app.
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
 * that the only write is the one the server declares on purpose, so a new
 * write cannot enter the inventory without being declared.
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
 * Every entry here is a deliberate, reviewed decision. The inventory test
 * compares this list with the tools that carry a write annotation, so the
 * two can never drift apart.
 */
export const WRITE_TOOLS = new Set(['set_app_availability']);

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
      'Take an app out of sale or put it back on sale, in one territory, in several territories, ' +
      'or in every territory. ' +
      'The write is DISABLED by default: the server never calls the API, not even with ' +
      '"confirm": true, because the Apple documentation does not describe how to take a ' +
      'published app out of sale through the API. The answer states that the write is disabled ' +
      'and shows the plan (before and after) as a simulation. ' +
      'Without "confirm": true the call is a dry run: it reads the current availability, reports ' +
      'the plan and the territories that would change, and writes nothing. ' +
      'With "confirm": true and the experimental flag APPSTORE_ENABLE_AVAILABILITY_WRITE=1 in the ' +
      'server environment it applies the change and returns the state of every territory before ' +
      'and after. ' +
      'The write is refused when the app has more than one availability record or when the ' +
      'territory list could not be read completely. ' +
      'Never deletes the app and never changes the price.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: {
          type: 'string',
          description:
            'The App Store Connect app id: the opaque id of the apps resource, as listed by list_apps under "App id". It is not the customer-facing App Store ID.',
          minLength: 1,
        },
        action: {
          type: 'string',
          description:
            'What to do: "remove" takes the app out of sale in the chosen territories, "restore" puts it back on sale in them.',
          enum: ['remove', 'restore'],
        },
        territories: {
          type: 'array',
          description:
            'The territory codes to change, for example ["USA","ESP"]. Omit it to change every territory of the app. ' +
            'A territory code is the App Store Connect territory id, such as USA, ESP, MEX or JPN.',
          items: { type: 'string', minLength: 2 },
        },
        confirm: {
          type: 'boolean',
          description:
            'Must be exactly true to apply the change. Without it the call only returns the plan and writes nothing.',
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
 * True when the name looks like a mutating operation.
 *
 * The check is deliberately name-based: a tool that writes is excluded by
 * construction, so a write capability can never enter the inventory.
 */
export function isWriteToolName(name: string): boolean {
  const normalized = name.toLowerCase();
  return WRITE_VERB_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
