import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="grid min-h-[60vh] place-items-center p-6 text-center">
      <div>
        <p className="text-sm font-semibold text-primary">403</p>
        <h1 className="mt-2 text-2xl font-bold">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-slate-500">Ask the academy owner to give your role this permission in Team → Roles.</p>
        <Link href="/admin" className="mt-6 inline-block text-sm font-semibold text-primary hover:underline">
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
