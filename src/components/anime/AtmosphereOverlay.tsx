import type { CSSProperties } from "react";
import type { Atmosphere } from "@/lib/types";
import styles from "./atmosphere.module.css";

export interface AtmosphereOverlayProps {
  atmosphere: Atmosphere;
  reducedMotion?: boolean;
  className?: string;
}

interface ParticleSpec {
  id: string;
  left: string;
  top: string;
  width?: string;
  duration: string;
  delay: string;
}

const SAKURA_PARTICLES: readonly ParticleSpec[] = [
  { id: "sk-1", left: "8%", top: "6%", duration: "9.5s", delay: "-1.2s" },
  { id: "sk-2", left: "19%", top: "24%", duration: "11s", delay: "-4.1s" },
  { id: "sk-3", left: "31%", top: "10%", duration: "8.8s", delay: "-2.7s" },
  { id: "sk-4", left: "44%", top: "34%", duration: "10.4s", delay: "-6.3s" },
  { id: "sk-5", left: "56%", top: "14%", duration: "9.2s", delay: "-3.4s" },
  { id: "sk-6", left: "67%", top: "40%", duration: "11.5s", delay: "-5.1s" },
  { id: "sk-7", left: "77%", top: "18%", duration: "8.6s", delay: "-1.9s" },
  { id: "sk-8", left: "86%", top: "28%", duration: "10.2s", delay: "-7.2s" },
  { id: "sk-9", left: "24%", top: "52%", duration: "9.8s", delay: "-4.8s" },
  { id: "sk-10", left: "62%", top: "56%", duration: "10.8s", delay: "-2.2s" },
];

const RAIN_PARTICLES: readonly ParticleSpec[] = [
  { id: "rn-1", left: "6%", top: "4%", duration: "1.35s", delay: "-0.2s" },
  { id: "rn-2", left: "13%", top: "22%", duration: "1.2s", delay: "-0.6s" },
  { id: "rn-3", left: "20%", top: "8%", duration: "1.4s", delay: "-0.9s" },
  { id: "rn-4", left: "27%", top: "38%", duration: "1.25s", delay: "-0.4s" },
  { id: "rn-5", left: "34%", top: "14%", duration: "1.3s", delay: "-1.1s" },
  { id: "rn-6", left: "41%", top: "30%", duration: "1.45s", delay: "-0.3s" },
  { id: "rn-7", left: "48%", top: "12%", duration: "1.2s", delay: "-0.8s" },
  { id: "rn-8", left: "55%", top: "46%", duration: "1.35s", delay: "-0.5s" },
  { id: "rn-9", left: "62%", top: "18%", duration: "1.28s", delay: "-1.0s" },
  { id: "rn-10", left: "69%", top: "34%", duration: "1.42s", delay: "-0.7s" },
  { id: "rn-11", left: "76%", top: "10%", duration: "1.22s", delay: "-0.25s" },
  { id: "rn-12", left: "83%", top: "42%", duration: "1.38s", delay: "-0.95s" },
  { id: "rn-13", left: "90%", top: "20%", duration: "1.26s", delay: "-0.55s" },
  { id: "rn-14", left: "95%", top: "52%", duration: "1.32s", delay: "-0.15s" },
];

const SPEEDLINE_PARTICLES: readonly ParticleSpec[] = [
  { id: "sp-1", left: "2%", top: "12%", width: "92px", duration: "1.9s", delay: "-0.2s" },
  { id: "sp-2", left: "5%", top: "20%", width: "68px", duration: "2.1s", delay: "-0.7s" },
  { id: "sp-3", left: "1%", top: "28%", width: "110px", duration: "1.8s", delay: "-1.1s" },
  { id: "sp-4", left: "78%", top: "10%", width: "104px", duration: "2.0s", delay: "-0.4s" },
  { id: "sp-5", left: "83%", top: "18%", width: "76px", duration: "1.75s", delay: "-0.9s" },
  { id: "sp-6", left: "76%", top: "26%", width: "96px", duration: "2.2s", delay: "-1.3s" },
  { id: "sp-7", left: "3%", top: "74%", width: "86px", duration: "1.95s", delay: "-0.5s" },
  { id: "sp-8", left: "80%", top: "76%", width: "94px", duration: "1.85s", delay: "-1.0s" },
];

