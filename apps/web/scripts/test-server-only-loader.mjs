const webRoot = new URL("../", import.meta.url);

// Match the app's local aliases and extensionless imports for Node tests.
export async function resolve(specifier, context, next) {
  if (specifier === "server-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  const target = specifier.startsWith("@/")
    ? new URL(specifier.slice(2), webRoot).href
    : specifier;
  try {
    return await next(target, context);
  } catch (error) {
    const isLocal = /^(?:\.{1,2}\/|file:)/.test(target);
    if (
      !isLocal ||
      !["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"].includes(
        error.code,
      )
    ) {
      throw error;
    }
    try {
      return await next(`${target}.ts`, context);
    } catch (fallbackError) {
      if (fallbackError.code !== "ERR_MODULE_NOT_FOUND") throw fallbackError;
      return next(`${target}/index.ts`, context);
    }
  }
}
