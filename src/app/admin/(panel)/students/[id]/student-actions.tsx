"use client";

import { useState } from "react";
import { ArrowPathIcon, ArrowsRightLeftIcon, ArrowUpTrayIcon, CheckBadgeIcon, IdentificationIcon, PowerIcon, QrCodeIcon, TrashIcon } from "@heroicons/react/24/outline";
import { ActionModal } from "@/components/admin/action-modal";
import { Field, Input, Select, Textarea } from "@/components/ui";
import {
  changeStudentStatus,
  reissueIdCard,
  reissueWelcome,
  setDocumentStatus,
  signOutStudentEverywhere,
  transferBatch,
  updateIdentity,
  uploadDocument,
} from "@/modules/students/actions";
import { ID_PROOF_TYPES, STATUS_ACTION_LABELS, STATUS_MOVES, type StudentStatusKey } from "@/modules/students/rules";

const fileClass = "block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-semibold";

export function StatusAction({ studentId, status, today }: { studentId: number; status: StudentStatusKey; today: string }) {
  const moves = STATUS_MOVES[status];
  const [to, setTo] = useState<StudentStatusKey>(moves[0]);
  return (
    <ActionModal
      label="Change status"
      icon={<ArrowPathIcon />}
      title="Change the student's status"
      description="Putting on hold pauses their courses; dropping releases their seats. Both sign the student out of the portal."
      submitLabel="Change status"
      action={changeStudentStatus.bind(null, studentId)}
    >
      <div className="space-y-4">
        <Field label="New status" htmlFor="status">
          <Select id="status" name="status" value={to} onChange={(e) => setTo(e.target.value as StudentStatusKey)}>
            {moves.map((m) => (
              <option key={m} value={m}>{STATUS_ACTION_LABELS[m]}</option>
            ))}
          </Select>
        </Field>
        {to === "ON_HOLD" && (
          <Field label="Coming back on" htmlFor="holdUntil" required>
            <Input id="holdUntil" name="holdUntil" type="date" min={today} required />
          </Field>
        )}
        <Field label={to === "DROPPED" || to === "ON_HOLD" ? "Reason" : "Note (optional)"} htmlFor="reason" required={to === "DROPPED" || to === "ON_HOLD"}>
          <Textarea id="reason" name="reason" rows={2} required={to === "DROPPED" || to === "ON_HOLD"} placeholder={to === "DROPPED" ? "e.g. Moved to another city" : to === "ON_HOLD" ? "e.g. Wedding in the family" : undefined} />
        </Field>
      </div>
    </ActionModal>
  );
}

export function TransferAction({ enrolmentId, batches }: { enrolmentId: number; batches: { id: number; name: string; seatsLeft: number }[] }) {
  return (
    <ActionModal
      label="Change batch"
      icon={<ArrowsRightLeftIcon />}
      title="Move to another batch"
      description="Same course, another batch. Classes from now on follow the new batch; the fee stays the same."
      submitLabel="Move"
      action={transferBatch.bind(null, enrolmentId)}
      disabledText={batches.length ? undefined : "There's no other open batch of this course. Add one in Batches first."}
    >
      <div className="space-y-4">
        <Field label="New batch" htmlFor="batchId" required>
          <Select id="batchId" name="batchId" required defaultValue="">
            <option value="" disabled>Choose a batch</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id} disabled={b.seatsLeft <= 0}>
                {b.name} · {b.seatsLeft > 0 ? `${b.seatsLeft} seats left` : "full"}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason (optional)" htmlFor="reason">
          <Textarea id="reason" name="reason" rows={2} placeholder="e.g. Asked for weekend timing" />
        </Field>
      </div>
    </ActionModal>
  );
}

