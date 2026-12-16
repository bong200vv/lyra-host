import {
  TIME_OF_DAYS,
  WORLD_PACKS,
  type TimeOfDay,
  type WorldPack,
} from "@/lib/types";
import {
  getTimeOfDayLabel,
  getWorldPackLabel,
  SKY_PALETTES,
  WORLD_PACK_CATALOG,
  type SkyPalette,
} from "./palettes";
import {
  escapeXml,
  makeDeterministicId,
  sanitizeColor,
  shiftHexLuminance,
} from "./sanitize";

export interface BackdropRenderOptions {
  idPrefix?: string;
  width?: number;
  height?: number;
}

function isWorldPack(value: string): value is WorldPack {
  return (WORLD_PACKS as readonly string[]).includes(value);
}

function isTimeOfDay(value: string): value is TimeOfDay {
  return (TIME_OF_DAYS as readonly string[]).includes(value);
}

function renderSkyAndClouds(
  palette: SkyPalette,
  timeOfDay: TimeOfDay,
  id: string,
): string {
  const starLayer = palette.starsVisible
    ? `<g opacity="${timeOfDay === "night" ? "0.9" : "0.45"}" fill="#eef5ff">
        <circle cx="96" cy="54" r="1.8" />
        <circle cx="174" cy="88" r="1.3" />
        <circle cx="242" cy="42" r="2.1" />
        <circle cx="338" cy="72" r="1.4" />
        <circle cx="445" cy="48" r="1.9" />
        <circle cx="536" cy="82" r="1.3" />
        <circle cx="628" cy="38" r="2.2" />
        <circle cx="716" cy="74" r="1.5" />
        <circle cx="814" cy="44" r="1.8" />
        <circle cx="886" cy="92" r="1.4" />
        <path d="M242 35 L243.5 40.5 L249 42 L243.5 43.5 L242 49 L240.5 43.5 L235 42 L240.5 40.5 Z" />
        <path d="M628 31 L629.5 36.5 L635 38 L629.5 39.5 L628 45 L626.5 39.5 L621 38 L626.5 36.5 Z" />
      </g>`
    : "";

  const celestial =
    timeOfDay === "night"
      ? `<g>
          <circle cx="760" cy="112" r="46" fill="${palette.rim}" opacity="0.16" />
          <circle cx="760" cy="112" r="28" fill="${palette.celestialFill}" opacity="${palette.celestialOpacity}" />
          <circle cx="771" cy="105" r="24" fill="${palette.mid}" />
        </g>`
      : timeOfDay === "dusk"
        ? `<g>
            <circle cx="480" cy="286" r="108" fill="${palette.horizon}" opacity="0.22" />
            <circle cx="480" cy="286" r="66" fill="${palette.rim}" opacity="0.32" />
            <circle cx="480" cy="286" r="38" fill="${palette.celestialFill}" opacity="${palette.celestialOpacity}" />
          </g>`
        : timeOfDay === "dawn"
          ? `<g>
              <circle cx="690" cy="242" r="96" fill="${palette.horizon}" opacity="0.24" />
              <circle cx="690" cy="242" r="54" fill="${palette.rim}" opacity="0.35" />
              <circle cx="690" cy="242" r="30" fill="${palette.celestialFill}" opacity="${palette.celestialOpacity}" />
            </g>`
          : `<g>
              <circle cx="738" cy="108" r="68" fill="#ffffff" opacity="0.16" />
              <circle cx="738" cy="108" r="34" fill="${palette.celestialFill}" opacity="${palette.celestialOpacity}" />
            </g>`;

  return `
    <rect x="0" y="0" width="960" height="540" fill="url(#${id}-sky)" />
    ${starLayer}
    ${celestial}
    <g>
      <path d="M52 178 Q94 140 156 150 Q198 118 258 144 Q314 136 346 178 Z" fill="${palette.cloudLit}" opacity="0.88" />
      <path d="M62 178 Q128 164 210 170 Q284 162 344 178 Z" fill="${palette.cloudShadow}" opacity="0.65" />
      <path d="M562 152 Q614 114 686 126 Q734 94 798 124 Q858 118 898 156 Z" fill="${palette.cloudLit}" opacity="0.82" />
      <path d="M572 156 Q654 140 742 146 Q822 140 894 156 Z" fill="${palette.cloudShadow}" opacity="0.6" />
      <path d="M320 228 Q382 204 456 212 Q518 192 590 222 Q634 218 662 238 L302 238 Z" fill="${palette.cloudLit}" opacity="0.52" />
    </g>
    <rect x="0" y="210" width="960" height="170" fill="url(#${id}-haze)" />
  `;
}

