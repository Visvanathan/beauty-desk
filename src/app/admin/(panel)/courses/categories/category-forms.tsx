"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { deleteCategory, saveCategory } from "@/modules/courses/actions";
import { Alert, Button, Checkbox, Input } from "@/components/ui";

type Category = { id: number; name: string; sortOrder: number; isActive: boolean; courses: number };

/** One category as an editable row. */
export function CategoryRow({ category, readOnly, canDelete }: { category: Category; readOnly: boolean; canDelete: boolean }) {
  const [state, action, pending] = useActionState(saveCategory.bind(null, category.id), undefined);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string>();

  return (
    <li className="px-6 py-3">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <Input name="name" defaultValue={category.name} required aria-label="Category name" className="min-w-48 flex-1" disabled={readOnly} />
        <Input name="sortOrder" type="number" min={0} defaultValue={category.sortOrder} aria-label="Sort order" className="w-20" disabled={readOnly} title="Sort order" />
        <Checkbox name="isActive" label="Active" defaultChecked={category.isActive} disabled={readOnly} />
        <span className="w-20 text-xs text-gray-500">{category.courses} course{category.courses === 1 ? "" : "s"}</span>
        {!readOnly && <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>}
        {canDelete && (
          <button
            type="button"
            disabled={deleting}
            onClick={() =>
              window.confirm(`Delete the category “${category.name}”?`) &&
              startDelete(async () => {
                const r = await deleteCategory(category.id);
                setDeleteError(r?.error);
              })
            }
            className="rounded-md p-2 text-gray-400 hover:bg-gray-100 hover:text-red-600"
            aria-label={`Delete ${category.name}`}
          >
            <TrashIcon className="size-5" />
          </button>
        )}
      </form>
      {(state?.errors?.name || state?.error || deleteError) && <p className="mt-1 text-xs text-red-600">{state?.errors?.name?.[0] ?? state?.error ?? deleteError}</p>}
      {state?.ok && <p className="mt-1 text-xs text-green-700">{state.ok}</p>}
    </li>
  );
}

export function AddCategory() {
  const [state, action, pending] = useActionState(saveCategory.bind(null, null), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-2">
      {state?.ok && <Alert tone="green">{state.ok}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        <Input name="name" required placeholder="e.g. Hair, Nails, Skin" aria-label="New category name" className="min-w-48 flex-1" />
        <input type="hidden" name="isActive" value="on" />
        <input type="hidden" name="sortOrder" value="0" />
        <Button type="submit" icon={PlusIcon} disabled={pending}>{pending ? "Adding…" : "Add category"}</Button>
      </div>
      {state?.errors?.name && <p className="text-xs text-red-600">{state.errors.name[0]}</p>}
    </form>
  );
}
