"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

// Safe pitch spawn points (away from goal mouths, pitch lines, and central CTA text)
const SAFE_SPAWN_POINTS = [
  { x: 500, y: 250 }, // Center spot
  { x: 350, y: 140 }, // Left upper midfield
  { x: 650, y: 140 }, // Right upper midfield
  { x: 320, y: 340 }, // Left lower midfield
  { x: 680, y: 340 }, // Right lower midfield
  { x: 430, y: 190 }, // Center-left attacking zone
  { x: 570, y: 190 }, // Center-right attacking zone
];

interface HeroParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: "frost" | "confetti";
  rot: number;
  vrot: number;
}

// Delicate catenary string lights draped across the top edge of the Hero
// Desktop (1440x48) + dedicated Mobile (400x40) so bulbs stay perfectly round on phones
const HOLIDAY_LIGHT_BULBS_MOBILE = [
  { x: 28, y: 15, color: "#fde68a", glow: "rgba(251,191,36,0.7)", delay: "0s" },
  { x: 84, y: 27, color: "#67e8f9", glow: "rgba(0,229,255,0.7)", delay: "0.5s" },
  { x: 144, y: 24, color: "#fde68a", glow: "rgba(251,191,36,0.7)", delay: "1.1s" },
  { x: 200, y: 13, color: "#ffffff", glow: "rgba(255,255,255,0.65)", delay: "1.6s" },
  { x: 256, y: 24, color: "#67e8f9", glow: "rgba(0,229,255,0.7)", delay: "0.8s" },
  { x: 316, y: 27, color: "#fde68a", glow: "rgba(251,191,36,0.7)", delay: "2.0s" },
  { x: 372, y: 15, color: "#67e8f9", glow: "rgba(0,229,255,0.7)", delay: "0.35s" },
];

const HOLIDAY_LIGHT_BULBS = [
  { x: 45, y: 15, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "0s" },
  { x: 120, y: 27, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "0.45s" },
  { x: 195, y: 34, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "1.1s" },
  { x: 270, y: 31, color: "#ffffff", glow: "rgba(255,255,255,0.6)", delay: "1.7s" },
  { x: 345, y: 21, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "0.7s" },
  { x: 420, y: 14, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "2.1s" },
  { x: 495, y: 25, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "0.3s" },
  { x: 570, y: 33, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "1.4s" },
  { x: 645, y: 31, color: "#ffffff", glow: "rgba(255,255,255,0.6)", delay: "0.9s" },
  { x: 720, y: 20, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "1.95s" },
  { x: 795, y: 15, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "0.2s" },
  { x: 870, y: 27, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "1.3s" },
  { x: 945, y: 34, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "2.4s" },
  { x: 1020, y: 30, color: "#ffffff", glow: "rgba(255,255,255,0.6)", delay: "0.6s" },
  { x: 1095, y: 19, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "1.6s" },
  { x: 1170, y: 16, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "0.85s" },
  { x: 1245, y: 28, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "2.05s" },
  { x: 1320, y: 33, color: "#fde68a", glow: "rgba(251,191,36,0.65)", delay: "0.35s" },
  { x: 1395, y: 22, color: "#67e8f9", glow: "rgba(0,229,255,0.65)", delay: "1.5s" },
];

