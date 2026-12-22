/**
 * Writing or changing an announcement: what it says, its tone and link; when it shows (from when, until when, how
 * often again); and beside it, the banner as the site will show it and when. Checked by the server's own rules as it's
 * typed. Times are by the clock in the announcement's time zone: the writer's, for a new one.
 *
 * @module components/announcement-form
 */

import {
	ANNOUNCEMENT_LIMITS,
	ANNOUNCEMENT_REPEATS,
	ANNOUNCEMENT_TONES,
	type AnnouncementRepeat,
	type AnnouncementTone,
	type ScheduledAnnouncement,
} from '@raineworks/tools/announcement';
import { showingAt, upcomingShowings } from '@raineworks/tools/announcement-schedule';
import { AnnouncementBar } from '@raineworks/ui/blocks/announcement';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { Input } from '@raineworks/ui/components/input';
import { Label } from '@raineworks/ui/components/label';
import { Textarea } from '@raineworks/ui/components/textarea';
import { api, errorMessage, queryClient } from '@raineworks/ui/lib/api';
import { cn } from '@raineworks/ui/lib/utils';
import { useNow } from '@raineworks/web-admin/components/time-ago';
import { call } from '@raineworks/web-admin/lib/admin';
import {
	type Draft,
	momentIn,
	problems,
	toDraft,
	toggleDay,
	toRequest,
	WEEKDAYS,
	withRepeat,
	withStart,
} from '@raineworks/web-admin/lib/announcements';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { toast } from 'sonner';
import '@raineworks/tools/prototypes';

const TONE_LABELS: Record<AnnouncementTone, string> = { info: 'News', success: 'Good news', warning: 'Heads-up' };

const REPEAT_LABELS: Record<AnnouncementRepeat, string> = {
	daily: 'Daily',
	weekly: 'Weekly',
	monthly: 'Monthly',
	yearly: 'Yearly',
};

/** How many showings to come the form lists. */
const PREVIEWED = 3;

/** Today's date in `timeZone`, as a wall-clock one (`sv` writes a date as YYYY-MM-DD). */
const todayIn = (timeZone: string): string => new Intl.DateTimeFormat('sv', { timeZone }).format(new Date());

/** A line under a field: what's wrong with it, or what it's for. */
function Help({ id, problem, children }: { id: string; problem?: string; children?: ReactNode }) {
	if (!problem && !children) return null;
	return (
		<p id={id} className={cn('text-xs text-pretty', problem ? 'text-destructive' : 'text-muted-foreground')}>
			{problem ?? children}
		</p>
	);
}

/** One choice of a few, side by side. */
function Choice<T extends string | null>({
	legend,
	value,
	options,
	onChange,
}: {
	legend: string;
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}) {
	const name = useId();
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-2 text-sm font-medium">{legend}</legend>
			<div className="inline-flex flex-wrap gap-1 self-start rounded-lg bg-muted p-1">
				{options.map((option) => (
					<label
						key={option.label}
						className="inline-flex min-h-9 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring"
					>
						<input
							type="radio"
							name={name}
							value={option.value ?? ''}
							checked={option.value === value}
							onChange={() => onChange(option.value)}
							className="sr-only"
						/>
						{option.label}
					</label>
				))}
			</div>
		</fieldset>
	);
}

/** The days a weekly one shows on. */
function DayPicker({
	days,
	problem,
	onChange,
}: {
	days: number[];
	problem?: string;
	onChange: (days: number[]) => void;
}) {
	const id = useId();
	return (
		<fieldset className="flex flex-col gap-2" aria-describedby={problem ? id : undefined}>
			<legend className="mb-2 text-sm font-medium">On</legend>
			<div className="flex flex-wrap gap-1.5">
				{WEEKDAYS.map((name, index) => (
					<label
						key={name}
						className="inline-flex min-h-10 min-w-11 cursor-pointer items-center justify-center rounded-md border px-2 text-sm font-medium text-muted-foreground has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring md:min-h-9"
					>
						<input
							type="checkbox"
							checked={days.includes(index + 1)}
							onChange={() => onChange(toggleDay(days, index + 1))}
							aria-label={name}
							className="sr-only"
						/>
						<span aria-hidden="true">{name.slice(0, 3)}</span>
					</label>
				))}
			</div>
			<Help id={id} problem={problem} />
		</fieldset>
	);
}

/**
 * When a valid draft will show: now, and its next few times. Says so when it's already over. Nothing in a browser
 * without `Temporal`: the list says it once it's saved, from the server.
 */