const EMBER_PARTICLES: readonly ParticleSpec[] = [
  { id: "em-1", left: "10%", top: "76%", duration: "4.8s", delay: "-0.6s" },
  { id: "em-2", left: "18%", top: "64%", duration: "5.4s", delay: "-1.8s" },
  { id: "em-3", left: "27%", top: "82%", duration: "4.4s", delay: "-2.3s" },
  { id: "em-4", left: "38%", top: "70%", duration: "5.8s", delay: "-0.9s" },
  { id: "em-5", left: "48%", top: "84%", duration: "4.9s", delay: "-3.1s" },
  { id: "em-6", left: "58%", top: "68%", duration: "5.2s", delay: "-1.4s" },
  { id: "em-7", left: "68%", top: "78%", duration: "4.6s", delay: "-2.7s" },
  { id: "em-8", left: "78%", top: "62%", duration: "5.5s", delay: "-0.4s" },
  { id: "em-9", left: "86%", top: "80%", duration: "4.7s", delay: "-2.0s" },
  { id: "em-10", left: "92%", top: "72%", duration: "5.1s", delay: "-3.5s" },
];

const STARLIGHT_PARTICLES: readonly ParticleSpec[] = [
  { id: "st-1", left: "11%", top: "14%", duration: "3.4s", delay: "-0.4s" },
  { id: "st-2", left: "22%", top: "28%", duration: "4.1s", delay: "-1.5s" },
  { id: "st-3", left: "33%", top: "11%", duration: "3.7s", delay: "-2.1s" },
  { id: "st-4", left: "46%", top: "22%", duration: "4.3s", delay: "-0.8s" },
  { id: "st-5", left: "57%", top: "13%", duration: "3.5s", delay: "-1.9s" },
  { id: "st-6", left: "69%", top: "26%", duration: "4.0s", delay: "-2.6s" },
  { id: "st-7", left: "81%", top: "15%", duration: "3.6s", delay: "-0.5s" },
  { id: "st-8", left: "89%", top: "30%", duration: "4.4s", delay: "-1.7s" },
  { id: "st-9", left: "16%", top: "44%", duration: "3.9s", delay: "-2.8s" },
  { id: "st-10", left: "74%", top: "42%", duration: "3.8s", delay: "-1.1s" },
  { id: "st-11", left: "39%", top: "38%", duration: "4.2s", delay: "-2.2s" },
  { id: "st-12", left: "61%", top: "36%", duration: "3.5s", delay: "-0.9s" },
];

function getParticlesAndClass(atmosphere: Exclude<Atmosphere, "none">): {
  particles: readonly ParticleSpec[];
  variantClass: string;
} {
  switch (atmosphere) {
    case "sakura":
      return { particles: SAKURA_PARTICLES, variantClass: styles.petal };
    case "rain":
      return { particles: RAIN_PARTICLES, variantClass: styles.raindrop };
    case "speedlines":
      return { particles: SPEEDLINE_PARTICLES, variantClass: styles.speedline };
    case "embers":
      return { particles: EMBER_PARTICLES, variantClass: styles.ember };
    case "starlight":
      return { particles: STARLIGHT_PARTICLES, variantClass: styles.star };
  }
}

export function AtmosphereOverlay({
  atmosphere,
  reducedMotion = false,
  className = "",
}: AtmosphereOverlayProps) {
  if (atmosphere === "none") {
    return null;
  }

  const { particles, variantClass } = getParticlesAndClass(atmosphere);

  return (
    <div
      aria-hidden="true"
      className={[styles.layer, className].filter(Boolean).join(" ")}
    >
      {particles.map((item) => {
        const inlineStyle: CSSProperties = {
          left: item.left,
          top: item.top,
          ...(item.width ? { width: item.width } : {}),
          animationDuration: item.duration,
          animationDelay: item.delay,
        };

        return (
          <span
            key={item.id}
            style={inlineStyle}
            className={[
              "lyra-motion-ambient",
              styles.particle,
              variantClass,
              reducedMotion ? styles.frozen : "",
            ]
              .filter(Boolean)
              .join(" ")}
          />
        );
      })}
    </div>
  );
}
