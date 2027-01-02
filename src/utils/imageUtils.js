/**
 * Checks if a given wallpaper URL is a video file.
 * Supports MP4, WebM, MOV, OGG, and Cloudinary video URLs.
 */
export const isVideoUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  return (
    url.match(/\.(mp4|webm|mov|ogg)(\?.*)?$/i) !== null ||
    url.includes('/video/upload/') ||
    url.includes('resource_type=video') ||
    url.startsWith('data:video/')
  );
};

/**
 * Checks whether a single Cloudinary path segment is an existing transformation list
 * (e.g. "f_auto,q_auto:good,w_1600,c_limit") rather than a version ("v1712345678")
 * or a folder name (e.g. "flowstate" or "samples").
 */
const isCloudinaryTransformSegment = (segment) => {
  if (!segment) return false;
  // Version segment like v1712345678 is never a transformation
  if (/^v\d+$/.test(segment)) return false;
  // Cloudinary transformation tokens follow <1-3 lowercase letters>_<value> separated by commas
  const tokens = segment.split(',');
  return tokens.length > 0 && tokens.every((tok) => /^[a-z]{1,3}_[^/]+$/.test(tok));
};

/**
 * Safely injects or replaces Cloudinary transformation segment(s) right after /upload/
 * without stripping version segments (v12345) or folder names (flowstate/wallpapers/...).
 */
export const applyCloudinaryTransform = (url, transformStr, { replaceExisting = false } = {}) => {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('cloudinary.com') || !url.includes('/upload/')) return url;

  const uploadMarker = '/upload/';
  const uploadIdx = url.indexOf(uploadMarker);
  const prefix = url.slice(0, uploadIdx + uploadMarker.length);
  const rest = url.slice(uploadIdx + uploadMarker.length);
  const segments = rest.split('/');

  if (segments.length <= 1) {
    return `${prefix}${transformStr}/${rest}`;
  }

  let firstNonTransformIdx = 0;
  while (
    firstNonTransformIdx < segments.length - 1 &&
    isCloudinaryTransformSegment(segments[firstNonTransformIdx])
  ) {
    firstNonTransformIdx += 1;
  }

  if (firstNonTransformIdx > 0) {
    if (!replaceExisting) {
      return url;
    }
    return `${prefix}${transformStr}/${segments.slice(firstNonTransformIdx).join('/')}`;
  }

  // First segment is a version (v12345) or folder (flowstate) — preserve it intact!
  return `${prefix}${transformStr}/${rest}`;
};

/**
 * Optimizes a wallpaper URL for fast loading and low bandwidth.
 * Safely injects Cloudinary f_auto,q_auto transformations without corrupting folder paths.
 */
export const getOptimizedWallpaperUrl = (url) => {
  if (!url || typeof url !== 'string') return url;
  if (url === '/defaultpreset.png') return '/defaultpreset.jpg';

  if (url.includes('cloudinary.com') && url.includes('/upload/')) {
    if (isVideoUrl(url)) {
      if (url.includes('f_auto') || url.includes('q_auto')) return url;
      return applyCloudinaryTransform(url, 'f_auto,q_auto', { replaceExisting: false });
    }
    if (url.includes('f_auto')) return url;
    return applyCloudinaryTransform(url, 'f_auto,q_auto:good,w_1920,c_limit', { replaceExisting: false });
  }
  return url;
};

/**
 * Builds a lightweight 400px thumbnail URL for Cloudinary images and videos
 * while strictly preserving version and folder path segments.
 */
export const getCloudinaryThumbnailUrl = (url, width = 400) => {
  if (!url || typeof url !== 'string') return '/defaultpreset.jpg';
  if (url === '/defaultpreset.png') return '/defaultpreset.jpg';
  if (!url.includes('cloudinary.com') || !url.includes('/upload/')) return url;

  const isVid = isVideoUrl(url);
  let targetUrl = url;
  if (isVid) {
    // Request a first-frame JPEG poster from Cloudinary video delivery (omit g_auto which can 400 on video)
    targetUrl = targetUrl.replace(/\.(mp4|webm|mov|ogg)(\?.*)?$/i, '.jpg$2');
    if (!/\.(jpg|jpeg|png|webp)(\?.*)?$/i.test(targetUrl)) {
      targetUrl = `${targetUrl}.jpg`;
    }
  }

  const transform = isVid
    ? `so_0,f_auto,q_auto:eco,w_${width},c_fill`
    : `f_auto,q_auto:eco,w_${width},c_fill,g_auto`;

  return applyCloudinaryTransform(targetUrl, transform, { replaceExisting: true });
};



const contrastCache = new Map();

