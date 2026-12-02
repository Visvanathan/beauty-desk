import { formatINR, toNumber } from "@/lib/money";

type Amount = Parameters<typeof toNumber>[0];

export const PAY_TYPES = {
  SALARY: { label: "Monthly salary", format: (a: Amount) => `${formatINR(a)} / month` },
  PER_SESSION: { label: "Per class", format: (a: Amount) => `${formatINR(a)} / class` },
  PER_HOUR: { label: "Per hour", format: (a: Amount) => `${formatINR(a)} / hour` },
  PER_BATCH: { label: "Per batch", format: (a: Amount) => `${formatINR(a)} / batch` },
  PERCENT: { label: "% of batch fees", format: (a: Amount) => `${toNumber(a)}% of fees` },
} as const;
