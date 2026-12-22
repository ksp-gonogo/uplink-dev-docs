// #region model
import { type PredictionModelDefinition, registerPredictionModel } from "@ksp-gonogo/sitrep-sdk";
import { EXAMPLE } from "./uplink.js";

/** The part's name in the game's files, `Part.partInfo.name`. */
const BEACON = "exampleBeacon";

/** Units of electric charge one beacon draws a second. */
const BEACON_DRAW = 0.5;

/**
 * The electric charge every beacon on the craft draws, as a prediction model:
 * the editor craft's in the vehicle editor, and the active vessel's in flight.
 */
export const beaconPower: PredictionModelDefinition<
  readonly ["spaceCenter.scene", "editor.parts", "vessel.parts"]
> = {
  id: "example.beacon",
  owner: EXAMPLE,
  deps: ["spaceCenter.scene", "editor.parts", "vessel.parts"],
  build: (topics) => {
    const inEditor = topics["spaceCenter.scene"]?.scene === "Editor";
    const parts = (inEditor ? topics["editor.parts"] : topics["vessel.parts"])?.parts;
    if (!parts) {
      return {
        id: "example.beacon",
        gaps: [{ id: "example-beacon-draw", label: "The charge beacons draw is not predicted" }],
      };
    }
    const beacons = parts.filter((part) => part.name === BEACON);
    if (beacons.length === 0) return null;
    return {
      id: "example.beacon",
      resources: beacons.map((part) => ({
        partId: part.id,
        resource: "ElectricCharge",
        perSecond: -BEACON_DRAW,
      })),
    };
  },
};
// #endregion model

// #region register
registerPredictionModel(beaconPower);
// #endregion register
