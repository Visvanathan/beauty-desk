import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { CalendarDaysIcon, ChartBarIcon, ChatBubbleLeftRightIcon, FunnelIcon, IdentificationIcon, LinkIcon, ScissorsIcon, ShieldCheckIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { ChevronDownIcon, ClockIcon, EyeIcon, LockClosedIcon, NoSymbolIcon, SparklesIcon as SparklesSolid } from "@heroicons/react/20/solid";
import { can, requireStaff } from "@/modules/team/access";
import type { Permission } from "@/modules/team/permissions";
import { getSettings } from "@/modules/settings/service";
import { AI_PERMISSION, MCP_PATH, publicOrigin } from "@/modules/ai/oauth";
import { connections, isPublicLink } from "@/modules/ai/connections";
import { disconnectApp } from "@/modules/ai/admin-actions";
import { PageHeader } from "@/components/ui";
import { ClusterLayout, SETTINGS_NAV } from "@/components/admin/cluster-nav";
import { ActionModal } from "@/components/admin/action-modal";
import { ago } from "@/components/admin/time";
import { ConnectGuide } from "./connect-guide";

export const metadata: Metadata = { title: "AI assistant" };

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const card = "overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5";

const TOPICS: [Permission, Icon, string, string[]][] = [
  ["dashboard.view", ChartBarIcon, "Business", ["How did we do this month compared with last month?", "What is our profit this financial year?", "Who owes us the most in fees?"]],
  ["enquiries.view", FunnelIcon, "Enquiries", ["Which of my follow-ups are due today?", "How many enquiries came in this week, and from where?", "Find the enquiry for 98400 12345."]],
  ["students.view", IdentificationIcon, "Students & fees", ["What is Priya's fee balance and attendance?", "Which students have fees overdue?", "List the active students in Bridal Makeup."]],
  ["batches.view", CalendarDaysIcon, "Classes & batches", ["Which classes are on tomorrow?", "Which batches start this month and how full are they?"]],
  ["parlour.view", ScissorsIcon, "Bookings", ["What appointments do we have today?", "Any website booking requests waiting?"]],
];

const FAQ: [string, string][] = [
  ["Can it change, delete or send anything?", "No. It can only read. Fees, admissions, enquiries and bookings can only be changed here or in the staff app."],
  ["Can anyone else connect to our academy?", "No. Every connection needs a staff member to sign in and approve it, and only roles with “AI assistant” can do that."],
  ["What can my staff see?", "Only what their role allows, in their own branches. A counsellor sees only their own enquiries; a stylist only their own appointments."],
  ["Where does our data go?", "When you ask a question, the answer (for example a student's name, phone and fee balance) is sent to Claude or ChatGPT to show you. Use it on your own account, and don't share chats with student details."],
  ["A phone was lost or someone left. What now?", "Click Disconnect next to the app on this page, or switch the staff member off in Team. Their access stops immediately."],
  ["Why did it ask me to sign in again?", "An app not used for 30 days must sign in and be approved again."],
  ["It says it can't connect", "Copy the link from the live website (not a copy running on a computer); it must start with https://. Then remove the connector and add it again."],
];

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function connectApps(academy: string) {
  const name = `<b>${escape(academy)}</b>`;
  return [
    {
      key: "claude",
      name: "Claude",
      steps: [
        "Open <b>claude.ai</b> (or the Claude desktop app) on a computer and sign in.",
        "Go to <b>Settings → Connectors</b>.",
        "Click <b>Add custom connector</b>.",
        `Name: ${name}. URL: paste the link above. Click <b>Add</b>.`,
        "Click <b>Connect</b>. Our sign-in page opens: sign in with your staff email and password, then click <b>Approve</b>.",
        `In a chat, open the tools menu, make sure ${name} is on, and start asking.`,
      ],
      note: "On a Claude <b>Team or Enterprise</b> plan, an Owner adds the connector for the organisation first; each person then connects with their own sign-in.",
    },
    {
      key: "chatgpt",
      name: "ChatGPT",
      steps: [
        "Open <b>chatgpt.com</b> on a computer and sign in.",
        "Go to <b>Settings → Apps</b> → <b>Advanced settings</b> and turn on <b>Developer mode</b> (one time only).",
        "Choose <b>Add custom MCP server</b> (older screens say <b>Create</b>).",
        `Name: ${name}. URL: paste the link above. Authentication: <b>OAuth</b>.`,
        "Our sign-in page opens. Sign in with your staff email and password, then click <b>Approve</b>.",
        `In a new chat, pick ${name} and start asking.`,
      ],
      note: "Developer mode is only on some ChatGPT plans, and ChatGPT renames these menus often. Look for <b>Developer mode</b> and <b>custom MCP server</b> in Settings.",
    },
  ];
}

function Section({ icon: IconCmp, title, description, children }: { icon: Icon; title: string; description?: string; children: ReactNode }) {
  return (
    <section className={card}>
      <div className="flex items-center gap-3 border-b border-gray-950/5 px-5 py-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
          <IconCmp className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-gray-950">{title}</h3>
          {description && <p className="text-xs text-gray-500">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/**
 * Connect Claude / ChatGPT to the academy's AI assistant (/mcp/academy) and see or disconnect
 * connected apps. Staff see their own connections; those who can edit the team see everyone's.
 */
export default async function AiAssistantPage() {
  const me = await requireStaff(AI_PERMISSION);
  const [settings, h, list] = await Promise.all([getSettings(), headers(), connections(me)]);
  const link = publicOrigin(h) + MCP_PATH;
  const showStaff = can(me, "team.edit");
  const topics = TOPICS.filter(([permission]) => can(me, permission));
  const shortDate = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: settings.timezone, day: "2-digit", month: "short", year: "numeric" });

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "AI assistant" }]} title="AI assistant" />
      <ClusterLayout items={SETTINGS_NAV}>
        <div className="@container">
          <div className="grid grid-cols-1 gap-6 @5xl:grid-cols-[minmax(0,1fr)_320px] @5xl:items-start">
            <div className="space-y-6">
              <section className={card}>
                <div className="flex items-start gap-3 p-5">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white">
                    <SparklesIcon className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-gray-950">Ask Claude or ChatGPT about your academy</h3>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Connect once, then just ask: “how many admissions this month?”, “who has fees overdue?”. It reads live enquiries, students, fees, classes and bookings.
                      Read-only: it can&apos;t change, delete or send anything.
                    </p>
                  </div>
                </div>
              </section>

              <Section icon={LinkIcon} title="How to connect" description="One time, about 2 minutes, on a computer. It then works in the phone apps too.">
                <ConnectGuide link={link} linkIsPublic={isPublicLink(link)} apps={connectApps(settings.academy_name)} />
              </Section>

              <Section icon={ChatBubbleLeftRightIcon} title="What you can ask" description="Type it in your own words. These are just ideas.">
                {topics.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-gray-500">Your role doesn&apos;t include any sections the assistant can read yet.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 p-5 @2xl:grid-cols-2">
                    {topics.map(([, IconCmp, title, questions]) => (
                      <div key={title} className="rounded-xl ring-1 ring-gray-950/5">
                        <div className="flex items-center gap-2 border-b border-gray-950/5 px-4 py-2.5">
                          <IconCmp className="size-4 text-gray-400" />
                          <p className="text-sm font-semibold text-gray-950">{title}</p>
                        </div>
                        <ul className="space-y-1.5 px-4 py-3">
                          {questions.map((q) => (
                            <li key={q} className="text-sm text-gray-700">“{q}”</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              <Section icon={ShieldCheckIcon} title="Safety & common questions">
                <div className="divide-y divide-gray-950/5">
                  {FAQ.map(([q, a]) => (
                    <details key={q} className="group px-5 py-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-gray-950">
                        {q}
                        <ChevronDownIcon className="size-4 shrink-0 text-gray-400 transition group-open:rotate-180" />
                      </summary>
                      <p className="mt-2 text-sm text-gray-600">{a}</p>
                    </details>
                  ))}
                </div>
              </Section>
            </div>

            <aside className="space-y-6 @5xl:sticky @5xl:top-20">
              <section className={card}>
                <div className="flex items-center justify-between border-b border-gray-950/5 px-5 py-4">
                  <h3 className="text-sm font-semibold text-gray-950">Connected apps</h3>
                  <span className="text-xs text-gray-400">
                    {list.length} {list.length === 1 ? "app" : "apps"}
                  </span>
                </div>
                {list.length === 0 ? (
                  <div className="flex flex-col items-center px-5 py-10 text-center">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-gray-100 text-gray-400">
                      <SparklesIcon className="size-5" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-gray-700">Nothing connected yet</p>
                    <p className="mt-0.5 text-xs text-gray-500">Apps you approve show up here.</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-950/5">
                    {list.map((c) => (
                      <li key={`${c.staffId}|${c.clientId}`} className="flex items-center gap-3 px-5 py-3">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500">
                          <SparklesSolid className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-gray-950">{c.app}</p>
                          <p className="truncate text-xs text-gray-500">
                            {showStaff && `${c.staff} · `}Since {shortDate(c.since)} · active {ago(c.last)}
                          </p>
                        </div>
                        <ActionModal
                          label="Disconnect"
                          title={`Disconnect ${c.app}?`}
                          description="It will need to sign in and be approved again."
                          submitLabel="Disconnect"
                          submitVariant="danger"
                          action={disconnectApp.bind(null, c.staffId, c.clientId)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={`${card} px-5 py-4`}>
                <h3 className="text-sm font-semibold text-gray-950">Who can connect</h3>
                <ul className="mt-2 space-y-2 text-xs text-gray-500">
                  <li className="flex gap-2"><LockClosedIcon className="size-4 shrink-0 text-gray-400" />Only staff whose role has “AI assistant” (Team → Roles).</li>
                  <li className="flex gap-2"><EyeIcon className="size-4 shrink-0 text-gray-400" />Each person sees only what their role and branches allow.</li>
                  <li className="flex gap-2"><NoSymbolIcon className="size-4 shrink-0 text-gray-400" />Switching someone off or removing “AI assistant” disconnects their apps at once.</li>
                  <li className="flex gap-2"><ClockIcon className="size-4 shrink-0 text-gray-400" />Apps not used for 30 days must sign in again.</li>
                </ul>
              </section>
            </aside>
          </div>
        </div>
      </ClusterLayout>
    </>
  );
}
