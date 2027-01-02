import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const local = specifier.slice(2);
    return next(resolve(extname(local) ? local : local + ".ts"), context);
  },
});
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

// Scripts run without Next's request cache, where unstable_cache throws. Callers that
// fall back on errors would then quietly work from missing data.
const cachePath = require.resolve("next/cache");
const nextCache = require(cachePath);
require.cache[cachePath].exports = { ...nextCache, unstable_cache: (load) => load,
  revalidateTag() {}, revalidatePath() {}, updateTag() {} };

export { require };
