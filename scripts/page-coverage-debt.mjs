/**
 * What the published packages ship that has no reference page yet. Read by
 * `npm run reference`, which fails on anything unpaged that is not here and on
 * anything here that has a page.
 *
 * It only shrinks: `check-ratchets.mjs` fails on a name the list did not hold
 * before the push. A new export, entry point or widget gets its page instead.
 */

/**
 * Entry points in a package's export map that the app resolves at runtime and
 * an Uplink never imports, each with why, so no page documents them.
 */
export const NOT_FOR_AUTHORS = {
  "@ksp-gonogo/sitrep-sdk/spine": "the telemetry client the app mounts; an author reads telemetry through the package root",
  "@ksp-gonogo/sitrep-sdk/registry": "the lists the app reads registrations back from; an author registers through the package root",
};

/**
 * Exports on no page: `page` is the page that is to hold them, and `since` the
 * first release that ships them.
 */
export const UNPAGED_EXPORTS = [
  {
    specifier: "@ksp-gonogo/sitrep-sdk",
    page: "reference/client/editor",
    since: "1.1.0",
    names: [
      "EditorCraft",
      "EditorActionGroup",
      "EditorGroupAction",
      "EditorParts",
      "EditorPhysics",
      "EditorPartPhysics",
      "EditorDragCube",
      "EditorResourceDensity",
      "EditorPartThermal",
      "EditorAblator",
      "EditorStackAttachment",
      "EditorEngine",
      "EditorPropellant",
      "EditorCurveKey",
      "EditorLiftingSurface",
      "EditorWheel",
      "EditorReactionWheel",
      "EditorRcs",
      "EditorParachute",
      "EditorPowerFlow",
      "EditorSolarPanel",
      "EditorPanelSunRay",
      "EditorLaunch",
      "EditorAtmosphere",
    ],
  },
  {
    specifier: "@ksp-gonogo/sitrep-sdk/maths",
    page: "reference/client/maths/orbit-and-vector-maths",
    since: "1.1.0",
    names: [
      "meanAnomalyAt",
      "circularSpeed",
      "orbitSpeedAt",
      "conicApsides",
      "PressureProfile",
      "pressureFromProfile",
      "vecAdd",
      "vecSub",
      "vecScale",
      "vecDot",
      "vecCross",
      "vecNorm",
    ],
  },
  {
    specifier: "@ksp-gonogo/sitrep-sdk/testing",
    page: "reference/client/testing/prediction",
    since: "1.1.0",
    names: [
      "getBiomeKnowledge",
      "getFlightSources",
      "getPilots",
      "setPlanningResources",
      "getWaitEnds",
    ],
  },
  {
    specifier: "@ksp-gonogo/sitrep-sdk/testing",
    page: "reference/client/testing/testing",
    since: "1.1.0",
    names: [
      "RelayedRun",
      "solveOrbit",
      "registerLegacyTargetReckoner",
      "registerLegacyDockReckoner",
      "registerLegacyFlightReckoner",
      "registerTargetRosterReckoner",
      "registerLegacyLabReckoner",
      "registerLegacyOrbitReckoner",
      "registerLegacyCommsDelayReckoner",
      "installRecordedLiveRun",
    ],
  },
  {
    specifier: "@ksp-gonogo/sitrep-sdk/uplink-load",
    page: "reference/client/uplink-load/loading",
    names: [
      "ParsedSemver",
      "parseSemver",
      "GonogoUplinkManifest",
      "isGonogoUplinkManifest",
      "parseUplinkManifest",
      "UplinkCompatVerdictKind",
      "UplinkCompatVerdict",
      "AppCompatIdentity",
      "checkUplinkCompat",
      "sha256Integrity",
    ],
  },
  {
    specifier: "@ksp-gonogo/ui-kit",
    page: "reference/ui-kit/Display",
    since: "1.1.0",
    names: [
      "ObjectiveGlyphState",
      "ObjectiveGlyph",
      "ObjectiveRowProps",
      "ObjectiveRow",
    ],
  },
  {
    specifier: "@ksp-gonogo/uplink-tools/widget-facts",
    page: "reference/tools/widget-facts/inventory",
    names: [
      "WidgetFactId",
      "WidgetFactItem",
      "WidgetFact",
      "WidgetFactsOptions",
      "widgetFactsOf",
      "widgetFactValueMd",
    ],
  },
];

/** Core widgets on no page, each to be paged at `reference/widgets/<widget>`. */
export const UNPAGED_WIDGETS = [{ widget: "flight-plan", since: "1.1.0" }];