function renderKyotoShrine(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  id: string,
): string {
  const toriiScales = [
    { x: 480, y: 274, w: 96, h: 112, stroke: 1.4, opacity: 0.72 },
    { x: 480, y: 256, w: 158, h: 162, stroke: 1.7, opacity: 0.84 },
    { x: 480, y: 230, w: 250, h: 222, stroke: 2, opacity: 0.94 },
    { x: 480, y: 188, w: 386, h: 310, stroke: 2.4, opacity: 1 },
    { x: 480, y: 120, w: 590, h: 420, stroke: 3, opacity: 1 },
  ];

  const toriiSvg = toriiScales
    .map((t) => {
      const halfW = t.w / 2;
      const colOffset = t.w * 0.34;
      const colW = Math.max(8, t.w * 0.068);
      const topH = Math.max(8, t.h * 0.068);
      const tieY = t.y + t.h * 0.16;
      const tieH = Math.max(6, t.h * 0.045);
      const baseH = Math.max(12, t.h * 0.11);
      const leftX = t.x - colOffset - colW / 2;
      const rightX = t.x + colOffset - colW / 2;
      return `
        <g opacity="${t.opacity}">
          <rect x="${(leftX).toFixed(1)}" y="${(t.y + topH * 0.6).toFixed(1)}" width="${colW.toFixed(1)}" height="${(t.h - topH * 0.6).toFixed(1)}" fill="${accent}" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <rect x="${(leftX + colW * 0.62).toFixed(1)}" y="${(t.y + topH * 0.6).toFixed(1)}" width="${(colW * 0.38).toFixed(1)}" height="${(t.h - topH * 0.6).toFixed(1)}" fill="${accentDark}" />
          <rect x="${(rightX).toFixed(1)}" y="${(t.y + topH * 0.6).toFixed(1)}" width="${colW.toFixed(1)}" height="${(t.h - topH * 0.6).toFixed(1)}" fill="${accent}" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <rect x="${(rightX + colW * 0.62).toFixed(1)}" y="${(t.y + topH * 0.6).toFixed(1)}" width="${(colW * 0.38).toFixed(1)}" height="${(t.h - topH * 0.6).toFixed(1)}" fill="${accentDark}" />
          <rect x="${(leftX - 3).toFixed(1)}" y="${(t.y + t.h - baseH).toFixed(1)}" width="${(colW + 6).toFixed(1)}" height="${baseH.toFixed(1)}" fill="#1b2232" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <rect x="${(rightX - 3).toFixed(1)}" y="${(t.y + t.h - baseH).toFixed(1)}" width="${(colW + 6).toFixed(1)}" height="${baseH.toFixed(1)}" fill="#1b2232" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <rect x="${(t.x - halfW * 0.92).toFixed(1)}" y="${tieY.toFixed(1)}" width="${(t.w * 0.92).toFixed(1)}" height="${tieH.toFixed(1)}" fill="${accent}" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <rect x="${(t.x - colW * 0.55).toFixed(1)}" y="${(t.y + topH * 0.5).toFixed(1)}" width="${(colW * 1.1).toFixed(1)}" height="${(tieY - t.y).toFixed(1)}" fill="#1c2436" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <path d="M${(t.x - halfW).toFixed(1)} ${(t.y + topH * 0.2).toFixed(1)} Q${t.x} ${(t.y + topH * 0.7).toFixed(1)} ${(t.x + halfW).toFixed(1)} ${(t.y + topH * 0.2).toFixed(1)} L${(t.x + halfW * 0.96).toFixed(1)} ${(t.y + topH * 1.15).toFixed(1)} Q${t.x} ${(t.y + topH * 1.45).toFixed(1)} ${(t.x - halfW * 0.96).toFixed(1)} ${(t.y + topH * 1.15).toFixed(1)} Z" fill="${accent}" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <path d="M${(t.x - halfW * 1.03).toFixed(1)} ${(t.y - topH * 0.25).toFixed(1)} Q${t.x} ${(t.y + topH * 0.35).toFixed(1)} ${(t.x + halfW * 1.03).toFixed(1)} ${(t.y - topH * 0.25).toFixed(1)} L${(t.x + halfW * 0.99).toFixed(1)} ${(t.y + topH * 0.35).toFixed(1)} Q${t.x} ${(t.y + topH * 0.72).toFixed(1)} ${(t.x - halfW * 0.99).toFixed(1)} ${(t.y + topH * 0.35).toFixed(1)} Z" fill="#182030" stroke="${palette.inkLine}" stroke-width="${t.stroke}" />
          <path d="M${(t.x - halfW * 0.82).toFixed(1)} ${(t.y + topH * 0.65).toFixed(1)} Q${t.x} ${(t.y + topH * 0.95).toFixed(1)} ${(t.x + halfW * 0.82).toFixed(1)} ${(t.y + topH * 0.65).toFixed(1)}" fill="none" stroke="${accentLit}" stroke-width="${(t.stroke * 0.7).toFixed(1)}" opacity="0.65" />
        </g>
      `;
    })
    .join("");

  const lanternGlowOpacity = (0.35 + palette.lanternIntensity * 0.55).toFixed(2);
  const lanternHaloOpacity = (0.14 + palette.lanternIntensity * 0.24).toFixed(2);

  return `
    <!-- Far cedar mountains -->
    <path d="M0 324 L118 242 L248 286 L378 228 L516 274 L672 218 L820 264 L960 226 L960 540 L0 540 Z" fill="${palette.farRidge}" />
    <path d="M0 348 L96 290 L182 322 L292 272 L404 316 L544 268 L698 310 L842 262 L960 302 L960 540 L0 540 Z" fill="${palette.midRidge}" />
    <!-- Cedar forest silhouettes flanking the shrine stair -->
    <g fill="#192433" opacity="0.92">
      <polygon points="18,360 58,205 98,360" />
      <polygon points="74,365 126,188 178,365" />
      <polygon points="148,370 192,226 238,370" />
      <polygon points="722,370 770,220 818,370" />
      <polygon points="784,365 836,184 888,365" />
      <polygon points="856,360 904,202 952,360" />
    </g>
    <!-- Stone shrine path & stepped cel shadows -->
    <polygon points="0,540 374,344 586,344 960,540" fill="url(#${id}-ground)" />
    <g stroke="${palette.inkLine}" stroke-width="1.5" opacity="0.65">
      <polygon points="348,364 612,364 630,378 330,378" fill="${palette.groundShadow}" />
      <polygon points="304,398 656,398 680,416 280,416" fill="${palette.groundShadow}" />
      <polygon points="244,442 716,442 752,464 208,464" fill="${palette.groundShadow}" />
      <polygon points="164,494 796,494 844,522 116,522" fill="${palette.groundShadow}" />
    </g>
    <!-- Receding Torii Gate Corridor -->
    ${toriiSvg}
    <!-- Ishidoro stone lanterns & warm glowing chochin -->
    <g>
      <circle cx="152" cy="364" r="42" fill="${palette.lanternGlow}" opacity="${lanternHaloOpacity}" />
      <rect x="132" y="394" width="40" height="120" fill="#464d5c" stroke="${palette.inkLine}" stroke-width="2.2" />
      <rect x="122" y="346" width="60" height="48" rx="4" fill="#3a4150" stroke="${palette.inkLine}" stroke-width="2.2" />
      <rect x="134" y="355" width="36" height="30" rx="2" fill="${palette.lanternGlow}" opacity="${lanternGlowOpacity}" />
      <path d="M108 348 L152 320 L196 348 Z" fill="#2b3140" stroke="${palette.inkLine}" stroke-width="2.2" />

      <circle cx="808" cy="364" r="42" fill="${palette.lanternGlow}" opacity="${lanternHaloOpacity}" />
      <rect x="788" y="394" width="40" height="120" fill="#464d5c" stroke="${palette.inkLine}" stroke-width="2.2" />
      <rect x="778" y="346" width="60" height="48" rx="4" fill="#3a4150" stroke="${palette.inkLine}" stroke-width="2.2" />
      <rect x="790" y="355" width="36" height="30" rx="2" fill="${palette.lanternGlow}" opacity="${lanternGlowOpacity}" />
      <path d="M764 348 L808 320 L852 348 Z" fill="#2b3140" stroke="${palette.inkLine}" stroke-width="2.2" />
    </g>
    <!-- Foreground pine & maple branch framing -->
    <g fill="#121824">
      <path d="M0 0 L210 0 Q144 48 82 76 Q116 92 44 128 L0 144 Z" />
      <path d="M960 0 L748 0 Q814 52 878 82 Q846 98 914 134 L960 150 Z" />
    </g>
    <g fill="${accent}" opacity="0.82">
      <circle cx="96" cy="54" r="14" />
      <circle cx="136" cy="36" r="10" />
      <circle cx="868" cy="60" r="14" />
      <circle cx="826" cy="40" r="11" />
    </g>
  `;
}

