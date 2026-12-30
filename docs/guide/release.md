# Releasing and installing

A release is two artifacts: a zip of the plugin, which a player installs into KSP, and the client bundle, which you host and the app fetches. This page covers building both, putting them where they belong, and how the app comes to load your client.

## Build both halves

From `client/`:

```bash
npm run release
```

`release` runs five steps, in an order that matters:

1. **Bundle** (`uplink-tools bundle`) the client into `client/dist/example/example.client.js` (the `dist/` inside `client/`; the command runs from `client/`), with `example.gonogo-uplink.json` and `gonogo-uplink.json` beside it
2. **Bake** (`uplink-tools bake`) two things into the plugin's generated files: the URL the bundle will be hosted at, and the bundle's hash, a SHA-256 written `sha256-<hex>`
3. **Compile** the plugin in Release
4. **Check** that the compiled plugin carries the URL and hash that were baked
5. **Package** (`uplink-tools package`) the plugin as `dist/GonogoExampleUplink.zip` in the Uplink's own folder, beside `client/` and not inside it, holding `GameData/GonogoExampleUplink/Plugins/` with the plugin and its contract slice. A `LICENSE`, any `NOTICE*.txt` and any `*.cfg` in the plugin's `mod/` folder go in the zip as well. The netkan (CKAN's metadata, see below) is written beside the zip, not inside it

The app loads a client only when the plugin vouches for the exact bundle it fetched, so the bundle must be built and hashed before the plugin is compiled. A plugin compiled first builds and passes its tests, and the app shows none of its widgets. `release` refuses to run while `client.url` in `uplink.json` is still the placeholder `new` writes without a repository, and while the version's three places disagree ([A new version](#a-new-version)).

The `gonogo-uplink.json` to publish is the one `release` writes beside the bundle in `client/dist/example/`, which carries the bundle's hash as its `integrity`. The one committed beside the client, which `npm run page` and `npm run docs` write, has an empty `integrity` until a hash is stamped into it, and `page` and `docs` leave a stamped one alone. An empty one is right for a working copy and refused by the app if published, so publish from `dist/`.

## If `release` hangs in a sandbox

In a sandbox that blocks the local sockets MSBuild's worker processes talk over, `release` can run for minutes and then fail with "dotnet exited with a failure and reported no error". Name the switches that avoid them in `UPLINK_TOOLS_MSBUILD_ARGS`, separated by spaces, for the one command:

```bash
UPLINK_TOOLS_MSBUILD_ARGS="-m:1 -p:UseSharedCompilation=false" npm run release
```

`-m:1` builds with one node and `-p:UseSharedCompilation=false` keeps the C# compiler from starting its shared server; `release` already passes `-nodeReuse:false`. Outside such a sandbox, leave it unset.

## How the app loads a client

When the app connects to the game, the Gonogo mod tells it which Uplinks are installed, and for each one the client's URL, its name, author and repository, and the bundle's hash, all from what `bake` wrote into the plugin. The app asks the operator whether to load each new client, showing who made it. With their yes, it fetches the bundle and `gonogo-uplink.json` beside it, checks the bundle against the hash the plugin vouched for, and loads it. A bundle that does not match is refused.

So a player needs only your plugin installed: the client follows from it.

## Hosting the client

The order is: set the repository in `uplink.json` (`new --repo`), run `npm run release`, publish the bundle it built at `client.url`, then install the zip. `client.url` in `uplink.json` is where the app fetches the bundle, and it must be set before `release` bakes it, though the file need not exist there until a player's app loads it. With `--repo acme/example` (here `acme/example` stands for the `--repo` you gave `new`, and your own owner and name are in `client.url`), `new` points it at jsDelivr, which serves files from a GitHub repository:

```
https://cdn.jsdelivr.net/gh/acme/example@example-client-v0.0.0-development/releases/example/0.0.0-development/example.client.js
```

That is the file `releases/example/0.0.0-development/example.client.js` at the tag `example-client-v0.0.0-development` of your repository, which is `<id>-client-v<version>`. Each version has a tag of its own, holding that version's files and nothing else, because jsDelivr limits the size of everything a branch or tag holds.

### Publishing with `publish`

For a jsDelivr URL, `publish` does the whole job; the by-hand steps further down do the same and are for a host `publish` does not cover. Run it from the Uplink's `client/` folder, where `npm install` put the tool (from the Uplink's root `npx` looks the name up on the npm registry and finds nothing), and after `release`:

```bash
npx uplink-tools publish
```

