/* FLOWSTATE Chrome Extension — Web-to-Extension Focus Blocker Sync Bridge */
(function () {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'flowstate-web' || data.type !== 'FLOWSTATE_FOCUS_SYNC') {
      return;
    }
    try {
      chrome.runtime.sendMessage({
        type: 'WEB_FOCUS_SYNC',
        isRunning: Boolean(data.isRunning),
        mode: String(data.mode || 'pomodoro'),
        remainingSec: Number(data.remainingSec) || 0,
        subject: String(data.subject || ''),
        strictMode: Boolean(data.strictMode),
      });
    } catch {
      // Extension context may be invalidated during reload
    }
  });
})();