function renderShibuyaRain(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  id: string,
): string {
  const towers = [
    { x: 14, y: 122, w: 94, h: 258, shade: "#1f2a3e" },
    { x: 116, y: 84, w: 112, h: 296, shade: "#25344d" },
    { x: 238, y: 144, w: 86, h: 236, shade: "#1c273b" },
    { x: 342, y: 108, w: 92, h: 272, shade: "#24334b" },
    { x: 528, y: 94, w: 104, h: 286, shade: "#24334b" },
    { x: 642, y: 136, w: 88, h: 244, shade: "#1c273b" },
    { x: 740, y: 74, w: 110, h: 306, shade: "#263652" },
    { x: 858, y: 118, w: 92, h: 262, shade: "#1d283d" },
  ];

  const buildingsSvg = towers
    .map((b, idx) => {
      const windows: string[] = [];
      for (let row = 0; row < 6; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const lit = (idx + row * 3 + col) % 2 === 0;
          const wx = b.x + 12 + col * ((b.w - 24) / 3);
          const wy = b.y + 18 + row * 30;
          const wWidth = Math.max(10, (b.w - 36) / 3);
          windows.push(
            `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="${wWidth.toFixed(1)}" height="16" fill="${
              lit ? palette.windowGlow : "#151f30"
            }" opacity="${lit ? (0.45 + palette.lanternIntensity * 0.48).toFixed(2) : "0.7"}" />`,
          );
        }
      }
      return `
        <g>
          <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${b.shade}" stroke="${palette.inkLine}" stroke-width="2" />
          <rect x="${b.x + b.w - 16}" y="${b.y}" width="16" height="${b.h}" fill="#121a29" opacity="0.55" />
          ${windows.join("")}
        </g>
      `;
    })
    .join("");

  return `
    <!-- Distant skyline silhouette -->
    <path d="M0 296 L72 296 L72 214 L156 214 L156 250 L290 250 L290 198 L404 198 L404 238 L552 238 L552 186 L678 186 L678 242 L818 242 L818 202 L960 202 L960 390 L0 390 Z" fill="${palette.farRidge}" opacity="0.82" />
    <!-- Layered Tokyo Towers -->
    ${buildingsSvg}
    <!-- Vertical geometric Japanese signage plates (pure SVG, zero fonts) -->
    <g stroke="${palette.inkLine}" stroke-width="2">
      <rect x="208" y="132" width="36" height="148" rx="4" fill="${accent}" />
      <rect x="218" y="148" width="16" height="16" fill="#f7fbff" opacity="0.92" />
      <rect x="218" y="176" width="16" height="32" fill="#f7fbff" opacity="0.88" />
      <rect x="218" y="220" width="16" height="18" fill="${palette.windowGlow}" />
      <rect x="708" y="114" width="38" height="156" rx="4" fill="${accentDark}" />
      <rect x="719" y="132" width="16" height="22" fill="${palette.windowGlow}" />
      <rect x="719" y="166" width="16" height="24" fill="#f7fbff" opacity="0.9" />
      <rect x="719" y="204" width="16" height="40" fill="${accentLit}" opacity="0.9" />
      <rect x="444" y="168" width="72" height="44" rx="4" fill="#182336" />
      <rect x="454" y="178" width="52" height="24" rx="2" fill="${accent}" opacity="0.92" />
    </g>
    <!-- Elevated commuter viaduct bridge & train silhouette -->
    <g>
      <rect x="0" y="314" width="960" height="32" fill="#1c2536" stroke="${palette.inkLine}" stroke-width="2.2" />
      <rect x="196" y="284" width="284" height="30" rx="5" fill="#d8e3ef" stroke="${palette.inkLine}" stroke-width="2" />
      <rect x="196" y="302" width="284" height="7" fill="${accent}" />
      <rect x="212" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="256" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="300" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="344" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="388" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="432" y="290" width="34" height="10" fill="${palette.windowGlow}" />
      <rect x="128" y="346" width="36" height="58" fill="#161f2e" stroke="${palette.inkLine}" stroke-width="2" />
      <rect x="796" y="346" width="36" height="58" fill="#161f2e" stroke="${palette.inkLine}" stroke-width="2" />
    </g>
    <!-- Wet Scramble Crossing asphalt & specular vertical reflections -->
    <rect x="0" y="378" width="960" height="162" fill="url(#${id}-ground)" />
    <g fill="#e6eef8" opacity="0.62">
      <polygon points="154,540 244,418 292,418 228,540" />
      <polygon points="282,540 342,418 390,418 358,540" />
      <polygon points="412,540 444,418 492,418 488,540" />
      <polygon points="544,540 546,418 594,418 620,540" />
      <polygon points="676,540 648,418 696,418 752,540" />
    </g>
    <!-- Wet street sign reflections -->
    <g opacity="0.34">
      <rect x="210" y="408" width="34" height="118" fill="${accent}" />
      <rect x="454" y="418" width="52" height="96" fill="${accentLit}" />
      <rect x="712" y="404" width="36" height="122" fill="${palette.windowGlow}" />
    </g>
  `;
}