/**
 * Analyzes wallpaper luminance and color distribution, specifically weighting the center region
 * where the clock sits, to calculate optimal contrast color and shadows.
 * Results are cached in-memory for instant 0ms retrieval on subsequent setting changes.
 *
 * @param {string} imageUrl - The URL of the wallpaper image.
 * @returns {Promise<{ color: string, shadow: string, isLight: boolean, brightness: number }>}
 */
export const getWallpaperContrast = (imageUrl) => {
  if (!imageUrl || isVideoUrl(imageUrl)) {
    return Promise.resolve({
      color: '#ffffff',
      shadow: '0 2px 14px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 0, 0, 0.4)',
      isLight: false,
      brightness: 40,
    });
  }

  if (contrastCache.has(imageUrl)) {
    return Promise.resolve(contrastCache.get(imageUrl));
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let resolved = false;
    const safeResolve = (res) => {
      if (!resolved) {
        resolved = true;
        contrastCache.set(imageUrl, res);
        resolve(res);
      }
    };

    // Safety timeout in case image loading hangs
    const timeoutId = setTimeout(() => {
      safeResolve({
        color: '#ffffff',
        shadow: '0 2px 14px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 0, 0, 0.4)',
        isLight: false,
        brightness: 40,
      });
    }, 3500);

    img.onload = () => {
      clearTimeout(timeoutId);
      try {
        const canvas = document.createElement('canvas');
        const w = 120;
        const h = 80;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // Clock sits in the center/upper-center region of viewport
        const xMin = Math.floor(w * 0.15);
        const xMax = Math.floor(w * 0.85);
        const yMin = Math.floor(h * 0.20);
        const yMax = Math.floor(h * 0.75);

        let centerLumaSum = 0;
        let centerCount = 0;
        let totalLumaSum = 0;
        let totalCount = 0;

        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            // ITU-R BT.709 perceived luminance
            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

            totalLumaSum += luma;
            totalCount++;

            if (x >= xMin && x <= xMax && y >= yMin && y <= yMax) {
              centerLumaSum += luma;
              centerCount++;
            }
          }
        }

        const centerAvgLuma = centerCount > 0 ? centerLumaSum / centerCount : 128;
        const totalAvgLuma = totalCount > 0 ? totalLumaSum / totalCount : 128;

        // Weight center clock area 75%, overall image 25%
        // Account for the 45% dark scrim overlay so mid-tone scenic wallpapers keep crisp white text
        const weightedLuma = centerAvgLuma * 0.75 + totalAvgLuma * 0.25;
        const isLight = weightedLuma > 190;

        let color, shadow;
        if (isLight) {
          // Deep obsidian clock for light backgrounds with clean ambient glow
          color = '#0a0f1d';
          shadow = '0 2px 10px rgba(255, 255, 255, 0.4), 0 0 20px rgba(255, 255, 255, 0.2)';
        } else {
          // Pure crisp white clock with deep drop shadow for dark backgrounds
          color = '#ffffff';
          shadow = '0 2px 14px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 0, 0, 0.4)';
        }

        safeResolve({
          color,
          shadow,
          isLight,
          brightness: Math.round(weightedLuma),
        });
      } catch (e) {
        console.warn('Canvas pixel analysis unavailable, using default contrast fallback:', e);
        safeResolve({
          color: '#ffffff',
          shadow: '0 2px 14px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 0, 0, 0.4)',
          isLight: false,
          brightness: 40,
        });
      }
    };

    img.onerror = () => {
      clearTimeout(timeoutId);
      safeResolve({
        color: '#ffffff',
        shadow: '0 2px 14px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 0, 0, 0.4)',
        isLight: false,
        brightness: 40,
      });
    };

    // To prevent browser cache CORS issues (where background-image cached without CORS headers blocks canvas),
    // append a lightweight mode parameter if external HTTP URL
    if (imageUrl.startsWith('data:') || imageUrl.startsWith('blob:')) {
      img.src = imageUrl;
    } else {
      const sep = imageUrl.includes('?') ? '&' : '?';
      img.src = `${imageUrl}${sep}cors_mode=1`;
    }
  });
};

/**
 * Backward-compatible helper for average wallpaper brightness
 */
export const getBrightness = async (imageUrl) => {
  const result = await getWallpaperContrast(imageUrl);
  return result ? result.brightness : null;
};

const paletteCache = new Map();

const rgbToHsl = (r, g, b) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s: s * 100, l: l * 100 };
};