It copies the built bundle, its `gonogo-uplink.json` and the spec sheet, `spec.json`, into a new temporary folder and prints their links. `--push` then commits them on their own, with none of your source's history, tags the commit with the tag the URL names and pushes the tag. A published version is never overwritten: pushing the same files again says the tag already holds them, and a bundle that differs fails, because a changed bundle is a new version with its own tag. `--purge` asks jsDelivr to drop its cached copy of both URLs, and `--tag <tag>` refuses unless the tag is `example-v0.0.0-development`, which is `<id>-v<version>`. `release --tag <tag>` applies the same rule, so a release workflow triggered by a tag can stop on a tag that does not match the version it builds. For any other host, `--to <dir>` names the folder that is served at the URL's root.

`publish` without `--push` is its dry run: it commits and sends nothing, and leaves the folder for you to look at. It needs the Uplink to be a git repository with an `origin` remote it can reach, because it asks the remote whether the tag is already there.

A `client.url` that names a branch instead of a tag, such as `@releases`, still works. `publish` then keeps a worktree of that branch in `.releases/` in the Uplink and adds each version to it, so add `.releases/` to `.gitignore`.

### Publishing by hand

To publish a version without `publish`, after `release`, from the Uplink's folder:

```bash
mkdir ../example-client && cd ../example-client && git init
mkdir -p releases/example/0.0.0-development
cp ../example/client/dist/example/example.client.js ../example/client/dist/example/gonogo-uplink.json ../example/client/dist/example/example.gonogo-uplink.json ../example/client/docs/spec.json releases/example/0.0.0-development/
git add releases && git commit -m "Release example 0.0.0-development"
git tag example-client-v0.0.0-development
git push https://github.com/acme/example.git example-client-v0.0.0-development
```

`../example-client` is any new folder outside the Uplink's. It is a repository of its own, so the commit holds the released files and none of your source, and the last line pushes that one tag to the repository `client.url` names. Outside WSL, in PowerShell, `mkdir -p` and `cp` are `New-Item -ItemType Directory -Force` and `Copy-Item` ([Known limits](/guide/limits#the-tools)). For a later version, delete the folder and do the same with the new version in place of `0.0.0-development`. Keep the manifest beside the bundle under exactly its name: the app looks for `example.gonogo-uplink.json` first, then `gonogo-uplink.json`, from the bundle's own URL.

`new` writes this URL only when it knows the repository, from `--repo` or this directory's GitHub remote. With `--no-repo`, it writes a placeholder (the owner `your-github-owner`), and `release` refuses to run until you set `repo` and `client.url` in `uplink.json` to where the bundle will really be published ([uplink.json](/guide/uplink-json#what-release-refuses)). To dry-run the whole of `release` before you have a repository, set them to any owner and name other than the placeholder: `release` contacts nothing, it builds, bakes, compiles and zips, so the run proves every step works. The zip it writes names a URL that serves nothing, so do not install or share it; set the real values and run `release` again when the repository exists.

