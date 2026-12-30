'use client';

import { useActionState, useEffect, useState } from 'react';

import { WEEK_DAYS, formatDay, listDays } from '@openmat/shared/data';
import type { CoachClass } from '@openmat/shared/types';

import type { ClassFormState } from '@/lib/actions/schedule';

const box = 'mt-1 w-full rounded-xl border border-line bg-elevated px-3 py-3 text-white';
const LEVELS = [
  ['adult_bjj', 'Adult BJJ'],
  ['youth_bjj', 'Youth BJJ'],
  ['pee_wee_bjj', 'Pee Wee BJJ'],
  ['womens_bjj', 'Women’s BJJ'],
  ['boxing', 'Boxing'],
  ['muay_thai', 'Muay Thai'],
  ['wrestling', 'Wrestling'],
  ['peak_performance', 'Peak Performance'],
  ['taekwondo', 'Tae Kwon Do'],
  ['open_mat', 'Open mat'],
  ['seminar', 'Seminar'],
];

/** One form for adding a class and for changing one. */
export function ClassForm({
  action,
  coachName,
  item,
}: {
  action: (state: ClassFormState, form: FormData) => Promise<ClassFormState>;
  coachName: string;
  item?: CoachClass;
}) {
  const [state, submit, saving] = useActionState(action, {});
  const [weekly, setWeekly] = useState(!item);
  const [days, setDays] = useState<number[]>([]);
  const [title, setTitle] = useState(item?.title ?? '');
  const [today, setToday] = useState('');
  const [date, setDate] = useState(item?.date ?? '');

  // The coach's own day, not the server's.
  useEffect(() => {
    const now = new Date();
    const key = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    setToday(key);
    setDate((current) => current || key);
  }, []);

  const pick = (on: boolean) =>
    `min-h-12 rounded-xl border px-2 text-sm font-medium ${on ? 'border-gold bg-gold text-ink' : 'border-line bg-elevated text-white'}`;

  return (
    <form action={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card">
      {item ? <input type="hidden" name="classId" value={item.id} /> : null}
      <input type="hidden" name="today" value={today} />
      <input type="hidden" name="repeat" value={weekly ? 'weekly' : 'once'} />
      {days.map((day) => (
        <input key={day} type="hidden" name="days" value={day} />
      ))}

      <label className="block text-sm">
        <span className="text-mute">Class name</span>
        <input name="title" required value={title} onChange={(event) => setTitle(event.target.value)} className={box} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-mute">Starts</span>
          <input name="startTime" type="time" required defaultValue={item?.startTime ?? '18:00'} className={box} />
        </label>
        <label className="block text-sm">
          <span className="text-mute">Ends</span>
          <input name="endTime" type="time" required defaultValue={item?.endTime ?? '19:00'} className={box} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-mute">Coach</span>
        <input name="instructorName" required defaultValue={item?.instructorName ?? coachName} className={box} />
      </label>

      {!item ? (
        <div className="space-y-2">
          <p className="font-medium text-white">How often?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={weekly} onClick={() => setWeekly(true)} className={pick(weekly)}>
              Every week
            </button>
            <button type="button" aria-pressed={!weekly} onClick={() => setWeekly(false)} className={pick(!weekly)}>
              Just once
            </button>
          </div>
        </div>
      ) : null}

      {weekly && !item ? (
        <div className="space-y-2">
          <p className="font-medium text-white">Which days?</p>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_DAYS.map((name, index) => {
              const day = index + 1;
              const on = days.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  aria-label={name}
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((value) => value !== day) : [...days, day])}
                  className={`${pick(on)} px-0`}
                >
                  {name.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-mute" aria-live="polite">
            {days.length ? `Every ${listDays(days)}, until you stop it.` : 'Pick at least one day.'}
          </p>
        </div>
      ) : (
        <label className="block text-sm">
          <span className="text-mute">Which day?</span>
          <input name="date" type="date" required value={date} onChange={(event) => setDate(event.target.value)} className={box} />
        </label>
      )}

      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium text-white">More options</summary>
        <div className="mt-3 space-y-4">
          <label className="block text-sm">
            <span className="text-mute">How many can come?</span>
            <input name="capacity" type="number" min={1} required defaultValue={item?.capacity ?? 20} className={box} />
          </label>
          <Choose name="level" label="What kind of class?" value={item?.level ?? 'adult_bjj'} options={LEVELS} />
          <Choose
            name="audience"
            label="Who’s it for?"
            value={item?.audience ?? 'adults'}
            options={[['adults', 'Adults'], ['kids', 'Kids'], ['all', 'Everyone']]}
          />
          <Choose
            name="giType"
            label="Gi or No-Gi?"
            value={item?.giType ?? 'gi'}
            options={[['gi', 'Gi'], ['no_gi', 'No-Gi'], ['gi_no_gi', 'Gi or No-Gi'], ['none', 'Neither']]}
          />
        </div>
      </details>

      {state.error ? (
        <p role="alert" className="rounded-xl border border-red-500/40 px-3 py-2 text-sm text-red-300">
          {state.error}
        </p>
      ) : null}

      {item?.seriesId ? (
        <div className="space-y-2">
          <p className="font-medium text-white">Change which classes?</p>
          <div className="flex flex-wrap gap-2">
            <Submit name="scope" value="one" saving={saving}>{`Just ${formatDay(item.date)}`}</Submit>
            <Submit name="scope" value="all" saving={saving}>{`Every class from ${formatDay(item.date).split(', ')[1]} on`}</Submit>
          </div>
        </div>
      ) : (
        <Submit saving={saving}>{item ? 'Save changes' : 'Add class'}</Submit>
      )}
    </form>
  );
}

function Submit({ saving, children, ...rest }: { saving: boolean; children: string; name?: string; value?: string }) {
  return (
    <button
      type="submit"
      disabled={saving}
      {...rest}
      className="min-h-12 rounded-xl bg-gold px-5 py-3 text-sm font-semibold text-ink disabled:opacity-60"
    >
      {children}
    </button>
  );
}

function Choose({ name, label, value, options }: { name: string; label: string; value: string; options: string[][] }) {
  return (
    <label className="block text-sm">
      <span className="text-mute">{label}</span>
      <select name={name} defaultValue={value} className={box}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
