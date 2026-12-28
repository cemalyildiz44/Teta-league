"use client";

import { useEffect, useRef } from "react";

interface Flake {
  x: number;
  y: number;
  r: number;
  layer: 0 | 1 | 2; // 0 = far sharp, 1 = mid crisp, 2 = near bokeh
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  tint: "white" | "cyan" | "warm";
}

export default function HolidaySnowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;
    let flakes: Flake[] = [];

    // Smooth mouse-driven horizontal breeze (-1..+1)
    let targetWind = 0.12;
    let currentWind = 0.12;

    const onPointerMove = (e: PointerEvent) => {
      if (width <= 0) return;
      const normalized = (e.clientX / width) * 2 - 1; // -1 left .. +1 right
      targetWind = normalized * 0.85;
    };

    const onPointerLeave = () => {
      targetWind = 0.12;
    };

    const createFlake = (randomY: boolean): Flake => {
      const roll = Math.random();
      let layer: 0 | 1 | 2 = 1;
      if (roll < 0.42) layer = 0;
      else if (roll < 0.86) layer = 1;
      else layer = 2;

      const tintRoll = Math.random();
      const tint: Flake["tint"] =
        tintRoll < 0.72 ? "white" : tintRoll < 0.94 ? "cyan" : "warm";

      if (layer === 0) {
        return {
          x: Math.random() * width,
          y: randomY ? Math.random() * height : -12 - Math.random() * 30,
          r: 0.8 + Math.random() * 0.8,
          layer,
          speedY: 0.28 + Math.random() * 0.35,
          driftAmp: 0.16 + Math.random() * 0.2,
          driftFreq: 0.004 + Math.random() * 0.004,
          phase: Math.random() * Math.PI * 2,
          opacity: 0.2 + Math.random() * 0.22,
          tint,
        };
      }

      if (layer === 1) {
        return {
          x: Math.random() * width,
          y: randomY ? Math.random() * height : -16 - Math.random() * 40,
          r: 1.6 + Math.random() * 1.4,
          layer,
          speedY: 0.6 + Math.random() * 0.65,
          driftAmp: 0.35 + Math.random() * 0.45,
          driftFreq: 0.005 + Math.random() * 0.006,
          phase: Math.random() * Math.PI * 2,
          opacity: 0.42 + Math.random() * 0.34,
          tint,
        };
      }

      // Layer 2: Soft out-of-focus foreground bokeh snowflakes
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -24 - Math.random() * 60,
        r: 4.5 + Math.random() * 4.5,
        layer,
        speedY: 1.05 + Math.random() * 0.85,
        driftAmp: 0.55 + Math.random() * 0.6,
        driftFreq: 0.004 + Math.random() * 0.005,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.16 + Math.random() * 0.16,
        tint,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = width < 640 ? 48 : 92;
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(true));
      } else if (flakes.length < targetCount) {
        while (flakes.length < targetCount) flakes.push(createFlake(true));
      } else if (flakes.length > targetCount) {
        flakes.length = targetCount;
      }
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);

    let frame = 0;
    const draw = () => {
      if (!document.hidden) {
        frame += 1;
        currentWind += (targetWind - currentWind) * 0.025;
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          const windScale = f.layer === 0 ? 0.35 : f.layer === 1 ? 0.85 : 1.5;

          f.y += f.speedY;
          f.x +=
            Math.sin(frame * f.driftFreq + f.phase) * f.driftAmp +
            currentWind * windScale;

          if (f.y - f.r > height) {
            f.y = -f.r - Math.random() * 24;
            f.x = Math.random() * width;
          }
          if (f.x - f.r > width) {
            f.x = -f.r;
          } else if (f.x + f.r < 0) {
            f.x = width + f.r;
          }

          const rgb =
            f.tint === "cyan"
              ? "165, 243, 252"
              : f.tint === "warm"
              ? "254, 243, 199"
              : "255, 255, 255";

          if (f.layer === 2) {
            // Soft radial bokeh gradient
            const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
            grad.addColorStop(0, `rgba(${rgb}, ${f.opacity})`);
            grad.addColorStop(0.55, `rgba(${rgb}, ${(f.opacity * 0.45).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb}, ${f.opacity})`;
            ctx.fill();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-40 pointer-events-none select-none"
    />
  );
}
