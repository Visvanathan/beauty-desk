import type { BadgeTone } from "@/components/ui";

type Status = "PLANNED" | "OPEN" | "RUNNING" | "COMPLETED" | "CANCELLED";

export const BATCH_STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  PLANNED: { label: "Planned", tone: "gray" },
  OPEN: { label: "Open", tone: "blue" },
  RUNNING: { label: "Running", tone: "green" },
  COMPLETED: { label: "Completed", tone: "indigo" },
  CANCELLED: { label: "Cancelled", tone: "red" },
};