export default function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const ballRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const goalBadgeRef = useRef<HTMLDivElement>(null);
  const goalFlashRef = useRef<HTMLDivElement>(null);

  // Physics state stored in refs to avoid React re-renders during 60fps animation
  const ballPosRef = useRef({ x: 500, y: 250 });
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const rotationRef = useRef(0);
  const trailPosRef = useRef({ x: 500, y: 250 });
  const bounceFlashRef = useRef(0);
  const isInteractiveRef = useRef(false);
  const particlesRef = useRef<HeroParticle[]>([]);

  // Goal sequence state
  const isGoalActiveRef = useRef(false);
  const goalStartTimeRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isPointerFine = window.matchMedia("(pointer: fine)").matches;

    // Mobile / touch or reduced-motion: keep pitch static without ball physics
    if (prefersReducedMotion || !isPointerFine) {
      isInteractiveRef.current = false;
      return;
    }

    isInteractiveRef.current = true;

    // Start ball at center spot
    ballPosRef.current = { x: 500, y: 250 };
    trailPosRef.current = { x: 500, y: 250 };

    let animationFrameId: number;
    let fxWidth = 0;
    let fxHeight = 0;

    const syncFxCanvas = (w: number, h: number) => {
      const fxCanvas = fxCanvasRef.current;
      if (!fxCanvas) return null;
      const rw = Math.max(1, Math.round(w));
      const rh = Math.max(1, Math.round(h));
      if (rw !== fxWidth || rh !== fxHeight) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        fxWidth = rw;
        fxHeight = rh;
        fxCanvas.width = Math.floor(rw * dpr);
        fxCanvas.height = Math.floor(rh * dpr);
        const ctx = fxCanvas.getContext("2d");
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return ctx;
      }
      return fxCanvas.getContext("2d");
    };

    const spawnFrostTrail = (px: number, py: number, speed: number) => {
      const count = speed > 8 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        particlesRef.current.push({
          x: px + (Math.random() - 0.5) * 10,
          y: py + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 0.7,
          vy: (Math.random() - 0.5) * 0.7 - 0.15,
          size: 1.5 + Math.random() * 2.2,
          life: 0,
          maxLife: 24 + Math.random() * 20,
          color: Math.random() < 0.55 ? "#a5f3fc" : "#ffffff",
          kind: "frost",
          rot: 0,
          vrot: 0,
        });
      }
      if (particlesRef.current.length > 220) {
        particlesRef.current.splice(0, particlesRef.current.length - 220);
      }
    };

    const spawnGoalBurst = (px: number, py: number, dirX: number) => {
      const palette = ["#fbbf24", "#fde68a", "#00e5ff", "#ffffff", "#f59e0b", "#a5f3fc"];
      for (let i = 0; i < 64; i++) {
        const isConfetti = i < 40;
        const spreadAngle = (Math.random() - 0.5) * 1.55;
        const baseAngle = dirX > 0 ? 0 : Math.PI;
        const angle = baseAngle + spreadAngle;
        const speed = (isConfetti ? 2.6 : 1.8) + Math.random() * (isConfetti ? 6.2 : 4.2);
        particlesRef.current.push({
          x: px,
          y: py + (Math.random() - 0.5) * 28,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (1.2 + Math.random() * 2.2),
          size: isConfetti ? 3.5 + Math.random() * 4 : 1.8 + Math.random() * 2.6,
          life: 0,
          maxLife: 46 + Math.random() * 34,
          color: palette[Math.floor(Math.random() * palette.length)],
          kind: isConfetti ? "confetti" : "frost",
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.28,
        });
      }
    };

    const updateAndDrawParticles = (w: number, h: number) => {
      const ctx = syncFxCanvas(w, h);
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          list.splice(i, 1);
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        if (p.kind === "confetti") {
          p.vx *= 0.975;
          p.vy = p.vy * 0.98 + 0.11;
          p.rot += p.vrot;
        } else {
          p.vx *= 0.96;
          p.vy *= 0.96;
        }

        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = p.kind === "frost" ? alpha * 0.72 : alpha * 0.92;
        ctx.fillStyle = p.color;

        if (p.kind === "confetti") {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size * 0.65, -p.size * 0.32, p.size * 1.3, p.size * 0.64);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const animate = () => {
      const heroEl = sectionRef.current;
      const svg = svgRef.current;

      if (!heroEl || !svg) {
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      const ctm = svg.getScreenCTM();
      if (!ctm) {
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      const heroRect = heroEl.getBoundingClientRect();
      updateAndDrawParticles(heroRect.width, heroRect.height);

      // Pitch boundaries in SVG viewBox coordinate space (0..1000, 0..500)
      const RADIUS = 14;
      const PITCH_TOP = 15;
      const PITCH_BOTTOM = 485;
      const PITCH_LEFT = 50;
      const PITCH_RIGHT = 950;
      const GOAL_TOP = 195;
      const GOAL_BOTTOM = 305;
      const NET_LEFT = 18;
      const NET_RIGHT = 982;

      let { x, y } = ballPosRef.current;
      let { vx, vy } = velocityRef.current;

      const now = performance.now();

      // Handle Goal Sequence Lifecycle (total duration ~650ms)
      if (isGoalActiveRef.current) {
        const elapsed = now - goalStartTimeRef.current;

        // Stage 1 (0..350ms): Ball dampens and fades/scales down in net
        if (elapsed < 350) {
          vx *= 0.7;
          vy *= 0.7;
          x += vx;
          y += vy;

          const progress = elapsed / 350;
          const ballScale = Math.max(0.2, 1 - progress * 0.8);
          const ballOpacity = Math.max(0, 1 - progress);

          const pixelX = ctm.a * x + ctm.e - heroRect.left;
          const pixelY = ctm.d * y + ctm.f - heroRect.top;

          if (ballRef.current) {
            ballRef.current.style.transform = `translate3d(${pixelX - 16}px, ${pixelY - 16}px, 0) scale(${ballScale})`;
            ballRef.current.style.opacity = ballOpacity.toFixed(2);
          }
        } 
        // Stage 2 (350..450ms): Respawn at safe point (invisible)
        else if (elapsed < 450) {
          if (vx !== 0 || vy !== 0) {
            vx = 0;
            vy = 0;
            // Pick a safe spawn point
            const safePoint = SAFE_SPAWN_POINTS[Math.floor(Math.random() * SAFE_SPAWN_POINTS.length)];
            x = safePoint.x;
            y = safePoint.y;
            ballPosRef.current = { x, y };
            trailPosRef.current = { x, y };
          }
          if (ballRef.current) {
            ballRef.current.style.opacity = "0";
          }
        } 
        // Stage 3 (450..650ms): Fade & scale in at new safe position
        else if (elapsed < 650) {
          const inProgress = (elapsed - 450) / 200;
          const ballScale = 0.5 + inProgress * 0.5;
          const ballOpacity = inProgress;

          const pixelX = ctm.a * x + ctm.e - heroRect.left;
          const pixelY = ctm.d * y + ctm.f - heroRect.top;

          if (ballRef.current) {
            ballRef.current.style.transform = `translate3d(${pixelX - 16}px, ${pixelY - 16}px, 0) scale(${ballScale})`;
            ballRef.current.style.opacity = ballOpacity.toFixed(2);
          }
        } 
        // Sequence Complete
        else {
          isGoalActiveRef.current = false;
          if (goalBadgeRef.current) {
            goalBadgeRef.current.style.opacity = "0";
            goalBadgeRef.current.style.transform = "translate3d(-50%, -10px, 0) scale(0.95)";
          }
          if (goalFlashRef.current) {
            goalFlashRef.current.style.opacity = "0";
          }
        }

        ballPosRef.current = { x, y };
        velocityRef.current = { vx, vy };
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      // Normal Pitch Physics Update
      if (Math.abs(vx) > 0.001 || Math.abs(vy) > 0.001) {
        x += vx;
        y += vy;

        let bounced = false;
        const restitution = 0.72; // Energy retained on collision

        // 1. Top & Bottom pitch line collision
        if (y - RADIUS <= PITCH_TOP) {
          y = PITCH_TOP + RADIUS;
          vy = -vy * restitution;
          bounced = true;
        } else if (y + RADIUS >= PITCH_BOTTOM) {
          y = PITCH_BOTTOM - RADIUS;
          vy = -vy * restitution;
          bounced = true;
        }

        // 2. Left side collision / Goal Mouth
        const inLeftGoalMouthY = y >= GOAL_TOP && y <= GOAL_BOTTOM;
        if (!inLeftGoalMouthY) {
          // Solid left goal line
          if (x - RADIUS <= PITCH_LEFT) {
            x = PITCH_LEFT + RADIUS;
            vx = -vx * restitution;
            bounced = true;
          }
        } else {
          // Open goal mouth -> enters left net!
          if (x < PITCH_LEFT) {
            // Check back of left net
            if (x - RADIUS <= NET_LEFT) {
              x = NET_LEFT + RADIUS;
              vx = -vx * 0.3;
            }
            // Trigger Goal Event!
            if (!isGoalActiveRef.current) {
              isGoalActiveRef.current = true;
              goalStartTimeRef.current = performance.now();
              const goalPx = ctm.a * PITCH_LEFT + ctm.e - heroRect.left;
              const goalPy = ctm.d * y + ctm.f - heroRect.top;
              spawnGoalBurst(goalPx, goalPy, 1);
              if (goalBadgeRef.current) {
                goalBadgeRef.current.style.opacity = "1";
                goalBadgeRef.current.style.transform = "translate3d(-50%, 0, 0) scale(1)";
              }
              if (goalFlashRef.current) {
                goalFlashRef.current.style.opacity = "1";
                setTimeout(() => {
                  if (goalFlashRef.current) goalFlashRef.current.style.opacity = "0";
                }, 320);
              }
            }
          }
        }

        // 3. Right side collision / Goal Mouth
        const inRightGoalMouthY = y >= GOAL_TOP && y <= GOAL_BOTTOM;
        if (!inRightGoalMouthY) {
          // Solid right goal line
          if (x + RADIUS >= PITCH_RIGHT) {
            x = PITCH_RIGHT - RADIUS;
            vx = -vx * restitution;
            bounced = true;
          }
        } else {
          // Open goal mouth -> enters right net!
          if (x > PITCH_RIGHT) {
            // Check back of right net
            if (x + RADIUS >= NET_RIGHT) {
              x = NET_RIGHT - RADIUS;
              vx = -vx * 0.3;
            }
            // Trigger Goal Event!
            if (!isGoalActiveRef.current) {
              isGoalActiveRef.current = true;
              goalStartTimeRef.current = performance.now();
              const goalPx = ctm.a * PITCH_RIGHT + ctm.e - heroRect.left;
              const goalPy = ctm.d * y + ctm.f - heroRect.top;
              spawnGoalBurst(goalPx, goalPy, -1);
              if (goalBadgeRef.current) {
                goalBadgeRef.current.style.opacity = "1";
                goalBadgeRef.current.style.transform = "translate3d(-50%, 0, 0) scale(1)";
              }
              if (goalFlashRef.current) {
                goalFlashRef.current.style.opacity = "1";
                setTimeout(() => {
                  if (goalFlashRef.current) goalFlashRef.current.style.opacity = "0";
                }, 320);
              }
            }
          }
        }

        if (bounced) {
          bounceFlashRef.current = 1;
        }

        // Natural grass friction deceleration
        const friction = 0.985;
        vx *= friction;
        vy *= friction;

        const speed = Math.hypot(vx, vy);

        if (speed < 0.08) {
          vx = 0;
          vy = 0;
        } else {
          rotationRef.current += (vx >= 0 ? 1 : -1) * (speed * 1.2);
        }

        ballPosRef.current = { x, y };
        velocityRef.current = { vx, vy };

        // Decay bounce flash
        if (bounceFlashRef.current > 0) {
          bounceFlashRef.current = Math.max(0, bounceFlashRef.current - 0.08);
        }

        // Compute exact pixel position on screen from SVG matrix
        const pixelX = ctm.a * x + ctm.e - heroRect.left;
        const pixelY = ctm.d * y + ctm.f - heroRect.top;

        // Emit crisp winter frost sparks behind moving TETA ball
        if (speed > 0.7) {
          spawnFrostTrail(pixelX, pixelY, speed);
        }

        if (ballRef.current) {
          const flashGlow = bounceFlashRef.current > 0.05 
            ? `drop-shadow(0 0 8px rgba(0,229,255,${(bounceFlashRef.current * 0.45).toFixed(2)}))` 
            : "none";
          ballRef.current.style.transform = `translate3d(${pixelX - 16}px, ${pixelY - 16}px, 0) rotate(${rotationRef.current.toFixed(1)}deg)`;
          ballRef.current.style.filter = flashGlow;
          ballRef.current.style.opacity = "1";
        }

        // Motion trail update
        if (trailRef.current) {
          const trailLag = 0.35;
          trailPosRef.current.x += (x - trailPosRef.current.x) * trailLag;
          trailPosRef.current.y += (y - trailPosRef.current.y) * trailLag;

          const trailPixelX = ctm.a * trailPosRef.current.x + ctm.e - heroRect.left;
          const trailPixelY = ctm.d * trailPosRef.current.y + ctm.f - heroRect.top;

          const trailOpacity = Math.min(0.25, (speed / 14) * 0.25);
          trailRef.current.style.transform = `translate3d(${trailPixelX - 16}px, ${trailPixelY - 16}px, 0)`;
          trailRef.current.style.opacity = trailOpacity.toFixed(3);
        }
      } else {
        // Stationary ball: update position in case of window resize
        const pixelX = ctm.a * x + ctm.e - heroRect.left;
        const pixelY = ctm.d * y + ctm.f - heroRect.top;

        if (ballRef.current) {
          ballRef.current.style.transform = `translate3d(${pixelX - 16}px, ${pixelY - 16}px, 0) rotate(${rotationRef.current.toFixed(1)}deg)`;
          ballRef.current.style.opacity = "1";
          ballRef.current.style.filter = "none";
        }

        if (trailRef.current && parseFloat(trailRef.current.style.opacity || "0") > 0) {
          trailRef.current.style.opacity = "0";
        }
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    animationFrameId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  // Handle click to kick ball towards clicked SVG coordinates
  const handleHeroClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!isInteractiveRef.current) return;
    if (isGoalActiveRef.current) return; // Prevent kicks during goal animation

    // Ignore clicks on links or interactive buttons
    if ((e.target as HTMLElement).closest("a, button")) {
      return;
    }

    const svg = svgRef.current;
    if (!svg) return;

    const ctm = svg.getScreenCTM();
    if (!ctm) return;

    // Convert screen click into SVG viewBox coordinates (0..1000, 0..500)
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const svgP = pt.matrixTransform(ctm.inverse());

    // Target clamped within pitch / goal range
    const targetX = Math.max(18, Math.min(982, svgP.x));
    const targetY = Math.max(15, Math.min(485, svgP.y));

    const dx = targetX - ballPosRef.current.x;
    const dy = targetY - ballPosRef.current.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 8) return;

    const dirX = dx / dist;
    const dirY = dy / dist;

    // Controlled speed in SVG units (max 18 units/frame)
    const maxSpeed = 18;
    const minSpeed = 5;
    const speed = Math.min(maxSpeed, Math.max(minSpeed, dist * 0.04));

    velocityRef.current = {
      vx: dirX * speed,
      vy: dirY * speed,
    };
  };

  return (
    <section 
      ref={sectionRef}
      onClick={handleHeroClick}
      className="relative w-full overflow-hidden bg-[#030816] min-h-[54vh] sm:min-h-[60vh] lg:min-h-[70vh] flex items-center justify-center border-b border-white/5 pt-16 pb-14 sm:pt-20 sm:pb-16 lg:py-0 select-none"
    >
      
      {/* Background Atmosphere - Completely static, zero camera movement */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        {/* Subtle Holiday String Lights — Mobile (perfectly round bulbs, no squishing) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 40"
          preserveAspectRatio="xMidYMin slice"
          className="sm:hidden absolute top-0 left-0 right-0 w-full h-10 z-[6] pointer-events-none"
          fill="none"
        >
          <path
            d="M 0 6 Q 100 38 200 13 Q 300 38 400 6"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.2"
          />
          {HOLIDAY_LIGHT_BULBS_MOBILE.map((b, idx) => (
            <g
              key={idx}
              className="holiday-bulb"
              style={{ animationDelay: b.delay }}
            >
              <circle cx={b.x} cy={b.y} r="8" fill={b.glow} opacity="0.34" />
              <circle cx={b.x} cy={b.y} r="3.4" fill={b.color} />
              <circle cx={b.x} cy={b.y - 0.8} r="1.1" fill="#ffffff" opacity="0.9" />
            </g>
          ))}
        </svg>

        {/* Subtle Holiday String Lights — Desktop */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 48"
          preserveAspectRatio="xMidYMin slice"
          className="hidden sm:block absolute top-0 left-0 right-0 w-full h-12 z-[6] pointer-events-none"
          fill="none"
        >
          <path
            d="M 0 6 Q 180 42 360 12 Q 540 42 720 12 Q 900 42 1080 12 Q 1260 42 1440 10"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.2"
          />
          {HOLIDAY_LIGHT_BULBS.map((b, idx) => (
            <g
              key={idx}
              className="holiday-bulb"
              style={{ animationDelay: b.delay }}
            >
              <circle cx={b.x} cy={b.y} r="7.5" fill={b.glow} opacity="0.32" />
              <circle cx={b.x} cy={b.y} r="3.2" fill={b.color} />
              <circle cx={b.x} cy={b.y - 0.8} r="1.1" fill="#ffffff" opacity="0.9" />
            </g>
          ))}
        </svg>
        
        {/* Deep Stadium Night Sky Gradient */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,#08172e_0%,#040a18_55%,#02050e_100%)]" />

        {/* Stadium Floodlights (Left & Right Winter Night Lighting) */}
        <div className="absolute -top-16 -left-20 w-[450px] h-[500px] lg:w-[650px] lg:h-[700px] bg-[radial-gradient(ellipse_at_top_left,rgba(0,229,255,0.11)_0%,rgba(16,42,77,0.32)_45%,transparent_75%)] blur-[50px]" />
        <div className="absolute -top-16 -right-20 w-[450px] h-[500px] lg:w-[650px] lg:h-[700px] bg-[radial-gradient(ellipse_at_top_right,rgba(251,191,36,0.08)_0%,rgba(16,42,77,0.28)_45%,transparent_75%)] blur-[50px]" />

        {/* Subtle Pitch Floor Lighting */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-48 bg-[radial-gradient(ellipse_at_bottom,rgba(0,229,255,0.04)_0%,rgba(10,30,55,0.18)_50%,transparent_80%)] blur-[40px]" />

        {/* Pitch Container: static pitch lines SVG */}
        <div className="absolute inset-0 flex items-center justify-center [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)]">
          <svg 
            ref={svgRef}
            className="w-full h-full max-w-[1150px] max-h-[580px] opacity-[0.07] text-white" 
            viewBox="0 0 1000 500" 
            fill="none" 
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Midfield Circle & Center Spot */}
            <circle cx="500" cy="250" r="130" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="500" cy="250" r="3.5" fill="currentColor" />
            {/* Halfway Line */}
            <line x1="500" y1="15" x2="500" y2="485" stroke="currentColor" strokeWidth="1.5" />

            {/* Touchlines (Top & Bottom Physical Boundaries) */}
            <line x1="50" y1="15" x2="950" y2="15" stroke="currentColor" strokeWidth="1.5" />
            <line x1="50" y1="485" x2="950" y2="485" stroke="currentColor" strokeWidth="1.5" />

            {/* Left Goal Line (Solid above & below goal mouth) */}
            <line x1="50" y1="15" x2="50" y2="195" stroke="currentColor" strokeWidth="1.5" />
            <line x1="50" y1="305" x2="50" y2="485" stroke="currentColor" strokeWidth="1.5" />
            {/* Left Goal Mouth (Open goal line) */}
            <line x1="50" y1="195" x2="50" y2="305" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.6" />
            {/* Left Goal Net Box */}
            <path d="M 50 195 L 18 195 L 18 305 L 50 305" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 4" />

            {/* Right Goal Line (Solid above & below goal mouth) */}
            <line x1="950" y1="15" x2="950" y2="195" stroke="currentColor" strokeWidth="1.5" />
            <line x1="950" y1="305" x2="950" y2="485" stroke="currentColor" strokeWidth="1.5" />
            {/* Right Goal Mouth (Open goal line) */}
            <line x1="950" y1="195" x2="950" y2="305" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.6" />
            {/* Right Goal Net Box */}
            <path d="M 950 195 L 982 195 L 982 305 L 950 305" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 4" />

            {/* Penalty Areas */}
            <rect x="50" y="125" width="130" height="250" stroke="currentColor" strokeWidth="1.2" />
            <rect x="820" y="125" width="130" height="250" stroke="currentColor" strokeWidth="1.2" />
            {/* 6-Yard Goal Areas */}
            <rect x="50" y="170" width="45" height="160" stroke="currentColor" strokeWidth="1" />
            <rect x="905" y="170" width="45" height="160" stroke="currentColor" strokeWidth="1" />
            {/* Penalty Arcs */}
            <path d="M 180 200 A 60 60 0 0 1 180 300" stroke="currentColor" strokeWidth="1.2" />
            <path d="M 820 200 A 60 60 0 0 0 820 300" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </div>

        {/* Subtle Pitch Goal Flash Overlay (Winter Gold + Cyan) */}
        <div 
          ref={goalFlashRef}
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(251,191,36,0.12)_0%,rgba(0,229,255,0.08)_60%,transparent_100%)] pointer-events-none opacity-0 transition-opacity duration-300"
        />

        {/* Winter Ice Trail & Goal Confetti Canvas (Desktop interactive pitch FX) */}
        <canvas
          ref={fxCanvasRef}
          aria-hidden="true"
          className="hidden md:block absolute inset-0 w-full h-full pointer-events-none z-[4]"
        />

        {/* Minimal Motion Trail (Desktop only) */}
        <div 
          ref={trailRef}
          className="hidden md:block absolute top-0 left-0 w-8 h-8 rounded-full bg-[radial-gradient(circle,rgba(0,229,255,0.3)_0%,rgba(6,25,50,0.4)_50%,transparent_75%)] blur-[4px] pointer-events-none will-change-transform opacity-0 z-[4]"
        />

        {/* Interactive Football Ball with Full-Surface TETA Branding (Desktop only) */}
        <div 
          ref={ballRef}
          className="hidden md:block absolute top-0 left-0 w-8 h-8 pointer-events-none will-change-transform opacity-0 z-[5] select-none"
        >
          <svg 
            viewBox="0 0 32 32" 
            className="w-8 h-8 drop-shadow-[0_3px_12px_rgba(0,0,0,0.8)]"
            fill="none" 
            xmlns="http://www.w3.org/2000/svg"
            xmlnsXlink="http://www.w3.org/1999/xlink"
          >
            <defs>
              {/* Circular sphere clip boundary */}
              <clipPath id="ballSphereClip">
                <circle cx="16" cy="16" r="15" />
              </clipPath>

              {/* 3D Spherical depth shading */}
              <radialGradient id="ballShading" cx="35%" cy="30%" r="65%">
                <stop offset="0%" stopColor="white" stopOpacity="0.16" />
                <stop offset="60%" stopColor="#040e1c" stopOpacity="0" />
                <stop offset="100%" stopColor="#01040a" stopOpacity="0.75" />
              </radialGradient>
            </defs>

            {/* Ball content clipped to perfect sphere */}
            <g clipPath="url(#ballSphereClip)">
              {/* Deep translucent sphere base */}
              <circle cx="16" cy="16" r="15" fill="#030914" fillOpacity="0.9" />

              {/* TETA League Logo as the full-surface primary skin/pattern */}
              <image 
                href="/logo-t.png" 
                xlinkHref="/logo-t.png" 
                x="2" 
                y="2" 
                width="28" 
                height="28" 
                preserveAspectRatio="xMidYMid meet" 
                opacity="0.9"
              />

              {/* Spherical curvature lighting overlay */}
              <circle cx="16" cy="16" r="15" fill="url(#ballShading)" />

              {/* Subtle top-left sphere highlight reflection */}
              <ellipse cx="11.5" cy="7" rx="4.5" ry="2.2" fill="rgba(255,255,255,0.22)" transform="rotate(-30 11.5 7)" />
            </g>

            {/* Outer sphere rim with cyan/white accent */}
            <circle cx="16" cy="16" r="15" stroke="rgba(0,229,255,0.4)" strokeWidth="1" fill="none" />
          </svg>
        </div>

        {/* Soft Vignette for Central Readability */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(3,8,22,0.3)_0%,rgba(3,8,22,0.7)_80%,#02050e_100%)] pointer-events-none" />

        {/* Bottom Seamless Blend to page content */}
        <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-[#02050e] to-transparent pointer-events-none" />
      </div>

      {/* Elegant TETA Goal Feedback Badge */}
      <div 
        ref={goalBadgeRef}
        className="absolute top-8 left-1/2 -translate-x-1/2 pointer-events-none opacity-0 transition-all duration-300 z-20"
        style={{ transform: "translate3d(-50%, -10px, 0) scale(0.95)" }}
      >
        <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-[#040e1f]/90 border border-[#00e5ff]/40 backdrop-blur-md shadow-[0_0_25px_rgba(0,229,255,0.3)]">
          <span className="text-sm select-none">⚽</span>
          <span className="text-sm font-black tracking-[0.2em] text-[#00e5ff] uppercase drop-shadow-[0_0_8px_rgba(0,229,255,0.5)]">
            TETA!
          </span>
        </div>
      </div>

      {/* Main Content Container (Centered) - z-10 for perfect legibility and priority */}
      <div className="relative z-10 mx-auto max-w-4xl w-full px-4 lg:px-6 flex flex-col items-center text-center pointer-events-auto">
        
        {/* Editorial Winter Eyebrow */}
        <div className="flex items-center justify-center gap-2.5 sm:gap-4 mb-5 md:mb-7 max-w-full">
          <span aria-hidden="true" className="h-px w-6 sm:w-14 shrink-0 bg-gradient-to-r from-transparent to-amber-300/60" />
          <span className="font-extrabold tracking-[0.16em] sm:tracking-[0.28em] text-[10px] sm:text-xs uppercase whitespace-nowrap">
            <span className="text-amber-200">MUTLU YILLAR</span>
            <span className="text-white/30 mx-1.5 sm:mx-2">/</span>
            <span className="text-[#00e5ff]">TETA LEAGUE</span>
          </span>
          <span aria-hidden="true" className="h-px w-6 sm:w-14 shrink-0 bg-gradient-to-l from-transparent to-[#00e5ff]/60" />
        </div>

        {/* Headline */}
        <h1 className="text-[32px] sm:text-5xl md:text-6xl lg:text-[74px] font-black text-white leading-[1.06] uppercase tracking-tight mb-4 sm:mb-6 drop-shadow-xl flex flex-col items-center">
          {/* The space is not rendered in the flex column, but keeps the words apart in search snippets */}
          <span className="block">REKABETİN MERKEZİ</span>{' '}
          <span className="block">TETA LEAGUE.</span>
        </h1>

        {/* Short Holiday & Season 7 Line */}
        <p className="text-gray-300 text-[15px] sm:text-lg lg:text-xl font-medium tracking-wide max-w-xl mb-8 sm:mb-12">
          2027&apos;de ve <span className="text-[#00e5ff] font-bold">7. Sezonda</span> görüşürüz.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto px-4 sm:px-0">
          <a 
            href="https://discord.gg/Cd9b4jpcAZ"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto px-8 py-4 lg:py-4.5 bg-[#00e5ff] text-black font-extrabold text-[13px] tracking-[0.15em] uppercase rounded-lg hover:bg-white transition-all duration-200 shadow-[0_0_20px_rgba(0,229,255,0.25)] hover:shadow-[0_0_30px_rgba(0,229,255,0.45)] hover:scale-[1.02] active:scale-95 flex items-center justify-center"
          >
            TAKIMINI OLUŞTUR
          </a>{' '}

          <Link prefetch={false} 
            href="/ligler"
            className="w-full sm:w-auto px-8 py-4 lg:py-4.5 bg-white/[0.04] border border-white/10 text-white font-extrabold text-[13px] tracking-[0.15em] uppercase rounded-lg hover:bg-white/[0.08] hover:border-white/20 hover:text-[#00e5ff] transition-all duration-200 hover:scale-[1.02] active:scale-95 flex items-center justify-center"
          >
            LİGLERİ KEŞFET
          </Link>
        </div>

      </div>

    </section>
  );
}