function renderSkyshipObservatory(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  id: string,
): string {
  return `
    <!-- Floating basalt archipelago spires -->
    <g stroke="${palette.inkLine}" stroke-width="2">
      <path d="M118 286 L154 218 L194 282 L170 354 L144 366 Z" fill="${palette.farRidge}" />
      <path d="M154 218 L194 282 L170 354 L158 294 Z" fill="${palette.midRidge}" />
      <path d="M744 274 L792 186 L844 268 L814 358 L774 374 Z" fill="${palette.farRidge}" />
      <path d="M792 186 L844 268 L814 358 L796 286 Z" fill="${palette.midRidge}" />
      <rect x="786" y="266" width="8" height="96" fill="#dceefb" opacity="0.65" stroke="none" />
    </g>
    <!-- Sweeping brass astrolabe armillary rings arching overhead -->
    <g fill="none">
      <ellipse cx="480" cy="248" rx="340" ry="118" transform="rotate(-11 480 248)" stroke="#c79a4b" stroke-width="6" opacity="0.88" />
      <ellipse cx="480" cy="248" rx="340" ry="118" transform="rotate(-11 480 248)" stroke="${palette.inkLine}" stroke-width="1.5" />
      <ellipse cx="480" cy="252" rx="268" ry="86" transform="rotate(13 480 252)" stroke="#e6c37a" stroke-width="4.5" opacity="0.82" />
      <circle cx="480" cy="248" r="174" stroke="#b58338" stroke-width="3.5" opacity="0.68" />
      <circle cx="298" cy="204" r="11" fill="#f3d285" stroke="${palette.inkLine}" stroke-width="2" />
      <circle cx="674" cy="222" r="14" fill="${accent}" stroke="${palette.inkLine}" stroke-width="2" />
    </g>
    <!-- Sculpted cel cumulus cloud sea -->
    <g>
      <path d="M0 368 Q78 308 168 334 Q248 282 356 322 Q458 278 564 318 Q672 284 776 328 Q868 304 960 352 L960 540 L0 540 Z" fill="${palette.cloudLit}" />
      <path d="M0 404 Q112 364 236 392 Q364 352 486 384 Q612 356 742 390 Q854 366 960 398 L960 540 L0 540 Z" fill="${palette.cloudShadow}" opacity="0.72" />
    </g>
    <!-- Taut rigging cables & fluttering accent pennant -->
    <g stroke="${palette.inkLine}" stroke-width="2">
      <line x1="88" y1="0" x2="210" y2="412" />
      <line x1="146" y1="0" x2="262" y2="418" />
      <line x1="872" y1="0" x2="758" y2="412" />
      <path d="M126 112 L254 134 L224 156 L252 176 L138 168 Z" fill="${accent}" />
      <path d="M138 148 L228 156 L248 174 L140 166 Z" fill="${accentDark}" stroke="none" />
      <line x1="132" y1="126" x2="236" y2="144" stroke="${accentLit}" stroke-width="3" />
    </g>
    <!-- Angled timber-and-brass airship deck railing in foreground -->
    <g stroke="${palette.inkLine}" stroke-width="2.4">
      <polygon points="0,418 960,400 960,540 0,540" fill="url(#${id}-ground)" />
      <polygon points="0,398 960,382 960,404 0,420" fill="#7c5334" />
      <polygon points="0,398 960,382 960,390 0,406" fill="#b38252" stroke="none" />
      <rect x="84" y="408" width="22" height="132" fill="#5e3d26" />
      <rect x="318" y="400" width="22" height="140" fill="#5e3d26" />
      <rect x="618" y="394" width="22" height="146" fill="#5e3d26" />
      <rect x="854" y="388" width="22" height="152" fill="#5e3d26" />
      <circle cx="95" cy="404" r="10" fill="#d9ad5b" />
      <circle cx="329" cy="396" r="10" fill="#d9ad5b" />
      <circle cx="629" cy="390" r="10" fill="#d9ad5b" />
      <circle cx="865" cy="384" r="10" fill="#d9ad5b" />
    </g>
  `;
}

