'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

import { saveGymLook } from '@/lib/actions/gymLook';
import { lookInitials, placePicture } from '@/lib/gym-look';
import type { GymLookNow } from '@/lib/gym-look-server';

type Kind = 'logo' | 'banner';
type Picked = { blob: Blob; url: string };

const SIZE = { logo: { width: 512, height: 512 }, banner: { width: 1600, height: 720 } } as const;
const primary =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright disabled:opacity-60';
const secondary =
  'block w-full rounded-xl border border-line px-5 py-4 text-center text-lg text-white hover:bg-elevated disabled:opacity-60';

/** Drag and zoom until it fits. Saving from the canvas also shrinks it and drops hidden photo details. */
function Fitter({ kind, image, onUse, onCancel }: { kind: Kind; image: HTMLImageElement; onUse: (picked: Picked) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [move, setMove] = useState({ x: 0, y: 0 });
  const box = SIZE[kind];

  useEffect(() => {
    const pen = canvas.current?.getContext('2d');
    if (!pen) return;
    const at = placePicture({ width: image.naturalWidth, height: image.naturalHeight }, box, zoom, move);
    pen.fillStyle = '#FFFFFF'; // Behind see-through logos.
    pen.fillRect(0, 0, box.width, box.height);
    pen.drawImage(image, at.x, at.y, at.width, at.height);
  }, [box, image, move, zoom]);

  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!from.current || !canvas.current) return;
    const scale = box.width / canvas.current.clientWidth;
    const { x, y } = from.current;
    from.current = { x: event.clientX, y: event.clientY };
    setMove((now) => ({ x: now.x + (event.clientX - x) * scale, y: now.y + (event.clientY - y) * scale }));
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold text-white">{kind === 'logo' ? 'Fit your logo in the circle' : 'Fit your banner'}</h2>
      <p className="text-lg leading-8 text-mute">Drag it around, or use the slider to zoom.</p>
      <canvas
        ref={canvas}
        width={box.width}
        height={box.height}
        role="img"
        aria-label={kind === 'logo' ? 'Your logo in the circle' : 'Your banner'}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          from.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={drag}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
        className={`mx-auto block w-full cursor-grab touch-none border-2 border-white ${kind === 'logo' ? 'max-w-[280px] rounded-full' : 'rounded-2xl'}`}
      />
      <label className="block text-base font-medium text-white">
        Zoom
        <input
          type="range"
          min={1}
          max={3}
          step={0.05}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
          className="mt-2 h-11 w-full accent-white"
        />
      </label>
      <button
        type="button"
        className={primary}
        onClick={() =>
          canvas.current?.toBlob((blob) => blob && onUse({ blob, url: URL.createObjectURL(blob) }), 'image/jpeg', 0.85)
        }
      >
        {kind === 'logo' ? 'Use this logo' : 'Use this banner'}
      </button>
      <button type="button" className={secondary} onClick={onCancel}>
        Go back
      </button>
    </div>
  );
}

/** The gym's own logo, banner and welcome, with a live preview of what students see. */
export function GymLookForm({ look, doneHref, skipHref }: { look: GymLookNow; doneHref?: string; skipHref?: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Partial<Record<Kind, Picked>>>({});
  const [fitting, setFitting] = useState<{ kind: Kind; image: HTMLImageElement } | null>(null);
  const [welcome, setWelcome] = useState(look.welcome);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  const choose = (kind: Kind, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setState('idle');
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setFitting({ kind, image });
    image.onerror = () => setError('That picture didn’t open. Try a JPG or PNG.');
    image.src = url;
  };

  const save = async () => {
    setState('saving');
    setError(null);
    const form = new FormData();
    form.set('welcome', welcome);
    if (picked.logo) form.set('logo', new File([picked.logo.blob], 'logo.jpg', { type: 'image/jpeg' }));
    if (picked.banner) form.set('banner', new File([picked.banner.blob], 'banner.jpg', { type: 'image/jpeg' }));
    try {
      const result = await saveGymLook(form);
      if (result.error) {
        setError(result.error);
        setState('idle');
        return;
      }
      setState('saved');
      if (doneHref) router.push(doneHref);
    } catch {
      setError('That didn’t save. Check your connection and try again.');
      setState('idle');
    }
  };

  if (fitting) {
    return (
      <Fitter
        kind={fitting.kind}
        image={fitting.image}
        onCancel={() => setFitting(null)}
        onUse={(next) => {
          setPicked((now) => ({ ...now, [fitting.kind]: next }));
          setFitting(null);
        }}
      />
    );
  }

  const logo = picked.logo?.url ?? look.logoUrl;
  const banner = picked.banner?.url ?? look.bannerUrl;
  const picker = (kind: Kind, label: string) => (
    <label className={`${secondary} cursor-pointer focus-within:border-gold`}>
      {label}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(event) => {
          choose(kind, event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-line bg-elevated pb-5">
        {banner ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={banner} alt="Your banner" className="aspect-[20/9] w-full object-cover" />
        ) : (
          <div className="flex aspect-[20/9] w-full items-center justify-center bg-surface text-base text-mute">Your banner goes here</div>
        )}
        <div className="px-5">
          <div className="relative -mt-12 h-24 w-24 overflow-hidden rounded-full border-4 border-elevated bg-white">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="Your logo" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center font-display text-2xl text-black">{lookInitials(look.name)}</span>
            )}
          </div>
          <p className="mt-2 text-xl font-semibold text-white">{look.name}</p>
          {look.place ? <p className="text-base text-mute">{look.place}</p> : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
          {error}
        </p>
      ) : null}
      {state === 'saved' && !doneHref ? (
        <p role="status" className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-base text-emerald-200">
          Saved. Students see it now.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {picker('logo', logo ? 'Change logo' : 'Add your logo')}
        {picker('banner', banner ? 'Change banner' : 'Add a banner')}
      </div>
      <p className="text-base leading-7 text-mute">
        A wide photo of your mats works best. Use photos you have permission to share, especially of kids.
      </p>
      <label className="block text-base font-medium text-white">
        Welcome message
        <input
          value={welcome}
          maxLength={140}
          placeholder="Glad you’re here. Pick a first class."
          onChange={(event) => {
            setWelcome(event.target.value);
            setState('idle');
          }}
          className="mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-4 text-lg text-white placeholder:text-mute focus:border-gold focus:outline-none"
        />
      </label>
      <button type="button" className={primary} disabled={state === 'saving'} onClick={() => void save()}>
        {state === 'saving' ? 'Saving…' : doneHref ? 'Looks good' : 'Save'}
      </button>
      {skipHref ? (
        <button type="button" className={secondary} disabled={state === 'saving'} onClick={() => router.push(skipHref)}>
          Skip, I’ll do it later
        </button>
      ) : null}
    </div>
  );
}
