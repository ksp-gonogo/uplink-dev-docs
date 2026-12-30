# Adding a prediction model

Gonogo predicts a craft's flight: what it will have left, when it runs out and where it will be, in live flight and in Planning, the part of the app that plans a flight. A **prediction model** tells it what a mod does to the craft, such as a part that draws electric charge. This page covers when an Uplink wants one, and builds one in a new file, `client/src/prediction.ts`.

## When you want one

Write one when the mod you wrap changes how a craft flies or what it uses up: parts that draw or make a resource, life support, engines that can light a set number of times. Without it the prediction runs as if the mod were not there.

The model describes the craft as plain data, such as "this part draws half a unit of electric charge a second", and the prediction does the arithmetic. An Uplink never carries a value forward by its own maths: every modelled figure in the app comes from the one prediction, so two widgets can never disagree about the same craft. [Reckoning](/reference/concepts/reckoning) defines how a modelled figure is told apart from a received one.

You need none for a value that is only shown as it was received, which is what the heartbeat's widget does. It draws the last count received, and marks it held when samples stop arriving.

## The model

The first part of `client/src/prediction.ts` in the finished example. The example wraps no mod, so it has no such part: `exampleBeacon` stands for a part that a mod you wrap adds.

<<< ../../example/client/src/prediction.ts#model

A `PredictionModelDefinition` has these fields:

- **`id`** is unique across every Uplink, so start it with your Uplink's id
- **`owner`** is the handle `defineUplinkClient` returned. It names your Uplink where the operator sees the model, such as beside a gap
- **`deps`** lists the Topics `build` reads: any core Topic, and your own Uplink's
- **`requires`**, not used here, is the id of a [Domain](/reference/concepts/domain-and-seat). `build` is then called only once that Domain's `<domain>.available` Topic has said `true`, which suits a model that means nothing without its mod ([Wrapping a mod](/guide/wrapping-a-mod#declaring-id-available))
- **`build`** returns the model for the craft as it stands

`build` is called again whenever one of the Topics changes, with the newest payload of each, or `undefined` for one that has not arrived. It returns directly, not through a promise, and what it returns is plain data with no functions in it. It answers in one of three ways:

- **A model** with what the craft's parts do
- **A model holding only a gap** when the Topics it needs are not there. A gap is a sentence the prediction lists for the operator, such as "The charge beacons draw is not predicted", so they know the figure leaves something out
- **`null`** when it has nothing to add, as for a craft with no beacon. Never return `null` for a Topic that has not arrived: it says the mod does nothing to this craft

The example reads `editor.parts` in the vehicle editor and `vessel.parts` in flight, and uses `spaceCenter.scene` to tell which, so the same model serves both.

## What a model can hold

Every part of a `PredictionModel` but its `id` is optional:

- **`resources`** is what each part draws or makes: a `partId`, the `resource` by the game's own name for it, and `perSecond`, negative for a draw and positive for what it makes. `when` limits it to part of the flight and is an object with a `kind`, such as `{ kind: "sunlit" }`. The other kinds are `"steering"`, `"on-rails"`, `"off-rails"`, `"always"`, `"engine-lit"` (with the engine's `partId`), `"below-altitude"` (with `altitude` and `body`) and `"plan-step"` (with `stepKind`). Without `when` the rate runs all the time
- **`processes`** are recipes with `inputs` and `outputs`, such as a fuel cell or a crew member's need for food. One runs only as fast as its inputs and the room for its outputs allow
- **`stores`** are amounts no part of the craft carries, such as an experiment's data, with a `capacity` and a starting `amount`
- **`engines`** limit when an engine can light, such as `ignitions`, the number of times it can
- **`conditions`** say what running out costs: while the craft holds `atOrBelow` units of a resource, each of `effects` holds, such as `"no-control"`. `mark` is what the Timeline shows where it begins, and `restoredMark` where it ends
- **`gaps`** are what the model knows it leaves out
- **`replaces`** names the ids of other models this one stands in for, and `settles` the ids of other models' gaps this one answers
- **`bounds`** holds the model twice, as `least` and `most`, for a figure known only within limits. The prediction then gives each result as a range

The `PredictionModel` type lists the rest, among them `switches` for devices that are on or off and `gates` for where a rate may run.

## Registering it

The last lines of the file:

<<< ../../example/client/src/prediction.ts#register

`registerPredictionModel` adds the model to the prediction. A second model with the same id throws. Then add `import "./prediction.js";` to `src/index.ts`, so the registration runs when the client loads ([A widget](/guide/client-widget#the-entry)).

## Answering a Topic's field

A model can also give a Topic's field its modelled value, for a figure your mod publishes and the model predicts. List it in the definition's `publishes`, one entry per field:

- **`topic`** and **`field`** name the field
- **`store`** is the resource name of the store in the model whose amount is the answer, and **`unit`** the unit it is in
- **`entryKey`**, for a Topic whose payload is a list, names the field that tells its entries apart. `store` is then a function from that field's value to a resource name
- **`within`** reaches a list inside each entry
- **`notKnown`** returns the sentence shown when the prediction holds no such store

One producer answers each field. Registering throws when another model already publishes the field, or when it is one the prediction answers itself.

## Reading a modelled value

A widget needs nothing from your model to show what the prediction says. The reading it already has carries it, as `reckoning`:

- **`"available"`** has the modelled `value`, the whole payload. On a reading of a single field it is `modelled` instead, that field's value
- **`"declined"`** has the reason there is none, a `ReckoningDecline`
- **`"none"`** says that nothing models this Topic

Here is the active vessel's altitude as last received, with the modelled altitude beside it. It is a component for a file of its own under `client/src/`, to render inside a widget that lists `vessel.flight` in its `channels`:

<<< ../../reference/examples/guide/ModelledAltitude.tsx

`ModelledAlongside` draws the modelled figure with its mark, and only where the two differ at the precision drawn. Never draw a modelled value without that mark: a plain `Unit` given the model's number would pass it off as observed.

Each modelled figure also names its `ReckoningBasis`, how it was worked out:

| Basis | How the figure is worked out |
| --- | --- |
| `"live-run"` | read off a simulation of the craft flown forward from its latest readings, with its controls held as they are and commands already sent applied when they arrive |
| `"kepler-propagation"` | an orbit carried forward under gravity |
| `"linear-dead-reckoning"` | a position carried at its last velocity |
| `"powered-integration"` | a craft under thrust, carried under gravity and its last observed thrust |
| `"rate-integration"` | an amount carried at its last observed rate of change |
| `"combination"` | arithmetic over several readings at one time |

## What `check` refuses

`npx uplink-tools check` reports `reckoning/prediction-only` as an error for a value the client carries forward itself: a rate multiplied by elapsed time, an amount divided by a rate, a call to `registerReckoner`. Move that arithmetic into a prediction model, or draw the value as it was received.

`prediction.ts` and the files it imports are not read by this rule, since they describe the model.

For arithmetic that is not a forecast of the craft, such as moving a clock, list it in `client/reckoning.ledger.json`. Each of its `entries` has the `detector`, `file` and `symbol` the finding names, a `kind` (`"clock"`, `"what-if"` or `"reckoning"`) and a `note` saying why it is there.

## Testing it

`build` is a plain function, so call it with the Topics it would be given, a case for each answer. `wrapTopicPayload` gives a payload's figures their units, as they have in the app. In `client/src/prediction.test.ts`:

<<< ../../example/client/src/prediction.test.ts

`registerPredictionModel` keeps its models for as long as a test file runs. A test that registers its own calls `clearPredictionModels()` first, to start with none.

Next: [Extensions](/guide/extensions).
