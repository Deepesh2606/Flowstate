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

const buildAdaptiveFlipVars = (h, rawS, rawL) => {
  // Keep flip cards rich, refined, and opaque so digits always have AAA contrast and zero mid-flip ghosting
  const isNeutral = rawS < 10;
  const s = isNeutral ? 12 : Math.max(24, Math.min(54, rawS * 0.85));
  const isVeryLight = rawL > 72 && rawS < 28;

  if (isVeryLight) {
    const swatch = hslToHex(h, Math.min(28, s), 86);
    return {
      swatch,
      hue: Math.round(h),
      topHex: hslToHex(h, Math.min(24, s), 94),
      botHex: hslToHex(h, Math.min(26, s), 86),
      digitHex: '#12151a',
      seamHex: hslToHex(h, Math.min(20, s), 68),
      vars: {
        '--fc-card-bg': hslToHex(h, Math.min(22, s), 84),
        '--fc-card-border': 'rgba(255, 255, 255, 0.72)',
        '--fc-top-bg': `linear-gradient(180deg, ${hslToHex(h, Math.min(22, s), 96)} 0%, ${hslToHex(h, Math.min(24, s), 91)} 100%)`,
        '--fc-bot-bg': `linear-gradient(180deg, ${hslToHex(h, Math.min(26, s), 88)} 0%, ${hslToHex(h, Math.min(28, s), 82)} 100%)`,
        '--fc-digit-color': '#14171c',
        '--fc-digit-shadow': '0 1px 0 rgba(255, 255, 255, 0.45)',
        '--fc-seam-bg': hslToHex(h, Math.min(22, s), 66),
        '--fc-seam-hi': 'rgba(255, 255, 255, 0.65)',
        '--fc-hinge-bg': `linear-gradient(180deg, ${hslToHex(h, Math.min(20, s), 76)} 0%, ${hslToHex(h, Math.min(18, s), 58)} 55%, ${hslToHex(h, Math.min(18, s), 44)} 100%)`,
        '--fc-hinge-border': hslToHex(h, Math.min(18, s), 48),
        '--fc-corner-color': 'rgba(18, 22, 28, 0.62)',
        '--fc-dot-color': `hsla(${Math.round(h)}, ${Math.round(Math.min(26, s))}%, 90%, 0.72)`,
        '--fc-stack-edge': 'rgba(18, 22, 28, 0.16)',
        '--fc-shade-strength': '0.24',
      },
    };
  }

  const hue = Math.round(h);
  const sat = Math.round(s);
  const swatch = hslToHex(hue, Math.min(62, sat + 12), 42);

  return {
    swatch,
    hue,
    topHex: hslToHex(hue, sat, 18),
    botHex: hslToHex(hue, sat, 12),
    digitHex: hslToHex(hue, Math.min(22, Math.round(sat * 0.4)), 96),
    seamHex: hslToHex(hue, sat, 6),
    vars: {
      '--fc-card-bg': hslToHex(hue, sat, 10),
      '--fc-card-border': `hsla(${hue}, ${Math.min(60, sat + 14)}%, 68%, 0.24)`,
      '--fc-top-bg': `linear-gradient(180deg, ${hslToHex(hue, sat, 21)} 0%, ${hslToHex(hue, sat, 15)} 100%)`,
      '--fc-bot-bg': `linear-gradient(180deg, ${hslToHex(hue, sat, 13)} 0%, ${hslToHex(hue, sat, 9)} 100%)`,
      '--fc-digit-color': hslToHex(hue, Math.min(20, Math.round(sat * 0.35)), 97),
      '--fc-digit-shadow': '0 2px 12px rgba(0, 0, 0, 0.45)',
      '--fc-seam-bg': hslToHex(hue, sat, 5),
      '--fc-seam-hi': `hsla(${hue}, ${Math.min(55, sat + 12)}%, 78%, 0.14)`,
      '--fc-hinge-bg': `linear-gradient(180deg, ${hslToHex(hue, Math.max(18, sat - 4), 38)} 0%, ${hslToHex(hue, sat, 20)} 55%, ${hslToHex(hue, sat, 10)} 100%)`,
      '--fc-hinge-border': hslToHex(hue, sat, 6),
      '--fc-corner-color': `hsla(${hue}, ${Math.min(48, sat + 10)}%, 84%, 0.72)`,
      '--fc-dot-color': `hsla(${hue}, ${Math.min(52, sat + 14)}%, 78%, 0.58)`,
      '--fc-stack-edge': `hsla(${hue}, ${Math.min(50, sat + 10)}%, 62%, 0.16)`,
      '--fc-shade-strength': '0.52',
    },
  };
};

