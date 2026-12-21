'use client';

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-black px-6 py-3 text-lg font-semibold text-white print:hidden"
    >
      🖨 Print this sign
    </button>
  );
}
