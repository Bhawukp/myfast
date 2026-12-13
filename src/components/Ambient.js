"use client";

import { useEffect, useRef } from "react";

/**
 * Ambient light: the video, sampled into a 24×14 canvas a few times a second and scaled up behind the
 * player. Paints only when a new frame arrives (requestVideoFrameCallback), so a paused video costs nothing.
 * Skipped on phones, TVs and low-power devices (see lib/boot.js).
 */
export function Ambient({ videoRef, className }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (document.documentElement.dataset.power === "low" || !matchMedia("(min-width: 700px)").matches) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    const rvfc = "requestVideoFrameCallback" in video;
    let handle = 0;
    let last = 0;
    let stopped = false;

    const tick = (now) => {
      if (stopped) return;
      if (now - last >= 200 && video.readyState >= 2 && !document.hidden) {
        last = now;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.dataset.lit = "";
      }
      handle = rvfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    };
    handle = rvfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);

    return () => {
      stopped = true;
      if (rvfc) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
    };
  }, [videoRef]);

  return <canvas ref={canvasRef} className={className} width={24} height={14} aria-hidden="true" />;
}
