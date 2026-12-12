import { useState, useEffect, useCallback } from 'react';

const FULLSCREEN_EVENT = 'flowstate:fullscreenchange';

let fallbackFullscreenActive = false;

export const isNativeFullscreen = () => {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
};

export const getIsFullscreen = () => isNativeFullscreen() || fallbackFullscreenActive;

export const syncFullscreenDom = () => {
  if (typeof document === 'undefined') return false;
  const active = getIsFullscreen();
  if (active) {
    document.documentElement.setAttribute('data-fullscreen', 'true');
    document.body.classList.add('is-fullscreen');
    document.body.classList.add('fullscreen-mode');
  } else {
    document.documentElement.removeAttribute('data-fullscreen');
    document.documentElement.removeAttribute('data-fs-idle');
    document.body.classList.remove('is-fullscreen');
    document.body.classList.remove('fullscreen-mode');
  }
  return active;
};

const notifyFullscreenChange = () => {
  syncFullscreenDom();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FULLSCREEN_EVENT, { detail: { isFullscreen: getIsFullscreen() } }));
  }
};

export const enterFullscreen = async () => {
  if (typeof document === 'undefined') return false;

  const docEl = document.documentElement;
  const req =
    docEl.requestFullscreen ||
    docEl.webkitRequestFullscreen ||
    docEl.mozRequestFullScreen ||
    docEl.msRequestFullscreen;

  if (req) {
    try {
      const result = req.call(docEl);
      if (result && typeof result.then === 'function') {
        await result;
      }
      // Verify native fullscreen actually engaged (some iframes resolve without entering)
      if (isNativeFullscreen()) {
        fallbackFullscreenActive = false;
        notifyFullscreenChange();
        return true;
      }
    } catch {
      // Blocked by iframe permissions policy or unsupported mobile browser — fall through to immersive mode
    }
  }

  // Seamless immersive viewport fullscreen fallback
  fallbackFullscreenActive = true;
  notifyFullscreenChange();
  return true;
};

export const exitFullscreen = async () => {
  if (typeof document === 'undefined') return false;

  fallbackFullscreenActive = false;

  if (isNativeFullscreen()) {
    const exit =
      document.exitFullscreen ||
      document.webkitExitFullscreen ||
      document.mozCancelFullScreen ||
      document.msExitFullscreen;

    if (exit) {
      try {
        const result = exit.call(document);
        if (result && typeof result.then === 'function') {
          await result;
        }
      } catch {
        // Ignore exit errors and still clear attributes
      }
    }
  }

  notifyFullscreenChange();
  return false;
};

export const toggleFullscreen = async () => {
  if (getIsFullscreen()) {
    return exitFullscreen();
  }
  return enterFullscreen();
};

export const useFullscreen = () => {
  const [isFullscreen, setIsFullscreen] = useState(() => getIsFullscreen());

  useEffect(() => {
    const handleSync = () => {
      // If user exited native fullscreen via browser Esc, ensure fallback is also cleared
      if (!isNativeFullscreen() && document.documentElement.getAttribute('data-fullscreen') === 'true' && !fallbackFullscreenActive) {
        syncFullscreenDom();
      }
      const next = syncFullscreenDom();
      setIsFullscreen(next);
    };

    const handleNativeChange = () => {
      if (!isNativeFullscreen()) {
        fallbackFullscreenActive = false;
      }
      const next = syncFullscreenDom();
      setIsFullscreen(next);
      window.dispatchEvent(new CustomEvent(FULLSCREEN_EVENT, { detail: { isFullscreen: next } }));
    };

    document.addEventListener('fullscreenchange', handleNativeChange);
    document.addEventListener('webkitfullscreenchange', handleNativeChange);
    document.addEventListener('mozfullscreenchange', handleNativeChange);
    document.addEventListener('MSFullscreenChange', handleNativeChange);
    window.addEventListener(FULLSCREEN_EVENT, handleSync);

    return () => {
      document.removeEventListener('fullscreenchange', handleNativeChange);
      document.removeEventListener('webkitfullscreenchange', handleNativeChange);
      document.removeEventListener('mozfullscreenchange', handleNativeChange);
      document.removeEventListener('MSFullscreenChange', handleNativeChange);
      window.removeEventListener(FULLSCREEN_EVENT, handleSync);
    };
  }, []);

  const toggle = useCallback(() => {
    toggleFullscreen();
  }, []);

  const exit = useCallback(() => {
    exitFullscreen();
  }, []);

  const enter = useCallback(() => {
    enterFullscreen();
  }, []);

  return { isFullscreen, toggleFullscreen: toggle, enterFullscreen: enter, exitFullscreen: exit };
};
