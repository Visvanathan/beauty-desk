import { redirect } from "next/navigation";
import { requireStaff } from "@/modules/team/access";

export default async function ReportsHome() {
  await requireStaff("reports.view");
  redirect("/admin/reports/revenue");
}