const hslToHex = (h, s, l) => {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => {
    const k = (n + hue / 30) % 12;
    const color = lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

const buildAdaptiveFlipVars = (h, rawS, rawL, centerLum = null) => {
  // Sampled wallpaper backdrop → muted, harmonious frosted tint (never a harsh saturated slab)
  const hue = ((Math.round(h) % 360) + 360) % 360;
  const effectiveLum = centerLum !== null ? centerLum : (rawL / 100) * 255;
  const isLightScene = effectiveLum > 152 || (rawL > 62 && rawS < 32);

  if (isLightScene) {
    // Luminous frosted alabaster / sky mist that melts naturally into bright wallpapers
    const sat = Math.round(Math.min(20, Math.max(4, rawS * 0.38)));
    const swatch = hslToHex(hue, Math.min(28, sat + 8), 86);
    const topBase = `hsla(${hue}, ${sat}%, 96%, 0.91)`;
    const topLow = `hsla(${hue}, ${sat}%, 91%, 0.94)`;
    const botTop = `hsla(${hue}, ${sat}%, 88%, 0.94)`;
    const botLow = `hsla(${hue}, ${sat}%, 83%, 0.96)`;

    return {
      swatch,
      hue,
      isLight: true,
      topHex: hslToHex(hue, sat, 92),
      botHex: hslToHex(hue, sat, 85),
      digitHex: '#151920',
      seamHex: hslToHex(hue, Math.min(18, sat), 68),
      vars: {
        '--fc-card-bg': `hsla(${hue}, ${sat}%, 92%, 0.42)`,
        '--fc-card-border': 'rgba(255, 255, 255, 0.56)',
        '--fc-top-bg': `linear-gradient(180deg, ${topBase} 0%, ${topLow} 100%)`,
        '--fc-bot-bg': `linear-gradient(180deg, ${botTop} 0%, ${botLow} 100%)`,
        '--fc-digit-color': 'rgba(18, 22, 29, 0.94)',
        '--fc-digit-shadow': '0 1px 0 rgba(255, 255, 255, 0.5)',
        '--fc-seam-bg': `hsla(${hue}, ${Math.min(16, sat)}%, 52%, 0.36)`,
        '--fc-seam-hi': 'rgba(255, 255, 255, 0.58)',
        '--fc-hinge-bg': `linear-gradient(180deg, hsla(${hue}, ${sat}%, 72%, 0.88) 0%, hsla(${hue}, ${sat}%, 56%, 0.92) 55%, hsla(${hue}, ${sat}%, 44%, 0.94) 100%)`,
        '--fc-hinge-border': `hsla(${hue}, ${sat}%, 38%, 0.45)`,
        '--fc-corner-color': 'rgba(18, 22, 29, 0.58)',
        '--fc-dot-color': `hsla(${hue}, ${sat}%, 96%, 0.76)`,
        '--fc-stack-edge': 'rgba(18, 22, 29, 0.12)',
        '--fc-shade-strength': '0.18',
        '--fc-auto-glow': `hsla(${hue}, ${Math.min(28, sat + 6)}%, 28%, 0.18)`,
      },
    };
  }

  // Dark / moody scenes: low-saturation smoked glass tinted gently to the wallpaper's real center atmosphere
  const sat = Math.round(rawS < 8 ? 6 : Math.max(8, Math.min(20, rawS * 0.48)));
  const cardL = Math.max(9, Math.min(17, Math.round(rawL * 0.42 + 7)));
  const swatch = hslToHex(hue, Math.min(36, sat + 12), Math.min(48, cardL + 28));
  const topHigh = `hsla(${hue}, ${sat}%, ${cardL + 8}%, 0.90)`;
  const topLow = `hsla(${hue}, ${sat}%, ${cardL + 3}%, 0.93)`;
  const botHigh = `hsla(${hue}, ${sat}%, ${cardL + 1}%, 0.94)`;
  const botLow = `hsla(${hue}, ${sat}%, ${Math.max(5, cardL - 3)}%, 0.96)`;

  return {
    swatch,
    hue,
    isLight: false,
    topHex: hslToHex(hue, sat, cardL + 5),
    botHex: hslToHex(hue, sat, Math.max(6, cardL - 2)),
    digitHex: hslToHex(hue, Math.min(10, Math.round(sat * 0.4)), 96),
    seamHex: hslToHex(hue, sat, Math.max(4, cardL - 6)),
    vars: {
      '--fc-card-bg': `hsla(${hue}, ${sat}%, ${cardL}%, 0.40)`,
      '--fc-card-border': `hsla(${hue}, ${Math.min(28, sat + 6)}%, 84%, 0.16)`,
      '--fc-top-bg': `linear-gradient(180deg, ${topHigh} 0%, ${topLow} 100%)`,
      '--fc-bot-bg': `linear-gradient(180deg, ${botHigh} 0%, ${botLow} 100%)`,
      '--fc-digit-color': `hsla(${hue}, ${Math.min(12, Math.round(sat * 0.45))}%, 97%, 0.97)`,
      '--fc-digit-shadow': '0 2px 14px rgba(0, 0, 0, 0.36)',
      '--fc-seam-bg': `rgba(4, 6, 9, 0.62)`,
      '--fc-seam-hi': `hsla(${hue}, ${Math.min(24, sat + 6)}%, 88%, 0.10)`,
      '--fc-hinge-bg': `linear-gradient(180deg, hsla(${hue}, ${Math.max(6, sat - 2)}%, 38%, 0.85) 0%, hsla(${hue}, ${sat}%, 18%, 0.90) 55%, hsla(${hue}, ${sat}%, 9%, 0.94) 100%)`,
      '--fc-hinge-border': 'rgba(0, 0, 0, 0.48)',
      '--fc-corner-color': `hsla(${hue}, ${Math.min(18, sat + 4)}%, 90%, 0.64)`,
      '--fc-dot-color': `hsla(${hue}, ${Math.min(22, sat + 6)}%, 88%, 0.56)`,
      '--fc-stack-edge': `hsla(${hue}, ${Math.min(20, sat + 4)}%, 76%, 0.10)`,
      '--fc-shade-strength': '0.44',
      '--fc-auto-glow': `hsla(${hue}, ${Math.min(28, sat + 6)}%, 4%, 0.50)`,
    },
  };
};

const DEFAULT_ADAPTIVE_PALETTE = buildAdaptiveFlipVars(120, 14, 16, 40);

/**
 * Extracts a harmonious, muted frosted palette from the center region of the
 * active wallpaper so flip clock cards blend naturally instead of looking opaque/blocky.
 */
export const getWallpaperPalette = (imageUrl) => {
  if (!imageUrl || isVideoUrl(imageUrl)) {
    return Promise.resolve(DEFAULT_ADAPTIVE_PALETTE);
  }

  const cacheKey = `v2:${imageUrl}`;
  if (paletteCache.has(cacheKey)) {
    return Promise.resolve(paletteCache.get(cacheKey));
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let resolved = false;
    const safeResolve = (res) => {
      if (!resolved) {
        resolved = true;
        paletteCache.set(cacheKey, res);
        resolve(res);
      }
    };

    const timeoutId = setTimeout(() => {
      safeResolve(DEFAULT_ADAPTIVE_PALETTE);
    }, 3500);

    img.onload = () => {
      clearTimeout(timeoutId);
      try {
        const canvas = document.createElement('canvas');
        const w = 64;
        const h = 48;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas 2D context unavailable');

        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;

        // Weighted mean RGB focused on the center band behind the clock cards (blends multi-tone scenes naturally)
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;
        let centerLumSum = 0;
        let centerCount = 0;

        for (let y = 0; y < h; y += 2) {
          const inCenterY = y >= Math.floor(h * 0.14) && y <= Math.floor(h * 0.66);
          for (let x = 0; x < w; x += 2) {
            const inCenterX = x >= Math.floor(w * 0.12) && x <= Math.floor(w * 0.88);
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];

            const pxWeight = inCenterX && inCenterY ? 3.2 : 0.7;
            rSum += r * pxWeight;
            gSum += g * pxWeight;
            bSum += b * pxWeight;
            wSum += pxWeight;

            if (inCenterX && inCenterY) {
              centerLumSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
              centerCount += 1;
            }
          }
        }

        const avgR = wSum > 0 ? rSum / wSum : 30;
        const avgG = wSum > 0 ? gSum / wSum : 36;
        const avgB = wSum > 0 ? bSum / wSum : 34;
        const centerLum = centerCount > 0 ? centerLumSum / centerCount : 42;
        const { h: meanHue, s: meanSat, l: meanL } = rgbToHsl(avgR, avgG, avgB);

        safeResolve(buildAdaptiveFlipVars(meanHue, meanSat, meanL, centerLum));
      } catch {
        safeResolve(DEFAULT_ADAPTIVE_PALETTE);
      }
    };

    img.onerror = () => {
      clearTimeout(timeoutId);
      safeResolve(DEFAULT_ADAPTIVE_PALETTE);
    };

    const isSameOrigin =
      imageUrl.startsWith('/') ||
      imageUrl.startsWith('data:') ||
      imageUrl.startsWith('blob:') ||
      (typeof window !== 'undefined' && imageUrl.startsWith(window.location.origin));

    if (isSameOrigin) {
      img.src = imageUrl;
    } else {
      const sep = imageUrl.includes('?') ? '&' : '?';
      img.src = `${imageUrl}${sep}cors_mode=1`;
    }
  });
};


