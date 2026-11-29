import { uuidV7Schema } from "@novel-brain/contracts";

export function isWorkId(value: string): boolean {
  return uuidV7Schema.safeParse(value).success;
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
