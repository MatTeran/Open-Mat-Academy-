'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { AttendanceStatus, CoachClass, CreateClassInput } from '@openmat/shared/types';

import { requireCoachSession } from '@/lib/auth/session';
import { permissions } from '@/lib/auth/permissions';
import { getCoachWebDataFor } from '@/lib/data';
import { recordAudit } from '@/lib/audit';
import { canCoachAtAcademy } from '@openmat/shared/auth/membership';

/**
 * Coach-tier access to THIS class: the class must exist and belong to an
 * academy where the signed-in user holds a coach-tier membership.
 */
async function requireClassAccess(classId: string) {
  const session = await requireCoachSession();
  if (!permissions.canManageClasses(session.user)) {
    throw new Error('Not authorized.');
  }
  const data = await getCoachWebDataFor(session);
  const cls = classId ? await data.classes.getById(classId) : null;
  if (!cls || !canCoachAtAcademy(session.memberships, cls.academyId ?? session.academyId)) {
    throw new Error('Class not found.');
  }
  return { session, data, cls };
}

const CHECKED_IN = ['present', 'late', 'visitor', 'walk_in'];

function checkInPage(classId: string, error?: string) {
  const query = new URLSearchParams({ classId });
  if (error) {
    query.set('error', error);
  }
  return `/check-in?${query.toString()}`;
}

/**
 * Manual check-in from the Check-In page. Writes real attendance through the
 * coach's own session. A member who already has a row for this class (for
 * example a reservation) has that row updated instead of getting a second one.
 */
export async function checkInAction(formData: FormData) {
  const classId = String(formData.get('classId') ?? '');
  const { data } = await requireClassAccess(classId);
  const memberId = String(formData.get('memberId') ?? '') || null;
  const memberName = String(formData.get('memberName') ?? '').trim();
  const memberEmail = String(formData.get('memberEmail') ?? '') || null;
  const status = String(formData.get('status') ?? 'present') as Extract<
    AttendanceStatus,
    'present' | 'late' | 'visitor' | 'walk_in'
  >;
  if (!CHECKED_IN.includes(status)) {
    redirect(checkInPage(classId, 'failed'));
  }
  if (!memberName) {
    redirect(checkInPage(classId, 'name'));
  }
  const isFirstVisit = formData.get('isFirstVisit') === 'on';

  let failed = false;
  try {
    const existing = await data.attendance.listByClass(classId);
    const match = existing.find((item) =>
      memberId
        ? item.memberId === memberId
        : !item.memberId && item.memberName.toLowerCase() === memberName.toLowerCase(),
    );
    if (match && CHECKED_IN.includes(match.status)) {
      // Already checked in: nothing to do.
    } else if (match) {
      await data.attendance.updateStatus(match.id, status);
    } else {
      await data.attendance.checkIn({
        classId,
        memberId,
        memberName,
        memberEmail,
        status,
        isFirstVisit,
      });
    }
  } catch (error) {
    console.error('[coach-web] check-in failed', error);
    failed = true;
  }

  revalidatePath(`/schedule/${classId}`);
  revalidatePath('/check-in');
  revalidatePath('/command-center');
  if (failed) {
    redirect(checkInPage(classId, 'failed'));
  }
}

export async function updateAttendanceStatusAction(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status')) as AttendanceStatus;
  const classId = String(formData.get('classId') ?? '');
  const { data } = await requireClassAccess(classId);
  // The attendance record must belong to this class.
  const records = await data.attendance.listByClass(classId);
  if (!records.some((record) => record.id === id)) {
    throw new Error('Attendance record not found.');
  }
  await data.attendance.updateStatus(id, status);
  revalidatePath(`/schedule/${classId}`);
  revalidatePath('/check-in');
  revalidatePath('/command-center');
}

