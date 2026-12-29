import { useEffect, useRef } from "react";

const CELL = 14;
const STEP = 22;
const DURATION = 1500;

/** Stable pseudo random number per cell, so the pattern is the same on every visit. */
const noise = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Background of the start view: one wave runs over the packages, then the picture stands still. */
export function CellField({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let frame = 0;
    const draw = (progress: number) => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const scale = Math.min(window.devicePixelRatio, 2);
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);

      const origin = { x: width * 0.72, y: height * 0.45 };
      const reach = Math.hypot(width, height);
      const front = progress * reach * 1.15;
      for (let x = 0; x * STEP < width; x++) {
        for (let y = 0; y * STEP < height; y++) {
          const distance = Math.hypot(x * STEP - origin.x, y * STEP - origin.y);
          if (distance > front) continue;
          const random = noise(x, y);
          const rest = Math.max(0, 1 - distance / (reach * 0.62)) * (0.04 + random * 0.13);
          const wave = progress < 1 ? Math.exp(-(((front - distance) / 70) ** 2)) * 0.45 * (1 - progress) : 0;
          context.fillStyle = random > 0.988 ? "#ff7486" : random > 0.9 ? "#56c5dc" : "#67e8b0";
          context.globalAlpha = Math.min(0.6, rest * (random > 0.988 ? 3 : 1) + wave);
          context.beginPath();
          context.roundRect(x * STEP, y * STEP, CELL, CELL, 4);
          context.fill();
        }
      }
    };

    let start = 0;
    const animate = (time: number) => {
      start ||= time;
      const progress = Math.min(1, (time - start) / DURATION);
      draw(1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) draw(1);
    else frame = requestAnimationFrame(animate);

    const observer = new ResizeObserver(() => {
      if (still || (start && performance.now() - start > DURATION)) draw(1);
    });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
