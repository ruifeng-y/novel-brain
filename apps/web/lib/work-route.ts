const WORK_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function isWorkId(value: string): boolean {
  return WORK_ID_PATTERN.test(value);
}

export function parseWorkRoute(pathname: string): {
  workId?: string;
  section?: string;
} {
  const match = /^\/workspace\/([^/]+)\/([^/]+)/u.exec(pathname);
  const workId = match?.[1];
  const section = match?.[2];
  if (!workId || !section || !isWorkId(workId)) {
    return {};
  }
  return { workId, section };
}