function renderSakuraRail(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  id: string,
): string {
  return `
    <!-- Spring hillside ridge -->
    <path d="M0 326 Q180 248 390 296 Q620 236 960 302 L960 400 L0 400 Z" fill="${palette.farRidge}" />
    <path d="M0 352 Q240 296 510 332 Q740 292 960 336 L960 416 L0 416 Z" fill="${palette.midRidge}" />
    <!-- Overhead steel catenary poles & sagging power lines -->
    <g stroke="${palette.inkLine}" stroke-width="2">
      <rect x="176" y="138" width="12" height="236" fill="#4f5b6e" />
      <line x1="158" y1="168" x2="236" y2="168" stroke="#4f5b6e" stroke-width="5" />
      <rect x="762" y="152" width="11" height="222" fill="#4f5b6e" />
      <line x1="720" y1="180" x2="796" y2="180" stroke="#4f5b6e" stroke-width="5" />
    </g>
    <g fill="none" stroke="${palette.inkLine}" stroke-width="1.4" opacity="0.72">
      <path d="M0 156 Q92 178 182 168 Q470 218 768 180 Q868 192 960 170" />
      <path d="M0 174 Q92 194 182 184 Q470 234 768 196 Q868 208 960 186" />
    </g>
    <!-- Stone embankment & tracks -->
    <polygon points="0,372 960,372 960,446 0,446" fill="#5e6878" stroke="${palette.inkLine}" stroke-width="2" />
    <line x1="0" y1="398" x2="960" y2="398" stroke="#2c3445" stroke-width="5" />
    <line x1="0" y1="414" x2="960" y2="414" stroke="#2c3445" stroke-width="6" />
    <!-- Sleek 2-car Japanese local train -->
    <g stroke="${palette.inkLine}" stroke-width="2.2">
      <rect x="210" y="294" width="268" height="92" rx="10" fill="#eef3f8" />
      <rect x="488" y="294" width="276" height="92" rx="10" fill="#eef3f8" />
      <rect x="210" y="352" width="268" height="16" fill="${accent}" />
      <rect x="488" y="352" width="276" height="16" fill="${accent}" />
      <rect x="210" y="346" width="268" height="6" fill="${accentLit}" stroke="none" />
      <rect x="488" y="346" width="276" height="6" fill="${accentLit}" stroke="none" />
      <rect x="232" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="294" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="356" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="418" y="310" width="42" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="506" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="568" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="630" y="310" width="48" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="692" y="310" width="52" height="32" rx="3" fill="${palette.windowGlow}" />
      <rect x="478" y="310" width="10" height="64" fill="#283142" />
      <circle cx="224" cy="368" r="6" fill="#fff3c4" />
    </g>
    <!-- Foreground station road, yellow tactile strip & fumikiri railway crossing -->
    <rect x="0" y="438" width="960" height="102" fill="url(#${id}-ground)" />
    <rect x="0" y="444" width="960" height="12" fill="#e5b832" stroke="${palette.inkLine}" stroke-width="1.5" />
    <g stroke="${palette.inkLine}" stroke-width="2">
      <rect x="116" y="286" width="14" height="196" fill="#f0c43c" />
      <rect x="116" y="308" width="14" height="18" fill="#1b2230" />
      <rect x="116" y="346" width="14" height="18" fill="#1b2230" />
      <rect x="116" y="384" width="14" height="18" fill="#1b2230" />
      <rect x="116" y="422" width="14" height="18" fill="#1b2230" />
      <rect x="94" y="312" width="58" height="28" rx="4" fill="#1e2533" />
      <circle cx="110" cy="326" r="8" fill="${accent}" />
      <circle cx="136" cy="326" r="8" fill="${accentDark}" />
      <polygon points="128,412 420,418 420,428 128,424" fill="#f0c43c" />
      <polygon points="184,413 216,414 216,425 184,424" fill="#1b2230" />
      <polygon points="264,415 296,416 296,426 264,425" fill="#1b2230" />
      <polygon points="344,417 376,418 376,427 344,426" fill="#1b2230" />
    </g>
    <!-- Layered overhanging sakura boughs in 3 pink cel tones -->
    <g>
      <path d="M0 44 Q112 72 216 116" stroke="#3c2830" stroke-width="10" fill="none" stroke-linecap="round" />
      <path d="M960 36 Q838 74 726 112" stroke="#3c2830" stroke-width="10" fill="none" stroke-linecap="round" />
      <g fill="#d97896">
        <circle cx="48" cy="72" r="56" />
        <circle cx="134" cy="96" r="46" />
        <circle cx="212" cy="112" r="34" />
        <circle cx="912" cy="68" r="58" />
        <circle cx="822" cy="94" r="48" />
        <circle cx="742" cy="108" r="34" />
      </g>
      <g fill="#f2b2c4">
        <circle cx="64" cy="54" r="48" />
        <circle cx="146" cy="78" r="40" />
        <circle cx="220" cy="98" r="28" />
        <circle cx="894" cy="52" r="50" />
        <circle cx="810" cy="76" r="40" />
        <circle cx="734" cy="96" r="28" />
      </g>
      <g fill="#fce2ea">
        <circle cx="78" cy="40" r="34" />
        <circle cx="158" cy="64" r="26" />
        <circle cx="878" cy="40" r="34" />
        <circle cx="798" cy="62" r="26" />
      </g>
    </g>
  `;
}

