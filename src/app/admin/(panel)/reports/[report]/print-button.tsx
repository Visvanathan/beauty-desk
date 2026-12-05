"use client";

import { PrinterIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";

/** Print the report, or save it as PDF from the print dialog. */
export function PrintButton() {
  return (
    <Button type="button" variant="secondary" icon={PrinterIcon} onClick={() => window.print()}>
      Print / PDF
    </Button>
  );
}
