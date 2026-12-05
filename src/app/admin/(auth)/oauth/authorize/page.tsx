import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { currentStaff } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { can } from "@/modules/team/access";
import { AI_PERMISSION, clientRedirects, findClient } from "@/modules/ai/oauth";
import { approveConnection, denyConnection } from "@/modules/ai/oauth-actions";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Connect AI assistant", robots: { index: false } };

const CAN_SEE = ["Enquiries and follow-ups", "Students, fees and attendance", "Classes and batches", "Appointments", "Business summary (with Dashboard money)"];

/**
 * The approval screen Claude / ChatGPT open when they ask to connect to the AI assistant
 * (/mcp/academy). Staff without the AI assistant permission only get a Cancel button.
 */
export default async function AuthorizePage({ searchParams }: PageProps<"/admin/oauth/authorize">) {
  const raw = await searchParams;
  const p = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");

  const admin = await currentStaff();
  if (!admin) {
    const query = new URLSearchParams(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
    redirect(`/admin/login?next=${encodeURIComponent(`/admin/oauth/authorize?${query}`)}`);
  }

  const settings = await getSettings();
  const client = await findClient(p("client_id"));
  const redirectUri = p("redirect_uri");
  const validClient = !!client && clientRedirects(client).includes(redirectUri);

  // A bad request from a known app goes back to the app with the error.
  if (validClient && (p("response_type") !== "code" || !p("code_challenge") || p("code_challenge_method") !== "S256")) {
    const url = new URL(redirectUri);
    url.searchParams.set("error", "invalid_request");
    url.searchParams.set("error_description", "response_type=code with a PKCE S256 code_challenge is required.");
    if (p("state")) url.searchParams.set("state", p("state"));
    redirect(url.toString());
  }

  const allowed = can(admin, AI_PERMISSION);

  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-4 py-12"
      style={{ background: "radial-gradient(800px 400px at 50% 0%, color-mix(in oklab, var(--color-primary) 8%, transparent), transparent 70%), var(--color-gray-50)" }}
    >
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Wordmark name={settings.academy_name} logo={settings.logo} caption="AI assistant" size="lg" />
        </div>

        <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5">
          {!client || !validClient ? (
            <div className="p-6 text-center">
              <p className="text-base font-semibold text-gray-950">This connection link is not valid</p>
              <p className="mt-1 text-sm text-gray-500">Start again from Claude or ChatGPT: remove the connector and add it again.</p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3 p-5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white">
                  <SparklesIcon className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-gray-950">Connect {client.name}?</p>
                  <p className="mt-0.5 truncate text-sm text-gray-500">
                    Signed in as {admin.name} · {admin.email}
                  </p>
                </div>
              </div>

              {allowed ? (
                <>
                  <div className="mx-5 rounded-xl ring-1 ring-gray-950/5">
                    <p className="border-b border-gray-950/5 px-4 py-2.5 text-xs font-bold tracking-wide text-gray-500 uppercase">It will be able to see</p>
                    <ul className="divide-y divide-gray-950/5">
                      {CAN_SEE.map((item) => (
                        <li key={item} className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-950">
                          <span className="size-1.5 shrink-0 rounded-full bg-primary-500" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <p className="mx-5 mt-3 text-xs text-gray-500">
                    Read-only: it can&apos;t change, delete or send anything. Only the sections your role allows are shared. You can disconnect it any time in Settings → AI
                    assistant.
                  </p>
                </>
              ) : (
                <div className="mx-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
                  Your role doesn&apos;t include the AI assistant. Ask the owner to turn on “AI assistant” for your role in Team → Roles.
                </div>
              )}

              <div className="flex gap-3 p-5">
                <form action={denyConnection} className="flex-1">
                  <Hidden clientId={client.id} redirectUri={redirectUri} state={p("state")} />
                  <button type="submit" className="w-full rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-950 ring-1 ring-gray-950/10 transition-colors hover:bg-gray-50">
                    Cancel
                  </button>
                </form>
                {allowed && (
                  <form action={approveConnection} className="flex-1">
                    <Hidden clientId={client.id} redirectUri={redirectUri} state={p("state")} />
                    <input type="hidden" name="code_challenge" value={p("code_challenge")} />
                    <button type="submit" className="w-full rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-500">
                      Approve
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Hidden({ clientId, redirectUri, state }: { clientId: string; redirectUri: string; state: string }) {
  return (
    <>
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="redirect_uri" value={redirectUri} />
      <input type="hidden" name="state" value={state} />
    </>
  );
}
