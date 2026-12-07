const readRuntimeTimeZone = (): string | undefined =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;

function usable(name: string | undefined): name is string {
  if (!name) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** 日の区切りに使うタイムゾーン。空・ICU が知らない名前なら UTC にして警告を1回出す（止めない） */
export function resolveServerTimeZone(
  warn: (message: string) => void,
  read: () => string | undefined = readRuntimeTimeZone,
): string {
  const name = read();
  if (usable(name)) return name;
  warn(`タイムゾーンを判別できないため UTC を日の区切りにします: ${JSON.stringify(name ?? null)}`);
  return "UTC";
}
