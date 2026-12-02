"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { toNumber } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";
import { todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { FeeError, openInstalments, paymentLinkFor } from "./service";
import { instalmentBalance, round2 } from "./rules";

export type PayState = { error?: string } | undefined;

/** The portal's Pay now: a Razorpay link for one instalment (or everything due now), then off to Razorpay. */
export async function payNow(_s: PayState, fd: FormData): Promise<PayState> {
  const session = await readSession("STUDENT");
  if (!session?.studentId) redirect("/login");
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, status: true } });
  if (!student || isBlockedStatus(student.status)) redirect("/login");
  if (!(await rateLimit(`paynow:${student.id}`, 6, 600)).ok) return { error: "Too many tries. Wait a few minutes and try again." };

  const open = await openInstalments(db, student.id);
  const target = String(fd.get("instalment") ?? "");
  const today = todayIso((await getSettings()).timezone);
  const chosen = target === "due" ? open.filter((i) => i.dueDate.toISOString().slice(0, 10) <= today) : open.filter((i) => String(i.id) === target);
  const balance = (i: (typeof open)[number]) => instalmentBalance({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived });
  const amount = round2(chosen.reduce((a, i) => a + balance(i), 0));
  if (!chosen.length || amount <= 0) return { error: "Nothing to pay here." };

  let url: string | null = null;
  try {
    const link = await paymentLinkFor({ studentId: student.id, amount, instalmentIds: chosen.map((i) => i.id), createdById: null, description: chosen.length === 1 ? `${chosen[0].feePlan.enrolment.course.name}: ${chosen[0].label}` : "Course fees due" });
    url = link.shortUrl;
  } catch (e) {
    if (e instanceof FeeError) return { error: e.message };
    throw e;
  }
  if (!url) return { error: "The payment page couldn't be opened. Try again." };
  redirect(url);
}
