# Publishing

This package is already a DSH bundle:

- `package.json` declares `dsh.bundle.patch` and `dsh.client` (the browser half).
- `cordis.patch.yml` inserts the Host row `event-hooks`.
- `locale/` supplies Plugin Manager title, description, and icon metadata.
- `files` lists every runtime file, locale, icon, documentation, test, example, and market file.

## Local package / tarball

From the package directory:

```sh
pnpm pack
# or
npm pack
```

This produces `dsh-event-hooks-1.0.0.tgz`. Users install the tarball through the normal plugin flow, for example:

```sh
dsh plugin --profile <profile> add ./dsh-event-hooks-1.0.0.tgz
```

or through **Plugins → Add plugin** with the tarball file. A local directory can also be installed by selecting the directory or by using Plugin Manager's `install_bundle` with the directory path.

Before packing, the tests should pass:

```sh
npm test
```

The bundle has no install scripts and no runtime dependencies. Its only imports are Node built-ins and, in the browser, the DSH-provided React and Cordis services. DSH packages are not imported at runtime, so no peer dependency entries are required.

## npm publication

The current public release is `dsh-event-hooks@1.0.0`: https://www.npmjs.com/package/dsh-event-hooks

1. Change the version in `package.json` (SemVer).
2. Add repository/homepage metadata if publishing under your own namespace.
3. Run `npm publish --access public` (or `pnpm publish`).
4. Verify the installed bundle by enabling it in a clean DSH profile and opening **Settings → Event hooks**.

`engines.dsh` declares the supported range (`>=0.2.2-rc.5 <0.3.0 || ^0.3.0-rc.2`). The `^0.3.0-rc.2` branch names the 0.3.0 prerelease line explicitly, because a range that only ends below `0.4.0` does not include `0.3.0-rc.2` under SemVer prerelease rules. Update it only after verifying the plugin against another DSH release.

## Plugin index / DSH plugin market

DSH's experimental **Custom plugin indexes** feature reads a static JSON index (format 1). `market/index.json` in this repository is a ready-to-serve index for the npm package `dsh-event-hooks`, deployed at:

```text
https://7kax.github.io/dsh-event-hooks/index.json
```

The repository's `.github/workflows/pages.yml` deploys `market/` to GitHub Pages on every push to `main`.

```text
market/
├── index.json
└── icons/
    └── event-hooks.svg
```

To publish:

1. Publish the npm package first.
2. Serve the `market/` directory from any static host over HTTPS.
3. In DSH, enable the experimental **Custom plugin indexes** bundle, open **Plugins → Discover → Add index source**, and enter the URL of `index.json`.
4. Install the listed version after the confirmation dialog.

If you publish under a different npm scope or package name, update `plugins[0].name` and `versions[0].version` in `market/index.json` accordingly. `publishTimestamp` is Unix seconds and must be updated with each release. The market generator described in DSH's plugin-market documentation can also generate the index from the package name; make sure its icon points at `icons/event-hooks.svg` or an inline data URL.

The index file does not contain the package code; it only lists where DSH can fetch it. Keep the icon beside the index as shown.
