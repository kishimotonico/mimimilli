export const FILE_SYSTEM_QUERY_KEYS = {
  all: () => ["fs"] as const,
  directories: () => ["fs", "directory"] as const,
  directory: (path: string) => ["fs", "directory", path] as const,
  text: (path: string) => ["fs", "text", path] as const,
} as const;
