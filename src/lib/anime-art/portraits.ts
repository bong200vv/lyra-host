import {
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  type CharacterAppearance,
  type Emotion,
  type HairStyle,
  type OutfitStyle,
} from "@/lib/types";
import {
  escapeXml,
  makeDeterministicId,
  sanitizeColor,
  sanitizeXmlText,
  shiftHexLuminance,
} from "./sanitize";

export interface PortraitRenderOptions {
  idPrefix?: string;
  withBackdropPlate?: boolean;
}

function isHairStyle(value: string): value is HairStyle {
  return (HAIR_STYLES as readonly string[]).includes(value);
}

function isOutfitStyle(value: string): value is OutfitStyle {
  return (OUTFIT_STYLES as readonly string[]).includes(value);
}

function isEmotion(value: string): value is Emotion {
  return (EMOTIONS as readonly string[]).includes(value);
}

function renderBackHair(
  style: HairStyle,
  hairColor: string,
  hairShadow: string,
  accentColor: string,
  ink: string,
): string {
  switch (style) {
    case "long_flowing":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <path d="M84 114 Q62 198 54 366 L266 366 Q258 198 236 114 Q212 46 160 44 Q108 46 84 114 Z" fill="${hairColor}" />
          <path d="M98 186 Q88 274 74 366 L128 366 Q124 274 134 198 Z" fill="${hairShadow}" stroke="none" opacity="0.65" />
          <path d="M222 186 Q232 274 246 366 L192 366 Q196 274 186 198 Z" fill="${hairShadow}" stroke="none" opacity="0.65" />
        </g>
      `;
    case "bob_cut":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <path d="M86 110 Q74 176 92 240 Q120 256 160 254 Q200 256 228 240 Q246 176 234 110 Q216 48 160 46 Q104 48 86 110 Z" fill="${hairColor}" />
          <path d="M98 188 Q104 226 122 246 L198 246 Q216 226 222 188 Z" fill="${hairShadow}" stroke="none" opacity="0.62" />
        </g>
      `;
    case "twin_tails":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <path d="M94 102 Q42 132 30 226 Q24 282 54 338 Q78 292 84 228 Q90 170 104 132 Z" fill="${hairColor}" />
          <path d="M226 102 Q278 132 290 226 Q296 282 266 338 Q242 292 236 228 Q230 170 216 132 Z" fill="${hairColor}" />
          <path d="M74 172 Q58 238 60 318 Q76 284 82 224 Z" fill="${hairShadow}" stroke="none" opacity="0.6" />
          <path d="M246 172 Q262 238 260 318 Q244 284 238 224 Z" fill="${hairShadow}" stroke="none" opacity="0.6" />
          <path d="M92 104 Q108 52 160 48 Q212 52 228 104 Q236 166 222 214 L98 214 Q84 166 92 104 Z" fill="${hairColor}" />
          <!-- Twin accent ribbons -->
          <polygon points="88,96 66,86 72,114 96,112" fill="${accentColor}" />
          <polygon points="232,96 254,86 248,114 224,112" fill="${accentColor}" />
          <circle cx="92" cy="106" r="8" fill="${accentColor}" />
          <circle cx="228" cy="106" r="8" fill="${accentColor}" />
        </g>
      `;
    case "ponytail":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <path d="M188 64 Q264 56 284 136 Q296 208 266 284 Q240 242 244 178 Q244 128 206 106 Z" fill="${hairColor}" />
          <path d="M236 112 Q268 164 256 266 Q274 226 276 164 Q274 114 236 112 Z" fill="${hairShadow}" stroke="none" opacity="0.6" />
          <ellipse cx="204" cy="76" rx="14" ry="10" transform="rotate(-24 204 76)" fill="${accentColor}" />
          <path d="M92 108 Q106 50 160 46 Q214 50 228 108 Q234 162 218 216 L102 216 Q86 162 92 108 Z" fill="${hairColor}" />
        </g>
      `;
    case "short_spiky":
    default:
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <path d="M84 140 L68 112 L90 98 L82 68 L116 64 L132 38 L160 52 L192 36 L206 66 L240 70 L230 100 L252 114 L236 142 L226 210 L94 210 Z" fill="${hairColor}" />
          <path d="M98 176 L104 214 L216 214 L222 176 Z" fill="${hairShadow}" stroke="none" opacity="0.6" />
        </g>
      `;
  }
}

function renderOutfit(
  outfit: OutfitStyle,
  accentColor: string,
  accentDark: string,
  accentLit: string,
  ink: string,
): string {
  switch (outfit) {
    case "shrine":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <!-- White juban under-collar -->
          <path d="M126 246 L160 296 L194 246 L216 262 L160 330 L104 262 Z" fill="#f7f9fc" />
          <!-- Crossed shrine haori / hakama folds -->
          <path d="M44 380 L64 294 Q88 262 126 250 L160 318 L194 250 Q232 262 256 294 L276 380 Z" fill="${accentColor}" />
          <path d="M58 380 L76 300 Q98 274 128 262 L148 310 L118 380 Z" fill="${accentDark}" stroke="none" opacity="0.45" />
          <path d="M114 256 L160 324 L206 256" fill="none" stroke="#f7f9fc" stroke-width="10" />
          <path d="M114 256 L160 324 L206 256" fill="none" stroke="${ink}" stroke-width="2.4" />
          <!-- Kumihimo cord & tie -->
          <line x1="126" y1="336" x2="194" y2="336" stroke="#e6c37a" stroke-width="4.5" />
          <circle cx="160" cy="336" r="7" fill="${accentLit}" />
        </g>
      `;
    case "cyber_coat":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <!-- High structured tech collar & trench -->
          <path d="M42 380 L66 286 Q96 254 126 244 L194 244 Q224 254 254 286 L278 380 Z" fill="#232c3d" />
          <path d="M112 246 L124 214 L196 214 L208 246 L160 298 Z" fill="#18202e" />
          <path d="M126 248 L160 302 L194 248 L210 380 L110 380 Z" fill="#313d54" />
          <!-- Accent seam trim & asymmetrical strap -->
          <path d="M74 286 L124 268 L138 380" fill="none" stroke="${accentColor}" stroke-width="5" />
          <path d="M246 286 L196 268 L182 380" fill="none" stroke="${accentColor}" stroke-width="5" />
          <polygon points="104,264 224,334 214,352 94,282" fill="#161d29" />
          <rect x="148" y="294" width="24" height="18" rx="3" fill="${accentLit}" />
        </g>
      `;
    case "aviator":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <!-- Cropped dark bomber jacket -->
          <path d="M42 380 L66 290 Q96 256 126 248 L194 248 Q224 256 254 290 L278 380 Z" fill="#3c2f2d" />
          <path d="M68 292 L92 380 L48 380 Z" fill="#291f1e" stroke="none" opacity="0.55" />
          <!-- Warm shearling collar -->
          <path d="M102 254 Q118 232 160 238 Q202 232 218 254 Q206 288 160 286 Q114 288 102 254 Z" fill="#e5d5be" />
          <!-- Pilot scarf in accentColor -->
          <path d="M114 262 Q160 282 206 262 L196 296 Q160 308 124 296 Z" fill="${accentColor}" />
          <path d="M180 284 L216 352 L182 362 L158 296 Z" fill="${accentDark}" />
          <!-- Crossed brass harness & collar goggles -->
          <line x1="160" y1="296" x2="160" y2="380" stroke="#c79a4b" stroke-width="5" />
          <ellipse cx="136" cy="272" rx="14" ry="10" fill="#7fa5c7" stroke="#c79a4b" stroke-width="3" />
          <ellipse cx="184" cy="272" rx="14" ry="10" fill="#7fa5c7" stroke="#c79a4b" stroke-width="3" />
        </g>
      `;
    case "streetwear":
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <!-- Paneled jacket & hoodie shoulders -->
          <path d="M40 380 L64 292 Q92 258 128 248 L192 248 Q228 258 256 292 L280 380 Z" fill="#2c3648" />
          <path d="M40 380 L64 292 Q86 270 112 260 L102 380 Z" fill="${accentColor}" />
          <path d="M280 380 L256 292 Q234 270 208 260 L218 380 Z" fill="${accentColor}" />
          <!-- Inner graphic tee -->
          <path d="M124 252 L196 252 L206 380 L114 380 Z" fill="#f3f6fa" />
          <rect x="136" y="314" width="48" height="22" rx="3" fill="${accentDark}" />
          <!-- Relaxed hoodie collar & drawstrings -->
          <path d="M104 252 Q122 232 160 236 Q198 232 216 252 Q204 278 160 278 Q116 278 104 252 Z" fill="#3b4860" />
          <line x1="142" y1="274" x2="140" y2="324" stroke="#f3f6fa" stroke-width="3.2" stroke-linecap="round" />
          <line x1="178" y1="274" x2="180" y2="324" stroke="#f3f6fa" stroke-width="3.2" stroke-linecap="round" />
        </g>
      `;
    case "academy":
    default:
      return `
        <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
          <!-- Tailored dark-slate blazer -->
          <path d="M44 380 L66 290 Q94 258 128 248 L192 248 Q226 258 254 290 L276 380 Z" fill="#232c3d" />
          <!-- Crisp white shirt & blazer lapels -->
          <polygon points="128,248 160,322 192,248" fill="#f7f9fc" />
          <polygon points="126,248 102,294 128,312 114,330 160,352 146,288" fill="#1a2232" />
          <polygon points="194,248 218,294 192,312 206,330 160,352 174,288" fill="#1a2232" />
          <!-- Accent necktie / ribbon with brass pin -->
          <polygon points="150,264 170,264 166,284 174,344 160,362 146,344 154,284" fill="${accentColor}" />
          <polygon points="152,264 168,264 164,282 156,282" fill="${accentDark}" />
          <circle cx="160" cy="296" r="4.5" fill="#e6c37a" />
        </g>
      `;
  }
}

function renderExpression(
  emotion: Emotion,
  eyeColor: string,
  eyeShadow: string,
  ink: string,
): string {
  const browPaths: Record<Emotion, string> = {
    calm: `<path d="M110 144 Q128 139 144 143" /><path d="M176 143 Q192 139 210 144" />`,
    determined: `<path d="M108 140 L146 149" /><path d="M212 140 L174 149" />`,
    surprised: `<path d="M110 134 Q128 125 144 134" /><path d="M176 134 Q192 125 210 134" />`,
    smiling: `<path d="M110 141 Q128 133 144 140" /><path d="M176 140 Q192 133 210 141" />`,
    pensive: `<path d="M110 147 Q128 142 144 136" /><path d="M176 136 Q192 142 210 147" />`,
  };

  const mouthPaths: Record<Emotion, string> = {
    calm: `<path d="M148 214 Q160 220 172 214" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" />`,
    determined: `<path d="M147 216 Q160 214 173 216" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" />`,
    surprised: `<ellipse cx="160" cy="217" rx="7.5" ry="9.5" fill="#c96b70" stroke="${ink}" stroke-width="2.3" />`,
    smiling: `<path d="M144 211 Q160 228 176 211 Z" fill="#d9757c" stroke="${ink}" stroke-width="2.3" stroke-linejoin="round" /><path d="M148 213 Q160 218 172 213" fill="#ffffff" stroke="none" />`,
    pensive: `<path d="M150 218 Q160 213 170 218" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" />`,
  };

  const pupilRadius = emotion === "surprised" ? 5.2 : 6.8;
  const irisOffsetY = emotion === "pensive" ? 3 : 0;
  const lidDrop =
    emotion === "determined" ? 4 : emotion === "pensive" ? 5 : 0;

  const blushLayer =
    emotion === "smiling"
      ? `<g stroke="#e8949c" stroke-width="2" stroke-linecap="round" opacity="0.7">
          <line x1="108" y1="194" x2="114" y2="190" />
          <line x1="116" y1="196" x2="122" y2="192" />
          <line x1="198" y1="196" x2="204" y2="192" />
          <line x1="206" y1="194" x2="212" y2="190" />
        </g>`
      : "";

  const drawEye = (cx: number, flip: number) => `
    <g>
      <path d="M${cx - 19} ${166 + lidDrop} Q${cx} ${152 + lidDrop} ${cx + 19} ${166 + lidDrop} Q${cx} 186 ${cx - 19} ${166 + lidDrop} Z" fill="#ffffff" />
      <ellipse cx="${cx}" cy="${169 + irisOffsetY}" rx="11.5" ry="12.5" fill="${eyeColor}" />
      <path d="M${cx - 11.5} ${167 + irisOffsetY} A11.5 11.5 0 0 1 ${cx + 11.5} ${167 + irisOffsetY} L${cx + 11.5} ${164 + irisOffsetY} L${cx - 11.5} ${164 + irisOffsetY} Z" fill="${eyeShadow}" />
      <circle cx="${cx}" cy="${170 + irisOffsetY}" r="${pupilRadius}" fill="#121826" />
      <circle cx="${cx + flip * 4.2}" cy="${163.5 + irisOffsetY}" r="3.4" fill="#ffffff" />
      <circle cx="${cx - flip * 4}" cy="${174 + irisOffsetY}" r="1.7" fill="#ffffff" opacity="0.92" />
      <path d="M${cx - 21} ${165 + lidDrop} Q${cx} ${149 + lidDrop} ${cx + 21} ${165 + lidDrop}" fill="none" stroke="${ink}" stroke-width="4.2" stroke-linecap="round" />
      <path d="M${cx - 14} 181 Q${cx} 184 ${cx + 14} 181" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" opacity="0.65" />
    </g>
  `;

  return `
    <g fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round">
      ${browPaths[emotion]}
    </g>
    ${drawEye(128, -1)}
    ${drawEye(192, 1)}
    <!-- Subtle anime nose shadow -->
    <path d="M159 186 L156 196 L162 197" fill="none" stroke="#c79e88" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    ${blushLayer}
    ${mouthPaths[emotion]}
  `;
}