function WhenItShows({ request, now }: { request: ScheduledAnnouncement; now: number }) {
	if (now === 0 || typeof Temporal === 'undefined') return null;
	const at = new Date(now);
	const current = showingAt(request, at);
	const next = upcomingShowings(request, at, PREVIEWED);
	const moment = (date: Date) => momentIn(date.toISOString(), request.timeZone);
	return (
		<div className="flex flex-col gap-1 text-sm">
			<h3 className="font-medium">When it shows</h3>
			{!current && next.isEmpty() && (
				<p className="text-destructive">Never: that time has passed. Pick a later one to show it.</p>
			)}
			<ul className="flex flex-col gap-1 text-muted-foreground">
				{current && <li>Now, until {current.endsAt ? moment(current.endsAt) : 'it’s deleted'}</li>}
				{next.map(({ startsAt, endsAt }) => (
					<li key={startsAt?.toISOString()}>
						{startsAt && moment(startsAt)} until {endsAt ? moment(endsAt) : 'it’s deleted'}
					</li>
				))}
				{request.repeat && next.length === PREVIEWED && <li>And so on</li>}
			</ul>
		</div>
	);
}

/** The form, from `announcement`, or empty for a new one (`null`). `onDone` closes it, saved or not. */
export function AnnouncementForm({
	announcement,
	onDone,
}: {
	announcement: (ScheduledAnnouncement & { id: string }) | null;
	onDone: () => void;
}) {
	const ids = useId();
	const now = useNow();
	const [draft, setDraft] = useState<Draft>(() => toDraft(announcement));
	const [touched, setTouched] = useState(false);
	const request = toRequest(draft);
	const errors = problems(draft);
	const valid = Object.keys(errors).isEmpty();
	const shown = touched ? errors : {};
	const update = (changes: Partial<Draft>) => setDraft((previous) => ({ ...previous, ...changes }));

	const save = useMutation({
		mutationFn: () =>
			announcement
				? call(api.api.admin.announcements[':id'].$put({ param: { id: announcement.id }, json: request }))
				: call(api.api.admin.announcements.$post({ json: request })),
		onSuccess: async ({ announcement: saved }) => {
			toast.success(saved.state === 'showing' ? 'The announcement is on the site.' : 'The announcement is saved.');
			await queryClient.invalidateQueries({ queryKey: ['admin'], refetchType: 'active' });
			onDone();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const submit = (event: FormEvent) => {
		event.preventDefault();
		setTouched(true);
		if (valid) save.mutate();
	};
	const repeatTo = (repeat: AnnouncementRepeat | null) =>
		setDraft((previous) => withRepeat(previous, repeat, todayIn(previous.timeZone)));

	return (
		<div className="grid items-start gap-6 lg:grid-cols-2">
			<Card>
				<CardHeader>
					<CardTitle>
						<h2>{announcement ? 'Change it' : 'Write one'}</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={submit} noValidate className="flex flex-col gap-5">
						<div className="flex flex-col gap-2">
							<Label htmlFor={`${ids}-text`}>What it says</Label>
							<Textarea
								id={`${ids}-text`}
								value={draft.text}
								onChange={(event) => update({ text: event.target.value.replace(/\s*\n\s*/g, ' ') })}
								maxLength={ANNOUNCEMENT_LIMITS.text}
								rows={3}
								aria-invalid={shown.text ? true : undefined}
								aria-describedby={`${ids}-text-help`}
							/>
							<Help id={`${ids}-text-help`} problem={shown.text}>
								{draft.text.trim().length} of {ANNOUNCEMENT_LIMITS.text} characters: a line or two on a phone.
							</Help>
						</div>

						<Choice
							legend="Tone"
							value={draft.tone}
							options={ANNOUNCEMENT_TONES.map((value) => ({ value, label: TONE_LABELS[value] }))}
							onChange={(tone) => update({ tone })}
						/>

						<div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${ids}-href`}>Link (optional)</Label>
								<Input
									id={`${ids}-href`}
									value={draft.href}
									onChange={(event) => update({ href: event.target.value })}
									placeholder="/projects/ha-slate"
									inputMode="url"
									autoComplete="off"
									aria-invalid={shown.href ? true : undefined}
									aria-describedby={`${ids}-href-help`}
								/>
								<Help id={`${ids}-href-help`} problem={shown.href}>
									A page of the site, or an https:// address.
								</Help>
							</div>
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${ids}-link-text`}>Link text</Label>
								<Input
									id={`${ids}-link-text`}
									value={draft.linkText}
									onChange={(event) => update({ linkText: event.target.value })}
									placeholder="Read more"
									maxLength={ANNOUNCEMENT_LIMITS.linkText}
									aria-invalid={shown.linkText ? true : undefined}
									aria-describedby={`${ids}-link-text-help`}
								/>
								<Help id={`${ids}-link-text-help`} problem={shown.linkText} />
							</div>
						</div>

						<div className="flex flex-col gap-5 border-t pt-5">
							<div className="grid gap-4 sm:grid-cols-2">
								<div className="flex min-w-0 flex-col gap-2">
									<Label htmlFor={`${ids}-starts`}>{draft.repeat ? 'First shows' : 'Show from'}</Label>
									<Input
										id={`${ids}-starts`}
										type="datetime-local"
										max="2099-12-31T23:59"
										value={draft.startsAt}
										onChange={(event) => {
											const startsAt = event.target.value;
											setDraft((previous) => withStart(previous, startsAt, todayIn(previous.timeZone)));
										}}
										aria-invalid={shown.startsAt ? true : undefined}
										aria-describedby={`${ids}-starts-help`}
									/>
									<Help id={`${ids}-starts-help`} problem={shown.startsAt}>
										{draft.repeat ? null : 'Empty shows it at once.'}
									</Help>
								</div>
								<div className="flex min-w-0 flex-col gap-2">
									<Label htmlFor={`${ids}-ends`}>Show until</Label>
									<Input
										id={`${ids}-ends`}
										type="datetime-local"
										min={draft.startsAt || undefined}
										max="2099-12-31T23:59"
										value={draft.endsAt}
										onChange={(event) => update({ endsAt: event.target.value })}
										aria-invalid={shown.endsAt ? true : undefined}
										aria-describedby={`${ids}-ends-help`}
									/>
									<Help id={`${ids}-ends-help`} problem={shown.endsAt}>
										{draft.repeat ? 'Each time shows for as long as the first.' : 'Empty keeps it until you delete it.'}
									</Help>
								</div>
							</div>

							<Choice
								legend="Repeat"
								value={draft.repeat}
								options={[
									{ value: null, label: 'Never' },
									...ANNOUNCEMENT_REPEATS.map((value) => ({ value, label: REPEAT_LABELS[value] })),
								]}
								onChange={repeatTo}
							/>
							{draft.repeat === 'weekly' && (
								<DayPicker
									days={draft.repeatDays}
									problem={shown.repeatDays}
									onChange={(repeatDays) => update({ repeatDays })}
								/>
							)}
							{draft.repeat && (
								<div className="flex min-w-0 flex-col gap-2 sm:max-w-1/2 sm:pr-2">
									<Label htmlFor={`${ids}-repeat-until`}>Stop repeating after (optional)</Label>
									<Input
										id={`${ids}-repeat-until`}
										type="date"
										min={draft.startsAt.slice(0, 10) || undefined}
										max="2099-12-31"
										value={draft.repeatUntil}
										onChange={(event) => update({ repeatUntil: event.target.value })}
										aria-invalid={shown.repeatUntil ? true : undefined}
										aria-describedby={`${ids}-repeat-until-help`}
									/>
									<Help id={`${ids}-repeat-until-help`} problem={shown.repeatUntil}>
										The last day it may come on.
									</Help>
								</div>
							)}
							<p className="text-xs text-muted-foreground">Times are in {draft.timeZone.replaceAll('_', ' ')} time.</p>
						</div>

						<div className="flex flex-wrap gap-2">
							<Button type="submit" disabled={save.isPending}>
								{announcement ? 'Save changes' : draft.startsAt ? 'Schedule it' : 'Put it on the site'}
							</Button>
							<Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
								Cancel
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>

			<section aria-labelledby={`${ids}-preview`} className="flex flex-col gap-4">
				<h2 id={`${ids}-preview`} className="text-sm font-medium text-muted-foreground">
					How the site shows it
				</h2>
				{draft.text.trim().isEmpty() ? (
					<p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
						The preview shows once there’s something to say.
					</p>
				) : (
					<div className="overflow-hidden rounded-xl border bg-background">
						{/* The bottom of the site's header, so the banner is seen hanging from it. */}
						<div aria-hidden="true" className="h-3 border-b border-border/60" />
						<AnnouncementBar
							announcement={{
								text: draft.text.trim(),
								tone: draft.tone,
								href: errors.href ? null : request.href,
								linkText: request.linkText,
							}}
							onDismiss={() => {}}
							className="last:border-b-0"
						/>
					</div>
				)}
				{valid && <WhenItShows request={request} now={now} />}
				<p className="text-xs text-pretty text-muted-foreground">
					It hangs under the header of every page of the site, within a minute of when it’s due. One shows at a time:
					the one that came on last, and the one before it comes back after. Each visitor can dismiss it; one that
					repeats shows again the next time.
				</p>
			</section>
		</div>
	);
}
