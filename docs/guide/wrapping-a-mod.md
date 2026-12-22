# Wrapping a mod

Most Uplinks exist to bring another mod's state into Gonogo, such as SCANsat's coverage or TestFlight's engine reliability. This page covers how a plugin reaches that mod, reads it safely, and says when it is missing, following the Uplinks in [gonogo-uplinks](https://github.com/ksp-gonogo/gonogo-uplinks/tree/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks).

## Two ways to reach the mod

| | By reflection | By a compile-time reference |
| --- | --- | --- |
| How | Find the mod's assembly among the loaded ones and its types and members by name | Reference the mod's DLL in the plugin's project, and call it like any library |
| When the mod is missing | The plugin loads, reports the mod missing, and publishes that | The plugin cannot work, so the netkan (the metadata CKAN installs the plugin from, `mod/<GameData name>.netkan`) makes the mod a dependency |
| When the mod changes | A renamed member is found missing at load, and reported | A renamed member fails when it is called |
| Licence | Yours | The mod's licence reaches your plugin, a combined work |
| Used by | TestFlight, Kerbalism, Ferram Aerospace Research, RealFuels, RP-1, Principia, Action Groups Extended, RealAntennas | SCANsat, kOS, MechJeb, kerbcast, Contract Configurator |

Reflection is the default: it keeps your plugin loadable without the mod, and keeps the mod's licence off your work. A compile-time reference suits a mod whose API you call heavily and whose presence your Uplink cannot do without; gonogo-uplinks' SCANsat and MechJeb Uplinks are licensed GPL-3.0 because they link those mods.

## Finding the mod's API

