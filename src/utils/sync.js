// Derive the one connection badge state shown in the app.
// Offline wins over Saving, because nothing can save without internet.
export function deriveSyncStatus(online, pending) {
  if (!online) return 'offline'
  if (Number(pending) > 0) return 'saving'
  return 'online'
}