const DEFAULT_ADAPTIVE_PALETTE = buildAdaptiveFlipVars(146, 36, 22);

/**
 * Extracts a harmonious dominant accent color from the active wallpaper image
 * and builds opaque, high-contrast CSS custom properties for the flip clock.
 */
export const getWallpaperPalette = (imageUrl) => {
  if (!imageUrl || isVideoUrl(imageUrl)) {
    return Promise.resolve(DEFAULT_ADAPTIVE_PALETTE);
  }

  if (paletteCache.has(imageUrl)) {
    return Promise.resolve(paletteCache.get(imageUrl));
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let resolved = false;
    const safeResolve = (res) => {
      if (!resolved) {
        resolved = true;
        paletteCache.set(imageUrl, res);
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

        // Bucket pixels across 18 hue bins (20 deg each), weighting chromatic midtones higher
        const bins = Array.from({ length: 18 }, () => ({ weight: 0, sin: 0, cos: 0, sSum: 0, lSum: 0, n: 0 }));
        let totalLSum = 0;
        let totalSSum = 0;
        let totalCount = 0;

        for (let i = 0; i < data.length; i += 16) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const { h: hue, s, l } = rgbToHsl(r, g, b);

          totalLSum += l;
          totalSSum += s;
          totalCount += 1;

          // Ignore near-black and near-white noise when picking dominant hue
          if (l < 7 || l > 93) continue;

          const binIdx = Math.min(17, Math.floor(hue / 20));
          const midtoneWeight = 1 - Math.abs(l - 48) / 52;
          const chromaWeight = Math.pow(Math.max(0.08, s / 100), 1.35);
          const weight = Math.max(0.05, chromaWeight * (0.45 + 0.55 * Math.max(0, midtoneWeight)));

          const rad = (hue * Math.PI) / 180;
          bins[binIdx].weight += weight;
          bins[binIdx].sin += Math.sin(rad) * weight;
          bins[binIdx].cos += Math.cos(rad) * weight;
          bins[binIdx].sSum += s * weight;
          bins[binIdx].lSum += l * weight;
          bins[binIdx].n += 1;
        }

        const avgL = totalCount > 0 ? totalLSum / totalCount : 24;
        const avgS = totalCount > 0 ? totalSSum / totalCount : 20;

        let bestBin = bins[0];
        for (const bin of bins) {
          if (bin.weight > bestBin.weight) bestBin = bin;
        }

        if (!bestBin || bestBin.weight <= 0.1 || bestBin.n === 0) {
          safeResolve(buildAdaptiveFlipVars(218, avgS, avgL));
          return;
        }

        const dominantHue = ((Math.atan2(bestBin.sin, bestBin.cos) * 180) / Math.PI + 360) % 360;
        const dominantSat = bestBin.sSum / bestBin.weight;
        const dominantL = bestBin.lSum / bestBin.weight;

        // Blend lightness slightly with overall wallpaper brightness
        const blendedL = dominantL * 0.45 + avgL * 0.55;
        safeResolve(buildAdaptiveFlipVars(dominantHue, Math.max(dominantSat, avgS * 0.85), blendedL));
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


