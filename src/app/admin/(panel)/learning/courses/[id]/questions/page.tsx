import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PencilSquareIcon, PlusIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { saveQuestion, toggleQuestion } from "@/modules/learning/admin-actions";
import { QUESTION_KINDS } from "@/modules/learning/rules";
import { Badge, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../../../nav";
import { ActionButton } from "../../../forms";

export const metadata: Metadata = { title: "Question bank" };

type Option = { text: string; image: string | null };

/** The course's question bank (docs/modules/02-online-learning.md § 7). Quizzes pick from it, or draw N at random. */
export default async function QuestionBankPage({ params }: PageProps<"/admin/learning/courses/[id]/questions">) {
  const me = await requireStaff("learning.view");
  const id = Number((await params).id);
  const course = Number.isInteger(id) ? await db.course.findUnique({ where: { id }, select: { id: true, name: true } }) : null;
  if (!course) notFound();
  const edit = can(me, "learning.edit");
  const questions = await db.quizQuestion.findMany({ where: { courseId: course.id }, orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { id: "asc" }] });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: course.name, href: `/admin/learning/courses/${course.id}` }, { label: "Question bank" }]}
        title="Question bank"
        description="Single choice, multiple choice (all right options must be picked), true / false and image choice."
        actions={edit && (
          <ActionModal label="Add question" icon={<PlusIcon className="size-5" />} title="New question" submitLabel="Add" slideOver action={saveQuestion.bind(null, course.id, null)}>
            <QuestionFields />
          </ActionModal>
        )}
      />
      <ClusterLayout items={await learningNav()}>
        <Table head={["Question", "Type", "Right answer", ""]} empty={questions.length ? undefined : "No questions yet"} emptyIcon={QuestionMarkCircleIcon}>
          {questions.map((q) => {
            const opts = (Array.isArray(q.options) ? q.options : []) as Option[];
            return (
              <tr key={q.id} className={q.isActive ? "" : "opacity-50"}>
                <td className="max-w-md whitespace-normal">{q.text}{!q.isActive && <span className="ml-2"><Badge>retired</Badge></span>}</td>
                <td className="text-gray-600">{QUESTION_KINDS[q.kind]}</td>
                <td className="max-w-xs truncate text-gray-600">{q.correct.map((c) => opts[c]?.text || `Image ${c + 1}`).join(", ")}</td>
                <td className="text-right">
                  {edit && (
                    <div className="flex items-center justify-end gap-1">
                      <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Edit question" submitLabel="Save" slideOver action={saveQuestion.bind(null, course.id, q.id)}>
                        <QuestionFields q={{ kind: q.kind, text: q.text, explanation: q.explanation ?? "", options: opts, correct: q.correct }} />
                      </ActionModal>
                      <ActionButton action={toggleQuestion.bind(null, q.id)} variant="link">{q.isActive ? "Retire" : "Restore"}</ActionButton>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}

function QuestionFields({ q }: { q?: { kind: string; text: string; explanation: string; options: Option[]; correct: number[] } }) {
  const opts = Array.from({ length: 6 }, (_, i) => q?.options[i] ?? { text: "", image: null });
  return (
    <div className="space-y-4">
      <Field label="Type">
        <Select name="kind" defaultValue={q?.kind ?? "SINGLE"}>
          {Object.entries(QUESTION_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Question"><Textarea name="text" rows={2} defaultValue={q?.text} required /></Field>
      <Field label="Picture with the question (optional)"><input type="file" name="image" accept="image/*" className="block text-sm" /></Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Options (tick the right one, or all right ones for multiple choice)</legend>
        {opts.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="checkbox" name={`ok${i}`} defaultChecked={q?.correct.includes(i)} aria-label={`Option ${i + 1} is right`} className="accent-primary-600" />
            <Input name={`opt${i}`} defaultValue={o.text} placeholder={`Option ${i + 1}`} />
            <input type="hidden" name={`keepimg${i}`} value={o.image ?? ""} />
            <input type="file" name={`img${i}`} accept="image/*" title="Image (image choice only)" className="w-28 text-xs" />
          </div>
        ))}
      </fieldset>
      <Field label="True / false: the right answer" help="Only for true / false questions.">
        <Select name="tf" defaultValue={q?.kind === "TRUE_FALSE" && q.correct[0] === 1 ? "false" : "true"}><option value="true">True</option><option value="false">False</option></Select>
      </Field>
      <Field label="Explanation (shown with the answers)"><Textarea name="explanation" rows={2} defaultValue={q?.explanation} /></Field>
    </div>
  );
}
