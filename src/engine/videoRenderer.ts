import { BACKDROPS, THEMES } from '../data/presets';
import {
  AspectRatio,
  SceneBeat,
  ThemePalette,
  VideoSettings,
} from '../types/reflection';

export function getResolutionForAspect(
  aspectRatio: AspectRatio,
  highRes = true
): { width: number; height: number } {
  if (aspectRatio === '9:16') {
    return highRes ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    return highRes ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return highRes ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

interface ParticleSeed {
  x: number;
  y: number;
  r: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
}

const PARTICLES: ParticleSeed[] = Array.from({ length: 46 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898) * 43758.5453;
  const s2 = Math.sin((i + 17) * 78.233) * 24634.6345;
  const s3 = Math.sin((i + 41) * 39.425) * 19283.1234;
  const frac = (n: number) => n - Math.floor(n);
  return {
    x: frac(s1),
    y: frac(s2),
    r: 1 + frac(s3) * 2.2,
    speedY: 0.008 + frac(s1 * 2.1) * 0.015,
    swayAmp: 0.008 + frac(s2 * 1.7) * 0.016,
    swayFreq: 0.35 + frac(s3 * 3.1) * 0.55,
    phase: frac(s1 + s2) * Math.PI * 2,
    alpha: 0.25 + frac(s2 + s3) * 0.55,
  };
});

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSacredStarLattice(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number,
  strokeColor: string,
  opacity: number
): void {
  if (opacity <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1, radius * 0.004);

  // Outer subtle circle
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // Two rotated squares forming an 8-point Rub el Hizb star
  const side = radius * 1.18;
  for (let sq = 0; sq < 2; sq++) {
    ctx.save();
    ctx.rotate((sq * Math.PI) / 4);
    ctx.strokeRect(-side / 2, -side / 2, side, side);
    ctx.restore();
  }

  // Inner octagon petals
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a1 = (i * Math.PI) / 4;
    const a2 = ((i + 3) * Math.PI) / 4;
    ctx.moveTo(Math.cos(a1) * radius * 0.84, Math.sin(a1) * radius * 0.84);
    ctx.lineTo(Math.cos(a2) * radius * 0.84, Math.sin(a2) * radius * 0.84);
  }
  ctx.stroke();
  ctx.restore();
}

function containsRtlScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  totalDurationSec: number,
  settings: VideoSettings,
  theme: ThemePalette,
  backdropImg: HTMLImageElement | null,
  activeSceneIndex: number
): void {
  const meta =
    BACKDROPS.find((b) => b.id === settings.backdrop) ?? BACKDROPS[0];

  // Base fallback gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, meta.fallbackGradient[0]);
  grad.addColorStop(0.55, meta.fallbackGradient[1]);
  grad.addColorStop(1, meta.fallbackGradient[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const shouldDrawImg =
    (settings.backdrop === 'custom-image' || Boolean(meta.imageUrl)) &&
    backdropImg &&
    backdropImg.complete &&
    backdropImg.naturalWidth > 0;

  if (shouldDrawImg && backdropImg) {
    const imgW = backdropImg.naturalWidth;
    const imgH = backdropImg.naturalHeight;
    const canvasRatio = width / height;
    const imgRatio = imgW / imgH;

    let drawW: number;
    let drawH: number;
    if (canvasRatio > imgRatio) {
      drawW = width;
      drawH = width / imgRatio;
    } else {
      drawH = height;
      drawW = height * imgRatio;
    }

    // Slow Ken Burns continuous zoom + subtle breathing pan
    const globalProgress = clamp01(timeSec / Math.max(1, totalDurationSec));
    const zoom = 1.04 + globalProgress * 0.08 + Math.sin(timeSec * 0.25) * 0.01;
    const panSign = activeSceneIndex % 2 === 0 ? 1 : -1;
    const panX =
      Math.sin(timeSec * 0.14) * width * 0.025 * panSign +
      (globalProgress - 0.5) * width * 0.02;
    const panY = Math.cos(timeSec * 0.11) * height * 0.018;

    const scaledW = drawW * zoom;
    const scaledH = drawH * zoom;
    const x = (width - scaledW) / 2 + panX;
    const y = (height - scaledH) / 2 + panY;

    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.drawImage(backdropImg, x, y, scaledW, scaledH);
    ctx.restore();
  } else {
    // Procedural celestial glow for Obsidian Stillness
    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      width * 0.02,
      width * 0.5,
      height * 0.45,
      Math.max(width, height) * 0.6
    );
    glow.addColorStop(0, theme.accentSoft);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Measured contrast scrim overlay
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, theme.scrimTop);
  scrim.addColorStop(0.5, theme.scrimMiddle);
  scrim.addColorStop(1, theme.scrimBottom);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Soft edge vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.28,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.52)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  color: string
): void {
  const scaleFactor = Math.min(width, height) / 1080;
  ctx.save();
  ctx.fillStyle = color;

  for (const p of PARTICLES) {
    const y = ((p.y - timeSec * p.speedY) % 1 + 1) % 1;
    const x =
      p.x + Math.sin(timeSec * p.swayFreq + p.phase) * p.swayAmp;
    const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 1.4 + p.phase);

    ctx.globalAlpha = p.alpha * twinkle;
    ctx.beginPath();
    ctx.arc(x * width, y * height, p.r * scaleFactor, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEditorialFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ThemePalette
): void {
  const margin = Math.round(Math.min(width, height) * 0.045);
  ctx.save();
  ctx.strokeStyle = theme.accentSoft;
  ctx.lineWidth = Math.max(1, Math.min(width, height) * 0.0012);
  ctx.globalAlpha = 0.55;
  ctx.strokeRect(margin, margin, width - margin * 2, height - margin * 2);
  ctx.restore();
}

function drawPrologueScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneBeat,
  localTime: number,
  alpha: number,
  theme: ThemePalette
): void {
  const isVertical = height > width;
  const baseUnit = Math.min(width, height);
  const centerX = width / 2;
  const centerY = height / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const reveal = easeOutCubic(localTime / 1.4);
  const ruleReveal = easeOutCubic((localTime - 0.15) / 1.2);
  const subReveal = easeOutCubic((localTime - 0.45) / 1.3);

  // Subtle decorative horizontal line
  const ruleW = baseUnit * 0.18 * ruleReveal;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = Math.max(1.2, baseUnit * 0.0018);
  ctx.beginPath();
  ctx.moveTo(centerX - ruleW / 2, centerY - baseUnit * 0.09);
  ctx.lineTo(centerX + ruleW / 2, centerY - baseUnit * 0.09);
  ctx.stroke();

  if (scene.subtext) {
    // Title
    const titleSize = Math.round(baseUnit * (isVertical ? 0.062 : 0.068));
    ctx.font = `500 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = theme.textPrimary;
    const maxW = width * 0.78;
    const lines = wrapTextLines(ctx, scene.subtext, maxW);
    const lineH = titleSize * 1.2;
    const startY =
      centerY - ((lines.length - 1) * lineH) / 2 + (1 - reveal) * 18;
    lines.forEach((line, i) => {
      ctx.fillText(line, centerX, startY + i * lineH);
    });

    // Surah Ref below
    const refSize = Math.round(baseUnit * (isVertical ? 0.024 : 0.022));
    ctx.globalAlpha = alpha * subReveal;
    ctx.font = `500 ${refSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(
      scene.text,
      centerX,
      startY + lines.length * lineH + baseUnit * 0.035
    );
  } else {
    const refSize = Math.round(baseUnit * (isVertical ? 0.052 : 0.055));
    ctx.font = `500 ${refSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = theme.textPrimary;
    ctx.fillText(scene.text, centerX, centerY + (1 - reveal) * 16);
  }

  ctx.restore();
}

function drawAyahScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneBeat,
  localTime: number,
  alpha: number,
  theme: ThemePalette
): void {
  const isVertical = height > width;
  const baseUnit = Math.min(width, height);
  const centerX = width / 2;
  const maxW = width * (isVertical ? 0.84 : 0.76);

  const hasVoice =
    typeof scene.voiceDurationSec === 'number' && scene.voiceDurationSec > 0.2;
  const arabicReveal = easeOutCubic(localTime / (hasVoice ? 0.9 : 1.5));
  const transDelay = hasVoice ? Math.max(0.25, (scene.voiceStartOffsetSec ?? 0.5) - 0.12) : 0.65;
  const transDur = hasVoice ? Math.min(1.1, Math.max(0.45, scene.voiceDurationSec! * 0.45)) : 1.4;
  const transReveal = easeOutCubic((localTime - transDelay) / transDur);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft luminance halo behind the verse
  const halo = ctx.createRadialGradient(
    centerX,
    height * 0.45,
    baseUnit * 0.02,
    centerX,
    height * 0.45,
    baseUnit * 0.48
  );
  halo.addColorStop(0, theme.accentSoft);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  let cursorY = height * 0.44;

  if (scene.arabic) {
    const arabicLen = scene.arabic.length;
    const scaleDown = arabicLen > 120 ? 0.78 : arabicLen > 70 ? 0.88 : 1;
    const arabicSize = Math.round(
      baseUnit * (isVertical ? 0.068 : 0.062) * scaleDown
    );
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `400 ${arabicSize}px "Amiri", Georgia, serif`;
    const arabicLines = wrapTextLines(ctx, scene.arabic, maxW);
    const arabicLineH = arabicSize * 1.72;
    const totalArabicH = arabicLines.length * arabicLineH;

    // Position vertically depending on whether translation exists
    const blockStart = scene.text
      ? height * 0.38 - totalArabicH / 2
      : height * 0.48 - totalArabicH / 2;

    ctx.globalAlpha = alpha * arabicReveal;
    ctx.fillStyle = theme.textPrimary;
    const lift = (1 - arabicReveal) * 16;

    arabicLines.forEach((line, idx) => {
      ctx.fillText(line, centerX, blockStart + idx * arabicLineH + lift);
    });
    cursorY = blockStart + totalArabicH + baseUnit * 0.045;
    ctx.restore();
  }

  if (scene.text) {
    const isRtlTrans = containsRtlScript(scene.text);
    const transLen = scene.text.length;
    const scaleDown = transLen > 160 ? 0.84 : 1;
    const transSize = Math.round(
      baseUnit * (isVertical ? 0.036 : 0.034) * scaleDown
    );
    ctx.save();
    if (isRtlTrans) {
      ctx.direction = 'rtl';
      ctx.font = `400 ${Math.round(transSize * 1.12)}px "Noto Naskh Arabic", "Amiri", serif`;
    } else {
      ctx.font = `italic 400 ${transSize}px "Cormorant Garamond", Georgia, serif`;
    }
    const transLines = wrapTextLines(
      ctx,
      isRtlTrans ? scene.text : `“${scene.text}”`,
      maxW
    );
    const transLineH = transSize * (isRtlTrans ? 1.68 : 1.42);

    if (!scene.arabic) {
      cursorY = height * 0.46 - (transLines.length * transLineH) / 2;
    }

    ctx.globalAlpha = alpha * transReveal;
    ctx.fillStyle = theme.textSecondary;
    const lift = (1 - transReveal) * 12;

    transLines.forEach((line, idx) => {
      ctx.fillText(line, centerX, cursorY + idx * transLineH + lift);
    });
    cursorY += transLines.length * transLineH + baseUnit * 0.04;
    ctx.restore();
  }

  if (scene.subtext) {
    const refSize = Math.round(baseUnit * (isVertical ? 0.022 : 0.019));
    ctx.globalAlpha = alpha * transReveal * 0.9;
    ctx.font = `500 ${refSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(scene.subtext, centerX, cursorY + baseUnit * 0.012);
  }

  ctx.restore();
}

function drawReflectionScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneBeat,
  localTime: number,
  alpha: number,
  theme: ThemePalette
): void {
  const isVertical = height > width;
  const baseUnit = Math.min(width, height);
  const centerX = width / 2;
  const maxW = width * (isVertical ? 0.82 : 0.72);
  const isRtlBody = containsRtlScript(scene.text);

  ctx.save();

  // Quiet top header (Chapter label & Surah reference)
  const headerSize = Math.round(baseUnit * (isVertical ? 0.021 : 0.0185));
  const headerReveal = easeOutCubic(localTime / 0.8);
  ctx.globalAlpha = alpha * headerReveal * 0.88;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${headerSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = theme.accent;

  const headerText = scene.subtext
    ? `${scene.label}  ·  ${scene.subtext}`
    : scene.label;
  ctx.fillText(headerText, centerX, height * (isVertical ? 0.16 : 0.17));

  const wordCount = scene.text.split(/\s+/).filter(Boolean).length;
  const scaleFactor =
    wordCount > 34 ? 0.82 : wordCount > 24 ? 0.9 : wordCount < 12 ? 1.12 : 1;
  const fontSize = Math.round(
    baseUnit * (isVertical ? 0.044 : 0.042) * scaleFactor * (isRtlBody ? 1.08 : 1)
  );

  const hasVoice =
    typeof scene.voiceDurationSec === 'number' && scene.voiceDurationSec > 0.2;
  const revealStart = hasVoice ? Math.max(0, (scene.voiceStartOffsetSec ?? 0.14) - 0.04) : 0;
  const totalRevealWindow = hasVoice
    ? Math.max(0.75, scene.voiceDurationSec! * 0.9)
    : Math.min(scene.durationSec * 0.52, 3.2);

  if (isRtlBody) {
    // RTL Urdu/Arabic line-by-line reveal synced to spoken narration span
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = `400 ${fontSize}px "Noto Naskh Arabic", "Amiri", serif`;
    const lines = wrapTextLines(ctx, scene.text, maxW);
    const lineH = fontSize * 1.72;
    const totalTextH = lines.length * lineH;
    const startY = height * 0.51 - totalTextH / 2 + lineH * 0.35;
    const lineFadeDur = hasVoice
      ? Math.max(0.26, Math.min(0.65, (totalRevealWindow / Math.max(1, lines.length)) * 1.15))
      : 0.85;

    lines.forEach((line, lineIdx) => {
      const lineDelay =
        revealStart +
        (lineIdx / Math.max(1, lines.length)) * totalRevealWindow * (hasVoice ? 0.85 : 0.65);
      const lineProgress = easeOutCubic((localTime - lineDelay) / lineFadeDur);
      const lineY = startY + lineIdx * lineH + (1 - lineProgress) * (fontSize * 0.25);

      ctx.globalAlpha = alpha * lineProgress;
      ctx.fillStyle = theme.textPrimary;
      ctx.fillText(line, centerX, lineY);
    });
  } else {
    // LTR editorial word-by-word kinetic reveal synced to spoken narration span
    ctx.font = `400 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
    const lines = wrapTextLines(ctx, scene.text, maxW);
    const lineH = fontSize * 1.48;
    const totalTextH = lines.length * lineH;
    const startY = height * 0.51 - totalTextH / 2 + lineH * 0.35;

    const allWords = lines.flatMap((line) => line.split(' '));
    const totalWords = Math.max(1, allWords.length);
    const wordFadeDur = hasVoice
      ? Math.max(0.2, Math.min(0.45, (totalRevealWindow / Math.max(2, totalWords)) * 2.1))
      : 0.65;

    let runningWordIdx = 0;
    ctx.textAlign = 'left';

    lines.forEach((line, lineIdx) => {
      const lineWords = line.split(' ');
      const lineWidth = ctx.measureText(line).width;
      let cursorX = centerX - lineWidth / 2;
      const baseY = startY + lineIdx * lineH;

      lineWords.forEach((word) => {
        const wordDelay =
          revealStart +
          (runningWordIdx / totalWords) * totalRevealWindow * (hasVoice ? 0.88 : 0.72);
        const wordProgress = easeOutCubic((localTime - wordDelay) / wordFadeDur);
        const wordY = baseY + (1 - wordProgress) * (fontSize * 0.24);

        ctx.globalAlpha = alpha * wordProgress;
        ctx.fillStyle = theme.textPrimary;
        ctx.fillText(word, cursorX, wordY);

        cursorX += ctx.measureText(`${word} `).width;
        runningWordIdx++;
      });
    });
  }

  ctx.restore();
}

function drawEpilogueScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneBeat,
  localTime: number,
  alpha: number,
  theme: ThemePalette
): void {
  const isVertical = height > width;
  const baseUnit = Math.min(width, height);
  const centerX = width / 2;
  const centerY = height / 2;

  const reveal = easeOutCubic(localTime / 1.4);
  const subReveal = easeOutCubic((localTime - 0.4) / 1.3);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const mainSize = Math.round(baseUnit * (isVertical ? 0.048 : 0.048));
  ctx.globalAlpha = alpha * reveal;
  ctx.font = `italic 500 ${mainSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = theme.textPrimary;
  ctx.fillText(scene.text, centerX, centerY - baseUnit * 0.02 + (1 - reveal) * 14);

  if (scene.subtext) {
    const subSize = Math.round(baseUnit * (isVertical ? 0.022 : 0.02));
    ctx.globalAlpha = alpha * subReveal * 0.85;
    ctx.font = `500 ${subSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(scene.subtext, centerX, centerY + baseUnit * 0.05);
  }

  ctx.restore();
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  totalDurationSec: number,
  scenes: SceneBeat[],
  settings: VideoSettings,
  backdropImg: HTMLImageElement | null
): SceneBeat | null {
  const theme = THEMES.find((t) => t.id === settings.theme) ?? THEMES[0];
  const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSec));

  const activeScene =
    scenes.find(
      (s) => clampedTime >= s.startSec && clampedTime < s.endSec
    ) ?? scenes[scenes.length - 1] ?? null;

  // 1. Backdrop & Scrim
  drawBackdrop(
    ctx,
    width,
    height,
    clampedTime,
    totalDurationSec,
    settings,
    theme,
    backdropImg,
    activeScene?.index ?? 0
  );

  // 2. Sacred geometry ornament
  if (settings.showGeometry) {
    const isFocal =
      activeScene?.kind === 'prologue' ||
      activeScene?.kind === 'ayah' ||
      activeScene?.kind === 'epilogue';
    const targetOpacity = isFocal ? 0.85 : 0.28;
    const radius = Math.min(width, height) * (isFocal ? 0.31 : 0.38);
    drawSacredStarLattice(
      ctx,
      width / 2,
      height / 2,
      radius,
      clampedTime * 0.035,
      theme.geometryColor,
      targetOpacity
    );
  }

  // 3. Drifting atmospheric motes
  if (settings.showParticles) {
    drawParticles(ctx, width, height, clampedTime, theme.particleColor);
  }

  // 4. Editorial framing hairline
  drawEditorialFrame(ctx, width, height, theme);

  // 5. Render active scene with smooth cross-dissolve envelope
  if (activeScene) {
    const localTime = clampedTime - activeScene.startSec;
    const hasVoice =
      typeof activeScene.voiceDurationSec === 'number' &&
      activeScene.voiceDurationSec > 0.2;
    const fadeInDur = hasVoice
      ? Math.min(0.42, activeScene.durationSec * 0.16)
      : Math.min(1.0, activeScene.durationSec * 0.25);
    const fadeOutDur = hasVoice
      ? Math.min(0.36, activeScene.durationSec * 0.14)
      : Math.min(0.85, activeScene.durationSec * 0.22);

    const fadeIn = easeInOutSine(localTime / fadeInDur);
    const fadeOut = easeInOutSine(
      (activeScene.durationSec - localTime) / fadeOutDur
    );
    const sceneAlpha = clamp01(Math.min(fadeIn, fadeOut));

    if (activeScene.kind === 'prologue') {
      drawPrologueScene(ctx, width, height, activeScene, localTime, sceneAlpha, theme);
    } else if (activeScene.kind === 'ayah') {
      drawAyahScene(ctx, width, height, activeScene, localTime, sceneAlpha, theme);
    } else if (activeScene.kind === 'reflection') {
      drawReflectionScene(ctx, width, height, activeScene, localTime, sceneAlpha, theme);
    } else {
      drawEpilogueScene(ctx, width, height, activeScene, localTime, sceneAlpha, theme);
    }
  }

  return activeScene;
}
