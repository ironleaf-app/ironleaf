// What keeps a key safe on this computer, in plain words for each operating system (3.1 polish 3, 10 Dec 2026).
// Ironleaf seals keys with the operating system's own protected store (src/main/os-protect.ts): Windows' per-account
// protection, the macOS Keychain, or the desktop's keyring on Linux (GNOME Keyring or KDE Wallet). The words people
// read say which one, so a Linux or Mac user is never told Windows looks after their key.

export type KeyPlatform = 'windows' | 'macos' | 'linux';

/** Node's or Electron's platform name ('win32', 'darwin', 'linux', …) as one of the three. Anything else reads as Linux. */
export function keyPlatform(platform: string | undefined): KeyPlatform {
  return platform === 'win32' ? 'windows' : platform === 'darwin' ? 'macos' : 'linux';
}

/** Who holds the key: "Windows", "the macOS Keychain", "your desktop’s keyring". */
export function keyKeeper(platform: string | undefined): string {
  const p = keyPlatform(platform);
  return p === 'windows' ? 'Windows' : p === 'macos' ? 'the macOS Keychain' : 'your desktop’s keyring';
}

/** The tail of "…encrypted, with the key …": protected by Windows for your Windows account, and so on. */
export function keyProtectedWords(platform: string | undefined, opts: { account?: boolean } = {}): string {
  const p = keyPlatform(platform);
  if (p === 'windows') return opts.account ? 'protected by Windows for your Windows account' : 'protected by Windows';
  if (p === 'macos') return opts.account ? 'kept in the macOS Keychain for your Mac account' : 'kept in the macOS Keychain';
  return opts.account ? 'kept in your desktop’s keyring for your account' : 'kept in your desktop’s keyring';
}

/** Why nothing can be sealed now: the store is missing or locked. */
export function keyStoreMissingWords(platform: string | undefined): string {
  const p = keyPlatform(platform);
  if (p === 'windows') return 'Windows’ protected store isn’t available';
  if (p === 'macos') return 'the macOS Keychain isn’t available';
  return 'no desktop keyring is unlocked';
}

/** Words that name Windows as the key's keeper, rewritten for this platform (for fixed lines kept in shared data). */
export function keyWordsFor(text: string, platform: string | undefined): string {
  if (keyPlatform(platform) === 'windows') return text;
  return text
    .replace(/protected by Windows for your Windows account/g, keyProtectedWords(platform, { account: true }))
    .replace(/protected by Windows/g, keyProtectedWords(platform))
    .replace(/encrypted by Windows/g, `encrypted by ${keyKeeper(platform)}`);
}