export async function cancelClassAction(formData: FormData) {
  const classId = String(formData.get('classId') ?? '');
  const { session, data, cls } = await requireClassAccess(classId);
  const everyLater = formData.get('scope') === 'all' && Boolean(cls.seriesId);
  if (everyLater) {
    await data.classes.stopFrom(classId);
  } else {
    await data.classes.cancel(classId);
  }
  revalidatePath('/schedule');
  revalidatePath('/check-in');
  await recordAudit({
    academyId: cls.academyId ?? session.academyId,
    actorId: session.user.id,
    actorName: session.user.fullName ?? 'Coach',
    action: 'class_cancellation',
    targetType: 'class',
    targetId: classId,
    previous: { status: 'scheduled' },
    next: { status: 'cancelled', every_later_class: everyLater },
  });
  redirect('/schedule');
}

export interface ClassFormState {
  error?: string;
}

/** The class as typed in the form, or what's wrong with it. */
function readClass(formData: FormData): CreateClassInput | string {
  const text = (name: string) => String(formData.get(name) ?? '').trim();
  const level = text('level') as CreateClassInput['level'];
  const input: CreateClassInput = {
    title: text('title'),
    date: text('date') || text('today'),
    startTime: text('startTime').slice(0, 5),
    endTime: text('endTime').slice(0, 5),
    instructorName: text('instructorName'),
    giType: (text('giType') || 'gi') as CreateClassInput['giType'],
    level: level || 'adult_bjj',
    audience: (text('audience') || 'adults') as CreateClassInput['audience'],
    capacity: Number(text('capacity') || 20),
    isOpenMat: level === 'open_mat',
    isSeminar: level === 'seminar',
    recurrence: 'none',
  };
  if (!input.title) return 'Give the class a name.';
  if (!input.instructorName) return 'Who’s teaching?';
  if (!/^\d\d:\d\d$/.test(input.startTime) || !/^\d\d:\d\d$/.test(input.endTime)) return 'Pick a start and end time.';
  if (input.endTime <= input.startTime) return 'The class has to end after it starts.';
  if (!/^\d{4}-\d\d-\d\d$/.test(input.date)) return 'Pick a day.';
  if (!Number.isInteger(input.capacity) || input.capacity < 1) return 'Class size has to be a number above zero.';
  return input;
}

const NOT_SAVED = 'That didn’t save. Please try again.';

export async function createClassAction(_state: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const session = await requireCoachSession();
  if (!permissions.canManageClasses(session.user)) {
    throw new Error('Not authorized.');
  }
  const input = readClass(formData);
  if (typeof input === 'string') {
    return { error: input };
  }
  const weekly = formData.get('repeat') === 'weekly';
  const days = formData.getAll('days').map(Number).filter((day) => day >= 1 && day <= 7);
  if (weekly && days.length === 0) {
    return { error: 'Pick at least one day.' };
  }
  const meta = {
    instructorId: session.user.id,
    academyId: session.academyId,
    locationId: session.locationId,
  };
  try {
    const data = await getCoachWebDataFor(session);
    if (weekly) {
      await data.classes.createWeekly(input, days, meta);
    } else {
      await data.classes.create(input, meta);
    }
  } catch (error) {
    console.error('[coach-web] adding a class failed', error);
    return { error: NOT_SAVED };
  }
  revalidatePath('/schedule');
  redirect('/schedule');
}

export async function updateClassAction(_state: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const classId = String(formData.get('classId') ?? '');
  const { data, cls } = await requireClassAccess(classId);
  const input = readClass(formData);
  if (typeof input === 'string') {
    return { error: input };
  }
  // Only what changed, so other days keep their own edits.
  const changes = Object.fromEntries(
    Object.entries(input).filter(([key, value]) => key !== 'recurrence' && value !== cls[key as keyof CoachClass]),
  ) as Partial<CreateClassInput>;
  const everyLater = formData.get('scope') === 'all' && Boolean(cls.seriesId);
  if (everyLater && changes.date) {
    return { error: 'To move one class to another day, choose “Just” that day.' };
  }
  try {
    if (everyLater) {
      await data.classes.updateFrom(classId, changes);
    } else if (Object.keys(changes).length > 0) {
      await data.classes.update(classId, changes);
    }
  } catch (error) {
    console.error('[coach-web] changing a class failed', error);
    return { error: NOT_SAVED };
  }
  revalidatePath('/schedule');
  revalidatePath(`/schedule/${classId}`);
  redirect(`/schedule/${classId}`);
}