Never change a published file. The plugin vouches for one exact bundle, and jsDelivr keeps serving what it first fetched from a path, so a changed file is refused as a hash mismatch. A wrong file published is fixed with a new version: bump the version ([A new version](#a-new-version)), release again and publish that version's folder. Any other host that serves files over HTTPS works too: put its URL in `client.url` before running `release`.

## A new version

The committed files hold the placeholder `0.0.0-development`. `uplink-tools version <version>` (`X.Y.Z` or `X.Y.Z-rc.N`) stamps the real one everywhere it is written, in a checkout that is not committed back:

- `version` in `client/package.json` and `client/package-lock.json`, which `bake` writes into the plugin
- `UPLINK_VERSION` in `client/src/uplink.ts`
- `client.url` in `uplink.json`, in its version folder and in the tag it names

It then writes the page, which carries the version into the README and `gonogo-uplink.json`, and puts every file back if a step fails. `--bump patch`, `minor`, `major`, `rc` or `auto` with `--from <version>` works the next version out from the last release instead. Then run `npm run release`, which refuses while the three places disagree.

`uplink-tools deps` reads the mod and the packages this Uplink pins against every channel they publish on and says which pins are behind; `uplink-tools deps bump` moves them and runs the checks against the new versions.

## Installing

The zip holds the `GameData` folder and no netkan, so unzip `dist/GonogoExampleUplink.zip` into the KSP folder that holds `GameData`:

```
KSP/GameData/GonogoExampleUplink/Plugins/GonogoExampleUplink.dll
KSP/GameData/GonogoExampleUplink/Plugins/GonogoExampleUplink.Contract.dll
```

Never put it inside `GameData/Gonogo/`, and never add a copy of `Sitrep.Contract.dll`: the Gonogo mod provides it. Start the game and connect the app ([Start here](/guide/#what-else-you-need) says where to get both). With KSP on the same computer the app connects to `localhost` on port 8090 with nothing to set; for another computer, set its address in the app's **Settings**, **Connection** tab, **Telemetry stream** row ([Checking it works](https://github.com/ksp-gonogo/gonogo/blob/main/docs/KSP-SETUP.md#checking-it-works), in the Gonogo repository).

## Checking it loaded

A successful load writes nothing to `KSP.log`, so there is no line to search for; look for the Uplink's data: add its widget in the app, and it shows a value once the game is running a save. Two failures do write a line to `KSP.log`, each marked `[ChannelEngine]`, the part of the Gonogo mod that registers Uplinks:

```
uplink "example" marked UNAVAILABLE: registration threw: <message>
uplink "example" marked UNAVAILABLE: capability declaration threw: <message>
```

An Uplink that reports itself unavailable or degraded, through `Health` or `SetAvailability`, has its reason drawn in its widget's place in the app. A class carrying the plugin attribute but with no public constructor with no parameters is skipped, and the mod writes a warning to `KSP.log` that begins `[Gonogo] [UplinkDiscovery]` and reads `"<class>" carries [SitrepUplink] but has no parameterless constructor: skipped`; search the log for `UplinkDiscovery` when an Uplink is silent.

## Trying a client before you publish it

While you work on the client, the app can load it straight from your machine, with no hash and no rebuild of the plugin after each change. Build the plugin once with a development URL and no bundle, from `client/`:

```bash
npx uplink-tools bake --dev-path http://localhost:5173/example.client.js
dotnet build ../mod -c Release
```

Copy `GonogoExampleUplink.dll` and `GonogoExampleUplink.Contract.dll` from `mod/bin/Release/` into `GameData/GonogoExampleUplink/Plugins/`, start the game, and leave the plugin there. Then serve the client:

```bash
npx uplink-tools bundle --serve 5173
```

It rebuilds the bundle on every save and serves it at the URL you baked. Edit, save, and reload the app's page to load the new client.

Each Uplink's manifest is named after it (`example.gonogo-uplink.json`), so several Uplinks can be served from one host and port with their files in one folder, and each is checked against its own. A plugin with a development URL and no hash vouches for nothing, so the app loads its client unchecked, and only from `localhost`: each of its widgets says "Unvouched development client" on its panel, and the Uplink's tab in the app's **Settings**, **Uplinks** says why. A station (another screen that takes its data from the main screen, the one connected to the game) takes its clients from the main screen, which never passes on an unvouched one. Before releasing, rebuild with `npm run release`, which bakes the released URL and the bundle's hash: a plugin built for development is never one to install anywhere but your own machine. `release --dev-path <url>` is a different command from the loop above: it builds a whole release with the development URL baked in place of the released one, still bakes the bundle's hash, and does not zip what it builds unless you also pass `--allow-dev-package`, which is for handing a development build to one machine.

## CKAN and SpaceDock

`release` writes `dist/GonogoExampleUplink.netkan` beside the zip, a copy of `mod/GonogoExampleUplink.netkan`: the metadata CKAN indexes a mod from, naming `Gonogo`, the Gonogo mod's CKAN identifier, as a dependency, and installing the zip's `GameData/GonogoExampleUplink` folder. If your Uplink integrates another mod, add that mod to `mod/GonogoExampleUplink.netkan`'s `depends` (or `recommends`, when the Uplink is useful without it).

The netkan `new` writes, and so the copy `release` makes of it, has no `$kref`, the line telling CKAN where each release's zip is downloaded from, and CKAN needs one. Add it to `mod/GonogoExampleUplink.netkan`. Attach the zip to a release on your repository and add `"$kref": "#/ckan/github/<owner>/<repo>"`, or upload it to SpaceDock and add `"$kref": "#/ckan/spacedock/<mod id>"`. `dist/` is never committed, so the netkan and the zip are not in your repository: attach the zip to the release by hand (a GitHub release, or SpaceDock), and the netkan you submit to CKAN is the copy in `mod/`, which is committed. Submitting follows CKAN's own process:

- [CKAN's guide to adding a mod](https://github.com/KSP-CKAN/CKAN/wiki/Adding-a-mod-to-the-CKAN)
- [SpaceDock](https://spacedock.info/), which hosts a mod's zip and which CKAN can index from

The last step of `release`, `uplink-tools package`, refuses a netkan whose `install` stanza names a path the zip does not hold. It checks nothing else in the file, so a wrong `$kref` or a misspelt identifier in `depends` is first found by CKAN's own check, when you submit it. For an Uplink that wraps a mod, `uplink-tools deps verify-ckan` asks CKAN whether `mod.ckanVersion` in `uplink.json` is spelled exactly as CKAN lists that version ([the command-line reference](/reference/tools/command-line#deps)).

Next: [uplink.json](/guide/uplink-json).