function renderFrontBangs(
  style: HairStyle,
  hairColor: string,
  hairShadow: string,
  ink: string,
): string {
  const commonSideLocks = `
    <path d="M90 124 Q86 184 98 232 Q108 192 108 142 Z" fill="${hairColor}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round" />
    <path d="M230 124 Q234 184 222 232 Q212 192 212 142 Z" fill="${hairColor}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round" />
  `;

  const bangsPath =
    style === "bob_cut"
      ? `M88 124 Q102 64 160 60 Q218 64 232 124 L216 148 L206 126 L186 150 L176 122 L152 152 L142 122 L118 148 L108 126 Z`
      : style === "short_spiky"
        ? `M86 122 Q100 58 160 54 Q220 58 234 122 L212 144 L198 116 L176 156 L160 118 L138 156 L122 118 L104 146 Z`
        : style === "twin_tails"
          ? `M88 120 Q106 60 160 56 Q214 60 232 120 L214 148 L196 120 L174 152 L160 124 L144 152 L124 120 L106 148 Z`
          : `M88 122 Q104 58 160 54 Q216 58 232 122 L216 152 L202 122 L182 156 L166 118 L142 154 L126 120 L104 150 Z`;

  return `
    ${commonSideLocks}
    <path d="${bangsPath}" fill="${hairColor}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round" />
    <path d="M104 124 L118 146 L126 122 L142 150 L160 122 L176 150 L196 122 L212 144 L222 122 L212 132 L196 112 L176 138 L160 112 L142 138 L126 112 L114 134 Z" fill="${hairShadow}" opacity="0.52" />
    <!-- Crisp anime crown sheen highlight -->
    <path d="M114 96 Q138 82 156 88 L150 98 Q134 94 118 104 Z" fill="#ffffff" fill-opacity="0.24" />
    <path d="M170 88 Q192 84 208 98 L200 105 Q186 94 170 98 Z" fill="#ffffff" fill-opacity="0.22" />
  `;
}

