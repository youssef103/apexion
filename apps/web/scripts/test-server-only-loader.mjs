// Maps the `server-only` marker package to an empty module for tests run
// directly with Node (`pnpm --filter @systemcraft/web test`). Next.js aliases
// it at build time, but Node has no copy of the package to resolve.
export async function resolve(specifier, context, next) {
  if (specifier === "server-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  return next(specifier, context);
}
