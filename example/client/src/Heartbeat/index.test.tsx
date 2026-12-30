// #region received
import { render, screen, setupStreamFixture } from "@ksp-gonogo/sitrep-sdk/testing";
import { act } from "react";
import { describe, expect, it } from "vitest";
import "../index.js";
import { HeartbeatWidget } from "./index.js";

describe("HeartbeatWidget", () => {
  it("says it is waiting rather than rendering a zero", () => {
    render(<HeartbeatWidget />);

    expect(screen.getByText(/waiting for the example uplink/i)).toBeVisible();
  });

  it("draws the count it received", async () => {
    const stream = setupStreamFixture({ pinnedUt: 110 });
    render(
      <stream.Provider>
        <HeartbeatWidget />
      </stream.Provider>,
    );

    await act(async () => {
      stream.emit("example.heartbeat", { ut: 110, ticks: 20 }, { validAt: 110 });
      stream.store.beginFrame();
    });

    expect(await screen.findByText(/Ticks/)).toHaveTextContent("20");
  });
});
// #endregion received

// #region held
import { stopArriving } from "@ksp-gonogo/sitrep-sdk/testing";

describe("HeartbeatWidget when samples stop arriving", () => {
  it("keeps the last count", async () => {
    const stream = setupStreamFixture({ pinnedUt: 110 });
    render(
      <stream.Provider>
        <HeartbeatWidget />
      </stream.Provider>,
    );

    await act(async () => {
      stream.emit("example.heartbeat", { ut: 110, ticks: 20 }, { validAt: 110 });
      stream.store.beginFrame();
      stopArriving(stream);
    });

    expect(await screen.findByText(/Ticks/)).toHaveTextContent("20");
    expect(screen.queryByText(/waiting/i)).toBeNull();
  });
});
// #endregion held