function renderAstralLibrary(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  id: string,
): string {
  const bookColors = ["#b84339", "#2c548a", "#c79a4b", "#396152", "#6e4b3a", accent];
  const shelvesSvg: string[] = [];

  const drawShelfBank = (startX: number, width: number) => {
    for (let tier = 0; tier < 3; tier += 1) {
      const y = 138 + tier * 92;
      shelvesSvg.push(
        `<rect x="${startX}" y="${y}" width="${width}" height="82" fill="#231c24" stroke="${palette.inkLine}" stroke-width="2" />`,
      );
      let cursor = startX + 8;
      let idx = tier * 5;
      while (cursor + 14 < startX + width - 6) {
        const bw = 11 + (idx % 3) * 4;
        const bh = 54 + (idx % 4) * 6;
        const color = bookColors[idx % bookColors.length];
        shelvesSvg.push(
          `<rect x="${cursor}" y="${y + 78 - bh}" width="${bw}" height="${bh}" fill="${color}" stroke="${palette.inkLine}" stroke-width="1.2" />`,
        );
        cursor += bw + 2;
        idx += 1;
      }
      shelvesSvg.push(
        `<rect x="${startX - 4}" y="${y + 76}" width="${width + 8}" height="10" fill="#634530" stroke="${palette.inkLine}" stroke-width="1.8" />`,
      );
    }
  };

  drawShelfBank(32, 238);
  drawShelfBank(690, 238);

  return `
    <!-- Vaulted rotunda stone interior backdrop framing central clerestory window -->
    <path d="M0 0 L960 0 L960 540 L0 540 Z M312 414 L312 184 A168 168 0 0 1 648 184 L648 414 Z" fill="#1e2436" fill-rule="evenodd" />
    <!-- Constellation tracery inside arched clerestory window -->
    <g stroke="#e8f1ff" stroke-width="1.6" fill="none" opacity="0.72">
      <path d="M312 414 L312 184 A168 168 0 0 1 648 184 L648 414" stroke="#85653a" stroke-width="8" />
      <line x1="480" y1="16" x2="480" y2="414" stroke="#5c4732" stroke-width="4" />
      <line x1="312" y1="224" x2="648" y2="224" stroke="#5c4732" stroke-width="4" />
      <circle cx="480" cy="144" r="54" stroke="#d9b26a" stroke-width="2.2" />
      <polyline points="384,116 436,96 480,144 532,108 576,146" />
      <circle cx="384" cy="116" r="3.5" fill="#fff5d6" />
      <circle cx="436" cy="96" r="3.5" fill="#fff5d6" />
      <circle cx="480" cy="144" r="4.5" fill="#fff5d6" />
      <circle cx="532" cy="108" r="3.5" fill="#fff5d6" />
      <circle cx="576" cy="146" r="3.5" fill="#fff5d6" />
    </g>
    <!-- Grand vaulted ribs -->
    <g fill="none" stroke="#2d354c" stroke-width="14">
      <path d="M0 112 Q240 24 480 18 Q720 24 960 112" />
      <path d="M0 44 Q480 -22 960 44" />
    </g>
    <!-- 3-Tier Oak Bookcases -->
    ${shelvesSvg.join("")}
    <!-- Brass mezzanine railings & rolling ladders -->
    <g stroke="#c99e4c" stroke-width="3.2">
      <line x1="20" y1="226" x2="294" y2="226" />
      <line x1="666" y1="226" x2="940" y2="226" />
      <line x1="20" y1="318" x2="294" y2="318" />
      <line x1="666" y1="318" x2="940" y2="318" />
      <line x1="226" y1="136" x2="206" y2="414" />
      <line x1="248" y1="136" x2="228" y2="414" />
      <line x1="712" y1="136" x2="732" y2="414" />
      <line x1="734" y1="136" x2="754" y2="414" />
    </g>
    <!-- Hanging brass chandelier lamps -->
    <g>
      <line x1="358" y1="0" x2="358" y2="148" stroke="#c79a4b" stroke-width="3" />
      <circle cx="358" cy="166" r="34" fill="${palette.lanternGlow}" opacity="0.22" />
      <circle cx="358" cy="166" r="14" fill="${palette.lanternGlow}" stroke="${palette.inkLine}" stroke-width="2" />
      <line x1="602" y1="0" x2="602" y2="148" stroke="#c79a4b" stroke-width="3" />
      <circle cx="602" cy="166" r="34" fill="${palette.lanternGlow}" opacity="0.22" />
      <circle cx="602" cy="166" r="14" fill="${palette.lanternGlow}" stroke="${palette.inkLine}" stroke-width="2" />
    </g>
    <!-- Polished stone floor with accent star-compass inlay -->
    <polygon points="0,414 960,414 960,540 0,540" fill="url(#${id}-ground)" stroke="${palette.inkLine}" stroke-width="2" />
    <g>
      <ellipse cx="480" cy="482" rx="188" ry="44" fill="${accentDark}" stroke="#d9b26a" stroke-width="2.4" opacity="0.88" />
      <polygon points="480,446 502,474 590,482 502,490 480,518 458,490 370,482 458,474" fill="${accent}" stroke="${accentLit}" stroke-width="1.6" />
      <ellipse cx="480" cy="482" rx="44" ry="12" fill="#e6c37a" opacity="0.85" />
    </g>
  `;
}

