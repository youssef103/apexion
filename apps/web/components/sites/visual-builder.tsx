"use client";

import "grapesjs/dist/css/grapes.min.css";

import grapesjs, { type Editor } from "grapesjs";
import newsletterPreset from "grapesjs-preset-newsletter";
import webpagePreset from "grapesjs-preset-webpage";
import { useLocale } from "next-intl";
import { useEffect, useEffectEvent, useRef } from "react";
import type { SitePage } from "@systemcraft/shared";

type VisualPage = NonNullable<SitePage["visual"]>;
type VisualContent = Pick<VisualPage, "html" | "css">;
const deviceNames = {
  desktop: "Desktop",
  tablet: "Tablet",
  phone: "Mobile portrait",
} as const;

function readContent(editor: Editor): VisualContent {
  return { html: editor.getHtml(), css: editor.getCss() ?? "" };
}

export function VisualBuilder({
  preset,
  html,
  css,
  device,
  zoom,
  onChange,
}: Pick<VisualPage, "preset" | "html" | "css"> & {
  device: keyof typeof deviceNames;
  zoom: number;
  onChange: (value: VisualContent) => void;
}) {
  const locale = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<{
    editor: Editor;
    content: VisualContent;
    previousCanvas: VisualContent;
  } | null>(null);
  const initialContent = useEffectEvent(() => ({ html, css }));
  const notifyChange = useEffectEvent(onChange);
  const applyPreview = useEffectEvent((editor: Editor) => {
    editor.setDevice(deviceNames[device]);
    editor.Canvas.setZoom(zoom);
  });

  useEffect(() => {
    if (!containerRef.current) return;

    const content = initialContent();
    const editor = grapesjs.init({
      container: containerRef.current,
      height: "620px",
      width: "auto",
      storageManager: false,
      fromElement: false,
      components: content.html,
      style: content.css,
      i18n: { locale },
      plugins: [preset === "newsletter" ? newsletterPreset : webpagePreset],
    });
    applyPreview(editor);

    const session = { editor, content, previousCanvas: readContent(editor) };
    sessionRef.current = session;
    const handleChange = () => {
      const next = readContent(editor);
      if (
        next.html === session.previousCanvas.html &&
        next.css === session.previousCanvas.css
      )
        return;
      session.previousCanvas = session.content = next;
      notifyChange(next);
    };
    editor.on("update", handleChange);

    return () => {
      sessionRef.current = null;
      editor.off("update", handleChange);
      editor.destroy();
    };
  }, [locale, preset]);

  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    const { editor, content } = session;
    if (html !== content.html) editor.setComponents(html);
    if (css !== content.css) editor.setStyle(css);
    session.content = { html, css };
    session.previousCanvas = readContent(editor);
  }, [html, css]);

  useEffect(() => {
    const editor = sessionRef.current?.editor;
    if (editor) applyPreview(editor);
  }, [device, zoom]);

  return (
    <div
      ref={containerRef}
      className="min-h-[620px] overflow-hidden rounded-lg border"
    />
  );
}