Every name a plugin binds, by reflection or by a reference, comes from the mod's own source. Find its repository from the links on the mod's SpaceDock or forum page, or from the `resources` of its entry in [CKAN-meta](https://github.com/KSP-CKAN/CKAN-meta), then look in the repository first for a file meant for other mods: many ship a wrapper or an API class (a file named `API.cs`, `*Wrapper.cs` or `*API.cs`, or a class whose members are `public static` and documented for callers), such as Kerbal Alarm Clock's [`KACWrapper.cs`](https://github.com/TriggerAu/KerbalAlarmClock/blob/master/KerbalAlarmClock_APITester/KACWrapper.cs), which names the types and members the mod keeps stable for callers, and that is the surface to bind. Without one, read the classes that hold the state you want, and treat every member you bind as one the mod may rename. Note the version you read, for `builtAgainst` in [`uplink.json`](#in-uplink-json), and bind against the release a player installs, since a repository's default branch can be ahead of it.

## By reflection

A class holding everything the plugin reads from the mod, found once, when the game loads, and called the **binder** in the rest of this page. This example reaches KSP's own `Planetarium` as a stand-in, so it compiles and runs with no mod installed (in a unit test outside the game it reports the mod missing, as `Assembly-CSharp` is not loaded); a real Uplink names its mod's assembly, types and members in the same places:

<<< ../../reference/examples/mod/WrappingExample.cs#binder{cs}

- **Find the assembly by name** among `AppDomain.CurrentDomain.GetAssemblies()`, when the plugin is constructed, as TestFlight's and Kerbalism's Uplinks do. Gonogo constructs your plugin class once, as the game starts, and nothing fixes the order in which plugins and other mods are loaded. A mod whose assembly is not yet loaded when your constructor runs is therefore not found, and is not necessarily a missing mod. Where that can happen, try the lookup again at the start of `Register`, which runs after every plugin has been constructed, and report the mod missing only if that also finds nothing
- **Resolve each type and member once**, with the binding flags and parameter types the mod actually declares. A member that does not resolve is a mod version you were not built against: record which, so the operator can be told
- **Read only on the main thread.** The binder's reads run in the main-thread half of `AddSampledSource`, never on the Courier thread

[TestFlightReflection.cs](https://github.com/ksp-gonogo/gonogo-uplinks/blob/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks/testflight/mod/TestFlightReflection.cs) is a full binder for a real mod: about twenty members, each bound by its exact signature, with a list of what bound and what did not.

## By a compile-time reference

Add the mod's DLL to `mod/<GameData name>.csproj` with `Private="false"`, so it is compiled against and never copied into your release:

```xml
<Reference Include="SCANsat" Private="false">
  <HintPath>$(KspGameData)\SCANsat\Plugins\SCANsat.dll</HintPath>
</Reference>
```

`KspGameData` is your KSP install's `GameData` folder, found from the same `KspRoot` that gives `KspManaged` ([The plugin class](/guide/plugin#calling-the-game)): `new --ksp`, `KSP_ROOT`, or `ksp.local.props`. The backslashes are MSBuild's, which accepts them on every platform. Then:

- **Make the mod a dependency** in `mod/<GameData name>.netkan`'s `depends`, so CKAN never installs your Uplink without it. A mod reached by reflection is different: the plugin loads without it, so `depends` would stop players installing an Uplink that works. List it under `recommends`, which CKAN offers to install and lets the player decline, as gonogo-uplinks' RealAntennas and Action Groups Extended Uplinks do, or leave it out when CKAN does not index the mod, as Principia's does (a `recommends` CKAN cannot resolve is a dangling reference)
- **Check the version you were given** before you use it. SCANsat's and MechJeb's Uplinks probe the mod's assembly in `Register` for every type and member they call and for a known-good version range, and go unavailable with the reason when the probe fails: [SCANsat's VersionGuard.cs](https://github.com/ksp-gonogo/gonogo-uplinks/blob/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks/scansat/mod/VersionGuard.cs)

A build server has no KSP install, so a plugin that references the game or a mod cannot build on a public CI runner; `new --workflows` says so in the workflow it writes.

### Finding a mod's CKAN identifier

The `name` in a netkan relationship is the mod's CKAN identifier, which is not always its name as a player knows it (Action Groups Extended is `AGExt`). Find it in the CKAN client by searching for the mod and opening its details, which list the identifier, with `ckan search <name>` on the command line (the `ckan` command comes with [CKAN's own download](https://github.com/KSP-CKAN/CKAN/releases)), or as the name of the mod's folder in the [CKAN-meta](https://github.com/KSP-CKAN/CKAN-meta) repository, which holds one folder per indexed mod. A mod with no folder there is not indexed.

## Saying the mod is missing

<<< ../../reference/examples/mod/WrappingExample.cs#manifest{cs}

The manifest is trimmed to what this section is about: the `Id` and `Version` are written out here, where a real one takes `Version`, `Name`, `Author` and `Repo` from `Provenance` and carries the client fields, as on [The plugin class](/guide/plugin#the-manifest). `AvailableTopic` and `UtTopic` are the class's constants for `clock.available` and `clock.ut`, and `_mod` is the binder above, which the plugin's constructor creates once with `new` (the binder finds the mod when it is constructed).

<<< ../../reference/examples/mod/WrappingExample.cs#register{cs}

<<< ../../reference/examples/mod/WrappingExample.cs#health{cs}

- **Publish `<id>.available`** (here `clock.available`), a boolean the plugin answers whether or not the mod is there, declared `TrueNow` because it is a fact about this install. A client tells "the mod is not installed" (`false`) from "nothing has arrived yet" (pending)
- **Return early from `Register`** when the mod is missing, after `IUplinkHost.SetAvailability` with the reason, so no source runs against a mod that is not there
- **Report it from `Health`**, with the same reason as the `UplinkHealth`'s `Detail`, its second argument: the app draws it in place of the Uplink's widgets
- **Declare commands only when the mod is there.** TestFlight's manifest lists its repair command only when TestFlight loaded, so on an install without it the command does not exist rather than failing when sent

### Declaring `<id>.available`

Its payload is a bare boolean, so it needs no wire type in the contract slice: the plugin declares only its channel, as the manifest above declares `clock.available`, and publishes `true` or `false`. The client types it and registers it by hand, in `client/src/topics.ts` beside the generated Topics:

<<< ../../reference/examples/guide/clockTopics.ts

[`registerUplinkTopic`](/reference/client/reading-telemetry#registerUplinkTopic) makes the id known at runtime, the way the generated Topics are, and its reference entry has the detail.

`<id>.available` also makes the Uplink's id a **Domain**, a name for "this Uplink is installed" ([Domain and seat](/reference/concepts/domain-and-seat)). An **augment** is a React component an Uplink adds inside one of the app's own widgets ([Extensions](/guide/extensions)), and its `requires` list names the Domains it needs. An augment that names your Uplink's id there is drawn once the Topic has published anything, `true` or `false`, which says the Uplink is installed. Read the Topic's value for whether the mod is.

## Reading on the main thread

Every read of a mod's state goes in the first function of `IUplinkHost.AddSampledSource`, which runs on the main thread and returns plain data; the second runs on the Courier thread and publishes it. Pass the Topic prefixes the source publishes after the two functions (an exact Topic is its own prefix, as `UtTopic` above), and the first function is skipped while no client is watching those Topics, so an unwatched mod costs nothing. [The plugin class](/guide/plugin#calling-the-game) covers the two halves.

## What the save has not unlocked

Some of a mod's state is not the operator's (the person using the app) to see until the career has earned it, such as a scanner's data before the part is researched. A `ChannelDeclaration` or `CommandDeclaration` takes `Requires`, an array of `CommandRequirement`: what the save must have unlocked before the channel carries anything or the command runs, checked by Gonogo, so neither the plugin nor a widget checks it. Each requirement names a `Kind`, and an evaluator registered under that kind decides it. When the rule is the mod's own, write the evaluator, an `ICommandGateEvaluator`, and register it with `IUplinkHost.AddGateEvaluator`:

<<< ../../reference/examples/mod/WrappingExample.cs#gate{cs}

In that snippet `unlocked` stands for however your plugin learns the state, such as a flag the main-thread read of the mod sets.

`Evaluate` is handed the requirement and an `IGateArguments`, the arguments of the command being asked about (empty when a client asks only whether the command can be sent at all), and returns `GateVerdict.Pass()`, a refusal such as `GateVerdict.NotUnlocked` with the sentence the operator reads, or `GateVerdict.Unknown` when the state it needs has not been read. A kind a declaration names with no evaluator registered for it is a startup failure, checked once every Uplink has registered, so a gate cannot silently not exist. MechJeb's Uplink locks its autopilot commands by MechJeb's own unlock check, in [MechJebUnlockGate.cs](https://github.com/ksp-gonogo/gonogo-uplinks/blob/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks/mechjeb/mod/MechJebUnlockGate.cs).

## Testing without the mod

Keep every line that names a KSP or mod type in its own file, and leave that file out of `mod-tests` ([Testing](/guide/testing#the-plugin-s-tests)). MechJeb's Uplink is a `partial` class split this way: `MechJebUplink.cs` holds the manifest and the logic, which the tests compile, and `MechJebUplink.Ksp.cs` the MechJeb and Unity calls, which they do not. A reflection binder can be tested as it is: built in a test, with the mod absent, it reports the mod missing.

## In uplink.json

`new` writes `"mod": null`. Set it to the mod the Uplink wraps, its version and how a player gets it:

```json
"mod": { "name": "TestFlight", "tier": "ckan", "builtAgainst": "2.12.0.0" }
```

- **`name`**: the mod's name as a player knows it
- **`builtAgainst`**: the version of the mod you built and tested against
- **`tier`**: how a player gets the mod, one word the generated page prints in brackets after the name. It is `"ckan"` for a mod CKAN installs or `"manual"` for one a player downloads by hand, as Principia's does

`npx uplink-tools check`, run from `client/`, reports an error for a block with no `builtAgainst` or no `tier`, or a tier that is neither. The app does not read the block: the generated page prints it. The netkan's `depends` is what keeps a player from installing an Uplink that references the mod at compile time without that mod ([uplink.json](/guide/uplink-json)).

## What this page cannot show

- **A wrapped mod running.** Every example here compiles against the contract alone; none runs against a mod, because an example that did would need KSP and that mod to compile. The linked gonogo-uplinks sources are the worked examples that do
- **Patching a mod with Harmony** to read a value at the moment it is written. Kerbalism's Uplink does it in [KerbalismScienceHook.cs](https://github.com/ksp-gonogo/gonogo-uplinks/blob/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks/kerbalism/mod/KerbalismScienceHook.cs) and Contract Configurator's in [ContractConfiguratorHooks.cs](https://github.com/ksp-gonogo/gonogo-uplinks/blob/0f761cc4d7dae1ad12025d60fe33a6279aebe58f/uplinks/contractconfigurator/mod/ContractConfiguratorHooks.cs), against KSP and the mod; a snippet would need both to compile

Next: [A widget](/guide/client-widget).
