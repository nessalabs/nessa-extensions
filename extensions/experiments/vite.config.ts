/**
 * The extension's build: the server, `server/main.ts`, bundled into
 * `dist/main.js`, and the app, `app/index.html`, inlined into `dist/app/index.html`
 * by `@nessalabs/app-shell/build`. The server is built first and empties
 * `dist`; the app is built second and leaves the server bundle in place.
 * Vite names the page `dist/app/index.html`, after its source path. The Nessa
 * plugin, `plugin/index.html`, is built the same way into `dist/plugin`, with
 * the `manifest.json` that names its bytes: that folder is the whole package.
 *
 * The app plugin applies only to the client build: it requires exactly one
 * HTML file, which the server build does not have. It is a post plugin so it
 * runs after Vite has emitted that HTML.
 *
 * Vite ignores `config` and `configResolved` on a plugin returned from
 * `applyToEnvironment`. Those two run here, on the same `mcpApp()` instance
 * whose `buildStart` then sees the public directory and refuses a file in
 * it. `config` is what inlines the script, the styles, and every asset.
 */
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { defineConfig, type Plugin } from "vite"

import { mcpApp } from "@nessalabs/app-shell/build"

/**
 * The byte-copied kit imports `@/…`. The path is this package's tsconfig
 * `paths`, the one declaration of that alias.
 */
function kitSrcFromTsconfig(): string {
  const tsconfig = JSON.parse(
    readFileSync(new URL("./tsconfig.json", import.meta.url), "utf8"),
  ) as { compilerOptions?: { paths?: Record<string, string[]> } }
  const star = tsconfig.compilerOptions?.paths?.["@/*"]?.[0]
  if (star === undefined || !star.endsWith("/*")) {
    throw new Error("tsconfig paths must map @/* into this package")
  }
  const directory = fileURLToPath(new URL(star.slice(0, -1), import.meta.url))
  return directory.endsWith("/") ? directory : `${directory}/`
}

const kitSrc = kitSrcFromTsconfig()

function handler<Args extends readonly unknown[], Result>(
  hook: ((...args: Args) => Result) | { handler: (...args: Args) => Result } | undefined,
): ((...args: Args) => Result) | undefined {
  if (hook === undefined) return undefined
  return typeof hook === "function" ? hook : hook.handler
}

/** The one page, in `environment`, inlined into its HTML. */
function onePage(environmentName: string): Plugin {
  const inner = mcpApp()
  return {
    name: `experiments-${environmentName}`,
    enforce: "post",
    config(config, env) {
      return handler(inner.config)?.call(this, config, env)
    },
    configResolved(config) {
      return handler(inner.configResolved)?.call(this, config)
    },
    applyToEnvironment(environment) {
      if (environment.name !== environmentName) return false
      return {
        name: inner.name,
        apply: "build",
        enforce: "post",
        buildStart(options) {
          return handler(inner.buildStart)?.call(this, options)
        },
        generateBundle(options, bundle, isWrite) {
          return handler(inner.generateBundle)?.call(this, options, bundle, isWrite)
        },
      }
    },
  }
}

/**
 * Writes the plugin's manifest beside its page, with the page's size and
 * digest: Nessa refuses a package whose bytes are not the ones it names.
 */
function pluginManifest(): Plugin {
  return {
    name: "experiments-plugin-manifest",
    applyToEnvironment: (environment) => environment.name === "plugin",
    writeBundle(options) {
      if (options.dir === undefined) throw new Error("the plugin's build names no folder")
      const folder = join(options.dir, "plugin")
      const page = readFileSync(join(folder, "index.html"))
      const manifest = JSON.parse(
        readFileSync(new URL("./plugin/manifest.json", import.meta.url), "utf8"),
      ) as Record<string, unknown>
      const named = {
        ...manifest,
        assets: [
          {
            path: "index.html",
            sizeBytes: page.byteLength,
            sha256: createHash("sha256").update(page).digest("hex"),
          },
        ],
      }
      writeFileSync(join(folder, "manifest.json"), `${JSON.stringify(named, null, 2)}\n`)
    },
  }
}

export default defineConfig({
  base: "./",
  resolve: {
    alias: [{ find: /^@\//, replacement: `${kitSrc}/` }],
  },
  plugins: [onePage("client"), onePage("plugin"), pluginManifest()],
  environments: {
    client: {
      consumer: "client",
      build: {
        outDir: "dist",
        emptyOutDir: false,
        rolldownOptions: {
          input: { index: "app/index.html" },
        },
      },
    },
    plugin: {
      consumer: "client",
      build: {
        outDir: "dist",
        emptyOutDir: false,
        rolldownOptions: {
          input: { index: "plugin/index.html" },
        },
      },
    },
    server: {
      consumer: "server",
      resolve: { noExternal: true },
      build: {
        target: "node24",
        outDir: "dist",
        emptyOutDir: true,
        rolldownOptions: {
          input: "server/main.ts",
          output: { entryFileNames: "main.js" },
        },
      },
    },
  },
  builder: {
    buildApp: async (builder) => {
      const server = builder.environments.server
      const client = builder.environments.client
      const plugin = builder.environments.plugin
      if (server === undefined || client === undefined || plugin === undefined) {
        throw new Error(
          "the experiments build needs its server, client and plugin environments",
        )
      }
      await builder.build(server)
      await builder.build(client)
      await builder.build(plugin)
    },
  },
})
