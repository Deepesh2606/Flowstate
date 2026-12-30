export const BUDDY_HANDLE_KEY = 'flowstate_buddy_handle';

export const normalizeBuddyHandle = (raw) =>
  String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);

export const getOrCreateBuddyHandle = (displayName) => {
  try {
    const existing = normalizeBuddyHandle(localStorage.getItem(BUDDY_HANDLE_KEY));
    if (existing) return existing;
    const prefix =
      String(displayName || 'SCHOLAR')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 7) || 'SCHOLAR';
    const generated = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    localStorage.setItem(BUDDY_HANDLE_KEY, generated);
    return generated;
  } catch {
    return `SCHOLAR-${Math.floor(1000 + Math.random() * 9000)}`;
  }
};
