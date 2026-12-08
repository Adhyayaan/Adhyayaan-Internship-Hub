// Lets `node --experimental-strip-types --test` load source files that import siblings without a ".ts"
// extension (the build uses esbuild, which resolves them). Register with: --import ./test/ts-resolve.mjs
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND" && /^\\.{1,2}\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) {
      return next(specifier + ".ts", context);
    }
    throw error;
  }
}`));
