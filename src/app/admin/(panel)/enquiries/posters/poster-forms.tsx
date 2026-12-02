"use client";

import { useState } from "react";
import { ClipboardDocumentIcon, PencilSquareIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { deletePoster, savePoster } from "@/modules/crm/actions";
import { ActionModal, showToast } from "@/components/admin/action-modal";
import { Checkbox, Field, Input, Select } from "@/components/ui";

type Option = { id: number; name: string };
export type PosterData = { id: number; name: string; slug: string; headline: string | null; sourceId: number; subSource: string | null; courseId: number | null; branchId: number | null; isActive: boolean };

function PosterFields({ poster, sources, courses, branches, defaultSourceId }: { poster?: PosterData; sources: Option[]; courses: Option[]; branches: Option[]; defaultSourceId?: number }) {
  const [name, setName] = useState(poster?.name ?? "");
  const [slugTouched, setSlugTouched] = useState(!!poster);
  const auto = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return (
    <>
      <Field label="Name" htmlFor="p-name" required help="For you, e.g. “College fest Jan 2027” or “Reception standee”.">
        <Input id="p-name" name="name" value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="Link word" htmlFor="p-slug" help={`The QR opens /e/${slugTouched ? "…" : auto || "…"}`}>
        <Input id="p-slug" name="slug" defaultValue={poster?.slug} placeholder={auto} onChange={() => setSlugTouched(true)} />
      </Field>
      <Field label="Headline on the poster and form" htmlFor="p-headline">
        <Input id="p-headline" name="headline" defaultValue={poster?.headline ?? ""} placeholder="e.g. Become a pro makeup artist" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Source" htmlFor="p-source" required>
          <Select id="p-source" name="sourceId" defaultValue={poster?.sourceId ?? defaultSourceId}>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Sub-source" htmlFor="p-sub" help="Blank = the poster's name">
          <Input id="p-sub" name="subSource" defaultValue={poster?.subSource ?? ""} />
        </Field>
        <Field label="Course" htmlFor="p-course" help="Pre-selects it on the form">
          <Select id="p-course" name="courseId" defaultValue={poster?.courseId ?? ""}>
            <option value="">Let them choose</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        {branches.length > 1 && (
          <Field label="Branch" htmlFor="p-branch">
            <Select id="p-branch" name="branchId" defaultValue={poster?.branchId ?? ""}>
              <option value="">Any</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}
      </div>
      <Checkbox name="isActive" label="Active" help="Switched off, the QR opens the normal enquiry form." defaultChecked={poster?.isActive ?? true} />
    </>
  );
}

export function NewPosterButton(props: { sources: Option[]; courses: Option[]; branches: Option[]; defaultSourceId?: number }) {
  return (
    <ActionModal label="New poster" icon={<PlusIcon />} variant="primary" title="New QR poster" submitLabel="Create" action={savePoster.bind(null, null)}>
      <PosterFields {...props} />
    </ActionModal>
  );
}

export function PosterRowActions({ poster, url, canDelete, ...props }: { poster: PosterData; url: string; canDelete: boolean; sources: Option[]; courses: Option[]; branches: Option[] }) {
  return (
    <div className="flex justify-end gap-1">
      <button
        type="button"
        title="Copy link"
        aria-label="Copy link"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          showToast("Link copied");
        }}
        className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
      >
        <ClipboardDocumentIcon className="size-5" />
      </button>
      <ActionModal label="Edit" icon={<PencilSquareIcon />} iconOnly title={`Edit ${poster.name}`} submitLabel="Save" action={savePoster.bind(null, poster.id)}>
        <PosterFields poster={poster} {...props} />
      </ActionModal>
      {canDelete && (
        <ActionModal label="Delete" icon={<TrashIcon />} iconOnly title={`Delete ${poster.name}?`} description="Only posters that brought no leads can be deleted." submitLabel="Delete" submitVariant="danger" action={async () => deletePoster(poster.id)} />
      )}
    </div>
  );
}
