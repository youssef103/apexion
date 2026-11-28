export const EMBED_SCRIPT_URL = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/embed.js`;

export function embedSnippet(scriptUrl: string, widgetId: string): string {
  return [
    "<script",
    `  src="${scriptUrl}"`,
    `  data-widget="${widgetId}"`,
    "  async",
    "></script>",
  ].join("\n");
}
