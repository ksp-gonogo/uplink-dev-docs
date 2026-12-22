import { wrapTopicPayload } from "@ksp-gonogo/sitrep-sdk";
import { describe, expect, it } from "vitest";
import { beaconPower } from "./prediction.js";

// Only the fields the model reads, so each payload is cast to its Topic's type.
const scene = (name: string) => wrapTopicPayload("spaceCenter.scene", { scene: name } as never);
const parts = (topic: "editor.parts" | "vessel.parts", ...names: string[]) =>
  wrapTopicPayload(topic, { parts: names.map((name, i) => ({ id: `${topic}-${i}`, name })) } as never);

describe("the beacon's draw in the prediction", () => {
  it("draws half a unit a second for each beacon on the editor craft", () => {
    const model = beaconPower.build({
      "spaceCenter.scene": scene("Editor"),
      "editor.parts": parts("editor.parts", "mk1pod.v2", "exampleBeacon"),
      "vessel.parts": undefined,
    });

    expect(model?.resources).toEqual([
      { partId: "editor.parts-1", resource: "ElectricCharge", perSecond: -0.5 },
    ]);
  });

  it("reads the active vessel in flight", () => {
    const model = beaconPower.build({
      "spaceCenter.scene": scene("Flight"),
      "editor.parts": parts("editor.parts", "exampleBeacon"),
      "vessel.parts": parts("vessel.parts", "exampleBeacon"),
    });

    expect(model?.resources?.map((rate) => rate.partId)).toEqual(["vessel.parts-0"]);
  });

  it("adds nothing for a craft with no beacon", () => {
    const model = beaconPower.build({
      "spaceCenter.scene": scene("Editor"),
      "editor.parts": parts("editor.parts", "mk1pod.v2"),
      "vessel.parts": undefined,
    });

    expect(model).toBeNull();
  });

  it("says the draw is not predicted while the parts are not there", () => {
    const model = beaconPower.build({
      "spaceCenter.scene": scene("Flight"),
      "editor.parts": undefined,
      "vessel.parts": undefined,
    });

    expect(model?.resources).toBeUndefined();
    expect(model?.gaps).toHaveLength(1);
  });
});
