export function localizedHref(path: string, locale: string): string {
  return `/${locale}${path === "/" ? "" : path}`;
}
