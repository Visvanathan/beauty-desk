import { ArrowPathIcon, HandRaisedIcon, NoSymbolIcon, PaperAirplaneIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { handOver, markPrinted, reissueCertificate, resendCertificate, revokeCertificate } from "@/modules/certificates/actions";
import { Field, Input, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { Dropdown, DropdownLink } from "@/components/admin/dropdown";

/** Row actions for one issued certificate (Certificates → Issued, the student's Certificates tab). */
export function CertificateActions({ c, canEdit, canRevoke }: { c: { id: number; number: string; revokedAt: Date | null; printedAt: Date | null; handedOverAt: Date | null }; canEdit: boolean; canRevoke: boolean }) {
  const live = !c.revokedAt;
  return (
    <Dropdown label="Actions">
      <DropdownLink href={`/admin/print/certificate/${c.id}`} newTab icon={<PrinterIcon className="size-4" />}>Print / PDF</DropdownLink>
      {live && canEdit && (
        <>
          <ActionModal menuItem label="Send to the student" icon={<PaperAirplaneIcon className="size-4" />} title="Send the certificate link again?" description="By email and WhatsApp, as set in Settings → Certificates." submitLabel="Send" action={resendCertificate.bind(null, c.id)} />
          <ActionModal menuItem label={c.printedAt ? "Mark as not printed" : "Mark as printed"} icon={<PrinterIcon className="size-4" />} title={c.printedAt ? "Mark as not printed?" : "Mark as printed?"} submitLabel="Save" action={markPrinted.bind(null, c.id)} />
          {!c.handedOverAt && (
            <ActionModal menuItem label="Record hand-over" icon={<HandRaisedIcon className="size-4" />} title={`Hand over ${c.number}`} submitLabel="Save" action={handOver.bind(null, c.id)}>
              <Field label="Collected by" htmlFor={`to-${c.id}`} help="The student, or who collected it for them.">
                <Input id={`to-${c.id}`} name="to" required maxLength={120} />
              </Field>
            </ActionModal>
          )}
        </>
      )}
      {live && canRevoke && (
        <>
          <ActionModal menuItem label="Reissue" icon={<ArrowPathIcon className="size-4" />} title={`Reissue ${c.number}?`} description="For a correction or a lost copy. This number is revoked and a new one is issued, linked to it." submitLabel="Reissue" action={reissueCertificate.bind(null, c.id)}>
            <Field label="Reason" htmlFor={`ri-${c.id}`}>
              <Textarea id={`ri-${c.id}`} name="reason" rows={2} required minLength={5} />
            </Field>
          </ActionModal>
          <ActionModal menuItem label="Revoke" icon={<NoSymbolIcon className="size-4" />} title={`Revoke ${c.number}?`} description="The verify page will show it as revoked. This can't be undone; issue a new one if needed." submitLabel="Revoke" submitVariant="danger" action={revokeCertificate.bind(null, c.id)}>
            <Field label="Reason" htmlFor={`rv-${c.id}`}>
              <Textarea id={`rv-${c.id}`} name="reason" rows={2} required minLength={5} />
            </Field>
          </ActionModal>
        </>
      )}
    </Dropdown>
  );
}
