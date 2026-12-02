/**
 * The site's announcement (`/admin/announcement`): a short notice on every page of the site. Write it, pick its tone,
 * link it somewhere if it should, see it as the site will show it, then set it (or clear the one there is). Checked by
 * the same rules as the server's (`@raineworks/tools/announcement`) as it's typed.
 *
 * @module routes/announcement
 */

import {
	ANNOUNCEMENT_LIMITS,
	ANNOUNCEMENT_TONES,
	announcementSchema,
	type AnnouncementTone,
} from '@raineworks/tools/announcement';
import { AnnouncementBar } from '@raineworks/ui/blocks/announcement';
import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { Input } from '@raineworks/ui/components/input';
import { Label } from '@raineworks/ui/components/label';
import { Textarea } from '@raineworks/ui/components/textarea';
import { api, errorMessage, queryClient } from '@raineworks/ui/lib/api';
import { cn } from '@raineworks/ui/lib/utils';
import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import { announcementQuery, call } from '@raineworks/web-admin/lib/admin';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';

const TONE_LABELS: Record<AnnouncementTone, string> = { info: 'News', success: 'Good news', warning: 'Heads-up' };

/** What's in the form: every field as text. */
interface Draft {
	text: string;
	tone: AnnouncementTone;
	href: string;
	linkText: string;
}

/** The draft as the server takes it: blank optional fields are none. */
const toRequest = (draft: Draft) => ({
	text: draft.text,
	tone: draft.tone,
	href: draft.href.trim() || null,
	linkText: draft.linkText.trim() || null,
});

/** Every field's first problem, by field; none when it's valid. */
function problems(draft: Draft): Partial<Record<keyof Draft, string>> {
	const result = announcementSchema.safeParse(toRequest(draft));
	if (result.success) return {};
	const fields = z.flattenError(result.error).fieldErrors as Partial<Record<keyof Draft, string[]>>;
	return Object.fromEntries(Object.entries(fields).map(([field, messages]) => [field, messages?.[0]]));
}

/** Every query the announcement shows in: admin's, and the dashboard's. */
const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'], refetchType: 'active' });