function renderCoastalHilltown(
  palette: SkyPalette,
  accent: string,
  accentDark: string,
  accentLit: string,
  timeOfDay: TimeOfDay,
  id: string,
): string {
  const beaconBeam =
    timeOfDay === "dusk" || timeOfDay === "night"
      ? `<polygon points="784,224 446,162 446,244" fill="${palette.lanternGlow}" opacity="0.26" />`
      : "";

  return `
    <!-- Expansive ocean horizon with cel specular glints -->
    <rect x="0" y="290" width="960" height="170" fill="url(#${id}-accent)" />
    <g fill="#f2f8ff" opacity="0.48">
      <rect x="344" y="306" width="112" height="5" rx="2" />
      <rect x="498" y="318" width="144" height="5" rx="2" />
      <rect x="384" y="336" width="166" height="6" rx="3" />
      <rect x="576" y="352" width="120" height="5" rx="2" />
      <rect x="424" y="372" width="188" height="6" rx="3" />
    </g>
    <!-- Distant cape & striped lighthouse -->
    <path d="M620 296 Q712 248 824 268 L960 282 L960 326 L620 326 Z" fill="${palette.farRidge}" />
    ${beaconBeam}
    <g stroke="${palette.inkLine}" stroke-width="2">
      <polygon points="774,284 780,214 796,214 802,284" fill="#f7fbff" />
      <polygon points="776,262 800,262 798,244 778,244" fill="${accent}" />
      <rect x="777" y="200" width="22" height="14" fill="${palette.lanternGlow}" />
      <polygon points="774,200 788,186 802,200" fill="${accentDark}" />
    </g>
    <!-- Concrete breakwater seawall -->
    <polygon points="310,394 960,378 960,420 310,432" fill="#7c8796" stroke="${palette.inkLine}" stroke-width="2" />
    <!-- Terraced Kamakura hillside houses (left) -->
    <g stroke="${palette.inkLine}" stroke-width="2">
      <path d="M0 248 L194 316 L362 436 L0 462 Z" fill="${palette.midRidge}" />
      <!-- Upper house -->
      <rect x="34" y="254" width="96" height="64" fill="#eef2f6" />
      <polygon points="24,258 82,218 140,258" fill="#3a4c66" />
      <rect x="54" y="274" width="22" height="22" fill="${palette.windowGlow}" />
      <rect x="92" y="274" width="22" height="22" fill="${palette.windowGlow}" />
      <!-- Mid house -->
      <rect x="116" y="302" width="114" height="76" fill="#e5ebf2" />
      <polygon points="104,306 173,262 242,306" fill="${accent}" />
      <rect x="138" y="324" width="28" height="26" fill="${palette.windowGlow}" />
      <rect x="184" y="324" width="28" height="26" fill="${palette.windowGlow}" />
      <!-- Lower house -->
      <rect x="18" y="346" width="128" height="84" fill="#edf2f7" />
      <polygon points="6,350 82,304 158,350" fill="#2e3f57" />
      <rect x="44" y="370" width="32" height="28" fill="${palette.windowGlow}" />
      <rect x="94" y="370" width="32" height="28" fill="${palette.windowGlow}" />
    </g>
    <!-- Foreground stone stairway descent, iron railing & coastal utility pole -->
    <g stroke="${palette.inkLine}" stroke-width="2.2">
      <polygon points="0,446 392,424 548,540 0,540" fill="url(#${id}-ground)" />
      <polygon points="392,424 960,418 960,540 548,540" fill="${palette.groundShadow}" />
      <line x1="256" y1="432" x2="434" y2="540" stroke="#222a38" stroke-width="6" />
      <line x1="256" y1="392" x2="434" y2="498" stroke="#222a38" stroke-width="4" />
      <line x1="292" y1="414" x2="292" y2="454" stroke="#222a38" stroke-width="4" />
      <line x1="364" y1="458" x2="364" y2="498" stroke="#222a38" stroke-width="4" />
      <!-- Coastal utility pole -->
      <rect x="854" y="64" width="16" height="476" fill="#2d3545" />
      <rect x="814" y="108" width="96" height="9" fill="#2d3545" />
      <rect x="822" y="144" width="80" height="8" fill="#2d3545" />
      <line x1="0" y1="168" x2="860" y2="112" stroke="${palette.inkLine}" stroke-width="1.6" />
      <line x1="0" y1="202" x2="860" y2="148" stroke="${palette.inkLine}" stroke-width="1.4" />
      <line x1="42" y1="472" x2="352" y2="452" stroke="${accentLit}" stroke-width="2.5" opacity="0.6" />
    </g>
  `;
}

