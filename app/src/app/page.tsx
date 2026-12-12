import { InventoryWorkspace } from "@/components/InventoryWorkspace";

export default function Home() {
  return (
    <div className="flex-1 bg-[radial-gradient(ellipse_at_top,_#ecfdf5_0%,_#fafaf9_55%)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 pt-6 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-teal-700 text-sm font-bold text-white" aria-hidden>
            M
          </span>
          <span className="font-semibold tracking-tight text-stone-900">MoveKind Tokyo</span>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-600 ring-1 ring-stone-200">
          Meguro · Shibuya · Minato
        </span>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <div className="mb-10 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
            Moving out? Snap your furniture, and we&apos;ll plan what to keep, sell, give away or dispose of.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-stone-600">
            Start with one photo of your room. We&apos;ll list each item so you can fix anything we got wrong.
          </p>
        </div>

        <InventoryWorkspace />
      </main>
    </div>
  );
}