export function UploadDocumentAction({ studentId, kind, label = "Upload" }: { studentId: number; kind?: string; label?: string }) {
  return (
    <ActionModal
      label={label}
      icon={<ArrowUpTrayIcon />}
      iconOnly={!!kind}
      title={kind ? `Upload: ${kind}` : "Add a document"}
      description="A photo or PDF, up to 8 MB. Only staff can open it."
      submitLabel="Upload"
      action={uploadDocument.bind(null, studentId)}
    >
      <div className="space-y-4">
        {kind ? (
          <input type="hidden" name="kind" value={kind} />
        ) : (
          <Field label="Document" htmlFor="kind" required>
            <Input id="kind" name="kind" required maxLength={80} placeholder="e.g. Marksheet" />
          </Field>
        )}
        <Field label="File" htmlFor="file" required>
          <input id="file" name="file" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className={fileClass} />
        </Field>
      </div>
    </ActionModal>
  );
}

export function DocumentStatusActions({ documentId, kind, status }: { documentId: number; kind: string; status: string }) {
  return (
    <>
      {status === "UPLOADED" && (
        <ActionModal label="Mark verified" icon={<CheckBadgeIcon />} iconOnly title={`Verify ${kind}?`} description="You checked the original." submitLabel="Verified" action={setDocumentStatus.bind(null, documentId, "VERIFIED")} />
      )}
      {status !== "TO_COLLECT" && (
        <ActionModal
          label="Remove the file"
          icon={<TrashIcon />}
          iconOnly
          title={`Remove the ${kind} file?`}
          description="The file is deleted and the document goes back to “to collect”."
          submitLabel="Remove"
          submitVariant="danger"
          action={setDocumentStatus.bind(null, documentId, "TO_COLLECT")}
        />
      )}
    </>
  );
}

export function IdentityAction({ studentId, idProofType }: { studentId: number; idProofType: string | null }) {
  return (
    <ActionModal label="Edit" icon={<IdentificationIcon />} title="Photo and ID proof" description="Only the last 4 characters of the ID number are kept." submitLabel="Save" action={updateIdentity.bind(null, studentId)}>
      <div className="space-y-4">
        <Field label="ID type" htmlFor="idProofType">
          <Select id="idProofType" name="idProofType" defaultValue={idProofType ?? ""}>
            <option value="">Not given</option>
            {Object.entries(ID_PROOF_TYPES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label="ID number" htmlFor="idProofNumber" help="Leave blank to keep the one on record.">
          <Input id="idProofNumber" name="idProofNumber" autoComplete="off" />
        </Field>
        <Field label="Photo" htmlFor="photo" help="Replaces the current photo.">
          <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="user" className={fileClass} />
        </Field>
      </div>
    </ActionModal>
  );
}

export function ReissueWelcomeAction({ studentId, first }: { studentId: number; first: boolean }) {
  return (
    <ActionModal
      label={first ? "Make welcome QR" : "New welcome QR"}
      icon={<QrCodeIcon />}
      title={first ? "Make a welcome QR?" : "Make a new welcome QR?"}
      description="The student scans it and confirms a code sent to their phone. Any older welcome QR stops working. Fix the phone number first if it's wrong."
      submitLabel="Make QR"
      action={reissueWelcome.bind(null, studentId)}
    />
  );
}

export function ReissueIdCardAction({ studentId, first }: { studentId: number; first: boolean }) {
  return (
    <ActionModal
      label={first ? "Issue ID card" : "Reissue ID card"}
      icon={<IdentificationIcon />}
      title={first ? "Issue an ID card?" : "Reissue the ID card?"}
      description={first ? undefined : "For a lost card. The old card's QR stops working at once."}
      submitLabel={first ? "Issue" : "Reissue"}
      submitVariant={first ? "solid" : "danger"}
      action={reissueIdCard.bind(null, studentId)}
    />
  );
}

export function SignOutEverywhereAction({ studentId }: { studentId: number }) {
  return (
    <ActionModal
      label="Sign out everywhere"
      icon={<PowerIcon />}
      title="Sign the student out on every device?"
      description="For a lost phone. They sign in again with their phone number."
      submitLabel="Sign out"
      submitVariant="danger"
      action={signOutStudentEverywhere.bind(null, studentId)}
    />
  );
}