/**
 * Renders a pure, deterministic, XSS-safe Japanese anime cel-shaded SVG backdrop
 * covering all 6 world packs × 4 times of day with zero external subresources.
 */
export function renderWorldBackdropSvg(
  pack: WorldPack,
  timeOfDay: TimeOfDay,
  accent?: string,
  options?: BackdropRenderOptions,
): string {
  const safePack: WorldPack = isWorldPack(pack) ? pack : "kyoto_shrine";
  const safeTime: TimeOfDay = isTimeOfDay(timeOfDay) ? timeOfDay : "dusk";

  const packMeta =
    WORLD_PACK_CATALOG.find((item) => item.id === safePack) ??
    WORLD_PACK_CATALOG[0];
  const safeAccent = sanitizeColor(accent, packMeta.defaultAccent);
  const accentDark = shiftHexLuminance(safeAccent, -0.34, packMeta.defaultAccent);
  const accentLit = shiftHexLuminance(safeAccent, 0.28, packMeta.defaultAccent);

  const width =
    typeof options?.width === "number" &&
    Number.isFinite(options.width) &&
    options.width >= 160 &&
    options.width <= 3840
      ? Math.round(options.width)
      : 960;
  const height =
    typeof options?.height === "number" &&
    Number.isFinite(options.height) &&
    options.height >= 90 &&
    options.height <= 2160
      ? Math.round(options.height)
      : 540;

  const palette = SKY_PALETTES[safeTime];
  const id = makeDeterministicId(
    options?.idPrefix ?? "bg",
    `${safePack}:${safeTime}:${safeAccent}`,
  );
  const label = escapeXml(
    `${getWorldPackLabel(safePack)} anime backdrop at ${getTimeOfDayLabel(safeTime)}`,
  );

  const waterTop =
    safeTime === "night"
      ? "#152b48"
      : safeTime === "dusk"
        ? "#3c4b6e"
        : safeTime === "dawn"
          ? "#4b698a"
          : "#2a71a8";
  const waterBottom =
    safeTime === "night"
      ? "#0d1a30"
      : safeTime === "dusk"
        ? "#1f2b45"
        : "#1e4b75";

  let sceneBody = "";
  switch (safePack) {
    case "kyoto_shrine":
      sceneBody = renderKyotoShrine(palette, safeAccent, accentDark, accentLit, id);
      break;
    case "shibuya_rain":
      sceneBody = renderShibuyaRain(palette, safeAccent, accentDark, accentLit, id);
      break;
    case "skyship_observatory":
      sceneBody = renderSkyshipObservatory(
        palette,
        safeAccent,
        accentDark,
        accentLit,
        id,
      );
      break;
    case "sakura_rail":
      sceneBody = renderSakuraRail(palette, safeAccent, accentDark, accentLit, id);
      break;
    case "astral_library":
      sceneBody = renderAstralLibrary(palette, safeAccent, accentDark, accentLit, id);
      break;
    case "coastal_hilltown":
      sceneBody = renderCoastalHilltown(
        palette,
        safeAccent,
        accentDark,
        accentLit,
        safeTime,
        id,
      );
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 960 540" role="img" aria-label="${label}">
  <title>${label}</title>
  <defs>
    <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.zenith}" />
      <stop offset="56%" stop-color="${palette.mid}" />
      <stop offset="100%" stop-color="${palette.horizon}" />
    </linearGradient>
    <linearGradient id="${id}-haze" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.haze}" stop-opacity="0" />
      <stop offset="68%" stop-color="${palette.haze}" stop-opacity="0.32" />
      <stop offset="100%" stop-color="${palette.haze}" stop-opacity="0.06" />
    </linearGradient>
    <linearGradient id="${id}-ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.groundBase}" />
      <stop offset="100%" stop-color="${palette.groundShadow}" />
    </linearGradient>
    <linearGradient id="${id}-accent" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${waterTop}" />
      <stop offset="100%" stop-color="${waterBottom}" />
    </linearGradient>
  </defs>
  ${renderSkyAndClouds(palette, safeTime, id)}
  ${sceneBody}
</svg>`;
}