/**
 * Renders an expressive, XSS-safe Japanese anime cel-shaded character SVG portrait
 * covering all 5 hairstyles × 5 outfits × 5 emotions with custom sanitized colors.
 */
export function renderCharacterPortraitSvg(
  character: CharacterAppearance,
  emotion?: Emotion,
  options?: PortraitRenderOptions,
): string {
  const safeHairStyle: HairStyle = isHairStyle(character.hairStyle)
    ? character.hairStyle
    : "short_spiky";
  const safeOutfit: OutfitStyle = isOutfitStyle(character.outfitStyle)
    ? character.outfitStyle
    : "academy";
  const requestedEmotion = emotion ?? character.defaultEmotion ?? "calm";
  const safeEmotion: Emotion = isEmotion(requestedEmotion)
    ? requestedEmotion
    : "calm";

  const hairColor = sanitizeColor(character.hairColor, "#1f2430");
  const hairShadow = shiftHexLuminance(hairColor, -0.32, "#1f2430");
  const eyeColor = sanitizeColor(character.eyeColor, "#c50516");
  const eyeShadow = shiftHexLuminance(eyeColor, -0.36, "#c50516");
  const accentColor = sanitizeColor(character.accentColor, "#c50516");
  const accentDark = shiftHexLuminance(accentColor, -0.32, "#c50516");
  const accentLit = shiftHexLuminance(accentColor, 0.28, "#c50516");

  const cleanedName = sanitizeXmlText(
    typeof character?.name === "string" ? character.name : "",
    80,
  );
  const rawName = cleanedName.length > 0 ? cleanedName : "Character";
  const ink = "#161b26";
  const withPlate = Boolean(options?.withBackdropPlate);
  const id = makeDeterministicId(
    options?.idPrefix ?? "chr",
    `${rawName}:${safeHairStyle}:${safeOutfit}:${safeEmotion}:${hairColor}:${eyeColor}:${accentColor}:${withPlate ? "1" : "0"}`,
  );

  const label = escapeXml(`${rawName} anime portrait (${safeEmotion})`);

  const backdropPlate = withPlate
    ? `
      <rect x="0" y="0" width="320" height="380" fill="url(#${id}-plate)" />
      <polygon points="0,0 132,0 0,132" fill="${accentColor}" opacity="0.12" />
      <polygon points="320,380 210,380 320,270" fill="${accentColor}" opacity="0.16" />
      <line x1="18" y1="18" x2="302" y2="18" stroke="#c8d2e0" stroke-width="1" opacity="0.6" />
    `
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="380" viewBox="0 0 320 380" role="img" aria-label="${label}">
  <title>${label}</title>
  <defs>
    <linearGradient id="${id}-plate" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#edf2f7" />
      <stop offset="100%" stop-color="#d7e0ec" />
    </linearGradient>
    <linearGradient id="${id}-skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdece2" />
      <stop offset="100%" stop-color="#f7dac9" />
    </linearGradient>
  </defs>
  ${backdropPlate}
  ${renderBackHair(safeHairStyle, hairColor, hairShadow, accentColor, ink)}
  <!-- Neck & collarbone -->
  <g stroke="${ink}" stroke-width="2.4">
    <path d="M140 222 L140 262 Q160 274 180 262 L180 222 Z" fill="#f7dac9" />
    <path d="M140 226 Q160 248 180 226 L180 242 Q160 258 140 242 Z" fill="#dfb69f" stroke="none" />
  </g>
  ${renderOutfit(safeOutfit, accentColor, accentDark, accentLit, ink)}
  <!-- Ears & Face -->
  <g stroke="${ink}" stroke-width="2.5" stroke-linejoin="round">
    <ellipse cx="96" cy="174" rx="10" ry="15" fill="#f7dac9" />
    <ellipse cx="224" cy="174" rx="10" ry="15" fill="#f7dac9" />
    <path d="M100 120 Q100 78 160 78 Q220 78 220 120 L218 178 Q214 216 176 234 Q160 241 144 234 Q106 216 102 178 Z" fill="url(#${id}-skin)" />
    <!-- Subtle cheek & chin cel shadow -->
    <path d="M106 184 Q118 220 160 237 Q132 232 108 198 Z" fill="#e0baa3" stroke="none" opacity="0.5" />
  </g>
  ${renderExpression(safeEmotion, eyeColor, eyeShadow, ink)}
  ${renderFrontBangs(safeHairStyle, hairColor, hairShadow, ink)}
</svg>`;
}