/** The form, from what's set now (`initial`). Remounted when that changes, so it starts from the latest. */
function AnnouncementForm({ initial, isSet }: { initial: Draft; isSet: boolean }) {
	const ids = useId();
	const [draft, setDraft] = useState<Draft>(initial);
	const [touched, setTouched] = useState(false);
	const errors = problems(draft);
	const valid = Object.keys(errors).isEmpty();
	const shown = touched ? errors : {};
	const update = (field: keyof Draft) => (value: string) => setDraft((previous) => ({ ...previous, [field]: value }));

	const save = useMutation({
		mutationFn: () => call(api.api.admin.announcement.$put({ json: toRequest(draft) })),
		onSuccess: async () => {
			toast.success('The announcement is on the site.');
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const clear = useMutation({
		mutationFn: () => call(api.api.admin.announcement.$delete()),
		onSuccess: async () => {
			toast.success('The announcement is off the site.');
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const submit = (event: FormEvent) => {
		event.preventDefault();
		setTouched(true);
		if (valid) save.mutate();
	};

	return (
		<div className="grid items-start gap-6 lg:grid-cols-2">
			<Card>
				<CardHeader>
					<CardTitle>
						<h2>{isSet ? 'Change it' : 'Write one'}</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={submit} noValidate className="flex flex-col gap-5">
						<div className="flex flex-col gap-2">
							<Label htmlFor={`${ids}-text`}>What it says</Label>
							<Textarea
								id={`${ids}-text`}
								value={draft.text}
								onChange={(event) => update('text')(event.target.value.replace(/\s*\n\s*/g, ' '))}
								maxLength={ANNOUNCEMENT_LIMITS.text}
								rows={3}
								aria-invalid={shown.text ? true : undefined}
								aria-describedby={`${ids}-text-help`}
							/>
							<p
								id={`${ids}-text-help`}
								className={cn('text-xs', shown.text ? 'text-destructive' : 'text-muted-foreground')}
							>
								{shown.text ??
									`${draft.text.trim().length} of ${ANNOUNCEMENT_LIMITS.text} characters: a line or two on a phone.`}
							</p>
						</div>

						<fieldset className="flex flex-col gap-2">
							<legend className="mb-2 text-sm font-medium">Tone</legend>
							<div className="inline-flex flex-wrap gap-1 self-start rounded-lg bg-muted p-1">
								{ANNOUNCEMENT_TONES.map((tone) => (
									<label
										key={tone}
										className="inline-flex min-h-9 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring"
									>
										<input
											type="radio"
											name={`${ids}-tone`}
											value={tone}
											checked={draft.tone === tone}
											onChange={() => update('tone')(tone)}
											className="sr-only"
										/>
										{TONE_LABELS[tone]}
									</label>
								))}
							</div>
						</fieldset>

						<div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${ids}-href`}>Link (optional)</Label>
								<Input
									id={`${ids}-href`}
									value={draft.href}
									onChange={(event) => update('href')(event.target.value)}
									placeholder="/projects/ha-slate"
									inputMode="url"
									autoComplete="off"
									aria-invalid={shown.href ? true : undefined}
									aria-describedby={`${ids}-href-help`}
								/>
								<p
									id={`${ids}-href-help`}
									className={cn('text-xs', shown.href ? 'text-destructive' : 'text-muted-foreground')}
								>
									{shown.href ?? 'A page of the site, or an https:// address.'}
								</p>
							</div>
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${ids}-link-text`}>Link text</Label>
								<Input
									id={`${ids}-link-text`}
									value={draft.linkText}
									onChange={(event) => update('linkText')(event.target.value)}
									placeholder="Read more"
									maxLength={ANNOUNCEMENT_LIMITS.linkText}
									aria-invalid={shown.linkText ? true : undefined}
								/>
								{shown.linkText && <p className="text-xs text-destructive">{shown.linkText}</p>}
							</div>
						</div>

						<div className="flex flex-wrap gap-2">
							<Button type="submit" disabled={save.isPending}>
								{isSet ? 'Update the announcement' : 'Put it on the site'}
							</Button>
							{isSet && (
								<Button type="button" variant="outline" onClick={() => clear.mutate()} disabled={clear.isPending}>
									Take it off the site
								</Button>
							)}
						</div>
					</form>
				</CardContent>
			</Card>

			<section aria-labelledby={`${ids}-preview`} className="flex flex-col gap-3">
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
								...toRequest(draft),
								text: draft.text.trim(),
								href: valid ? toRequest(draft).href : null,
							}}
							onDismiss={() => {}}
							className="last:border-b-0"
						/>
					</div>
				)}
				<p className="text-xs text-pretty text-muted-foreground">
					It hangs under the header of every page of the site, the full width, within a minute of setting it. Each
					visitor can dismiss it; a new one shows again.
				</p>
			</section>
		</div>
	);
}

export function AnnouncementPage() {
	const query = useQuery(announcementQuery());
	return (
		<Page title="Announcement" description="A short notice on every page of the site, until it’s taken off.">
			<QueryState query={query} loading="detail">
				{({ announcement }) => (
					<div className="flex flex-col gap-4">
						{announcement && (
							<p className="text-sm text-muted-foreground">
								Set by <span className="break-all">{announcement.updatedBy}</span>{' '}
								<TimeAgo iso={announcement.updatedAt} />.
							</p>
						)}
						<AnnouncementForm
							key={announcement?.updatedAt ?? 'none'}
							isSet={announcement !== null}
							initial={{
								text: announcement?.text ?? '',
								tone: announcement?.tone ?? 'info',
								href: announcement?.href ?? '',
								linkText: announcement?.linkText ?? '',
							}}
						/>
					</div>
				)}
			</QueryState>
		</Page>
	);
}
