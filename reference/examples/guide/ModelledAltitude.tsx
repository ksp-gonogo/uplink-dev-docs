import { useTelemetry } from "@ksp-gonogo/sitrep-sdk";
import { ModelledAlongside, Text, Unit } from "@ksp-gonogo/ui-kit";

/** The active vessel's altitude as last received, with the modelled altitude beside it when the two differ. */
export function ModelledAltitude() {
  const flight = useTelemetry("vessel.flight");
  if (flight.state !== "observed" && flight.state !== "held") return null;

  const { reckoning } = flight;
  const modelled = reckoning.status === "available" ? reckoning.value.altitudeAsl : undefined;
  return (
    <Text>
      Altitude <Unit value={flight.altitudeAsl} /> <ModelledAlongside observed={flight.value.altitudeAsl} modelled={modelled} />
    </Text>
  );
}
