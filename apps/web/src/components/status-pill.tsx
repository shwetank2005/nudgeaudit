import { Badge } from "@/components/ui/badge";

export type Status = "fix" | "review" | "pass" | "not_checked";

const MAP = { fix: ["fix", "Fix now"], review: ["review", "Review"], pass: ["pass", "Passed"], not_checked: ["na", "Not checked"] } as const;

export function StatusPill({ status }: { status: Status }) {
  const [variant, label] = MAP[status];
  return <Badge variant={variant}>{label}</Badge>;
}
