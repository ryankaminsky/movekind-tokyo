import Image from "next/image";

/** Cropped item photo with its number, or just the number when there is no crop (e.g. items added by hand). */
export function ItemThumb({ src, index, size = "md" }: { src?: string; index: number; size?: "sm" | "md" }) {
  const box = size === "md" ? "size-16" : "size-11";
  if (!src) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center rounded-full bg-teal-700 font-semibold text-white ${
          size === "md" ? "size-9 text-sm" : "size-7 text-xs"
        }`}
        aria-hidden
      >
        {index + 1}
      </span>
    );
  }
  return (
    <span className={`relative ${box} shrink-0 overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-200`}>
      <Image src={src} alt="" fill unoptimized sizes="64px" className="object-cover" />
      <span className="absolute bottom-0.5 left-0.5 flex size-5 items-center justify-center rounded-full bg-stone-900/80 text-[10px] font-semibold text-white">
        {index + 1}
      </span>
    </span>
  );
}
