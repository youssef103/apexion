// Node's native TS stripping does not resolve extensionless workspace imports.
const root = new URL("../../../../", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  if (
    specifier === "@systemcraft/shared" ||
    specifier.startsWith("@systemcraft/shared/")
  ) {
    return nextResolve(
      new URL("packages/shared/src/index.ts", root).href,
      context,
    );
  }
  if (
    specifier === "@systemcraft/db" ||
    specifier.startsWith("@systemcraft/db/")
  ) {
    return nextResolve(new URL("packages/db/src/index.ts", root).href, context);
  }
  if (specifier.startsWith("@/")) {
    return nextResolve(
      new URL(`apps/web/${specifier.slice(2)}`, root).href,
      context,
    );
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (!/^[./]|^file:/.test(specifier)) throw error;
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      return await nextResolve(`${specifier}/index.ts`, context);
    }
  }
}
