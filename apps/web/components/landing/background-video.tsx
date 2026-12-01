"use client";

import { Button } from "@systemcraft/design-system/ui/button";
import { PauseIcon, PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { backgroundVideoUrl } from "./content";
import { MediaQueryGate } from "./media-query-gate";

export function BackgroundVideo({
  media,
  className,
}: {
  /** Only render (and download) the video while this media query matches. */
  media?: string;
  className?: string;
} = {}) {
  const motion = "(prefers-reduced-motion: no-preference)";
  return (
    <div className={cn("shrink-0 motion-safe:min-h-11", className)}>
      <MediaQueryGate query={media ? `${media} and ${motion}` : motion}>
        <LoopingVideo />
      </MediaQueryGate>
    </div>
  );
}

function LoopingVideo() {
  const t = useTranslations("landing.backgroundVideo");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    void videoRef.current?.play().catch(() => {});
  }, []);

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 overflow-hidden"
      >
        <video
          ref={videoRef}
          className="pointer-events-none size-full object-cover"
          muted
          loop
          playsInline
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        >
          <source src={backgroundVideoUrl} type="video/mp4" />
        </video>
      </div>
      <Button
        type="button"
        variant="ink"
        size="icon-pill"
        className="relative z-10 size-11 motion-reduce:transition-none"
        aria-label={playing ? t("pause") : t("play")}
        onClick={togglePlayback}
      >
        {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
      </Button>
    </>
  );
}
