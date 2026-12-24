import { StampBadge } from "@/components/ui/Card";

type Tone = "marigold" | "workshop" | "ink" | "clay";

const TONES: Record<string, Tone> = {
  PENDING: "marigold",
  REQUESTED: "marigold",
  APPROVED: "workshop",
  SCHEDULED: "workshop",
  COMPLETED: "ink",
  REJECTED: "clay",
  SUSPENDED: "clay",
  CANCELLED: "clay",
};

const LABELS: Record<string, string> = {
  REQUESTED: "Awaiting confirmation",
  SCHEDULED: "Confirmed",
};

/** One badge for every status string used by sessions, mentor profiles and resources. */
export default function StatusBadge({ status }: { status: string }) {
  const label = LABELS[status] ?? status.charAt(0) + status.slice(1).toLowerCase();
  return <StampBadge tone={TONES[status] ?? "ink"}>{label}</StampBadge>;
}
