/**
 * The site's announcements (`/admin/announcements`): every notice for the site's pages, when each shows and where it is
 * now; writing one, changing one (`components/announcement-form`) and deleting one, after saying what that does.
 *
 * @module routes/announcements
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Badge } from '@raineworks/ui/components/badge';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent } from '@raineworks/ui/components/card';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@raineworks/ui/components/dialog';
import { api, errorMessage, queryClient } from '@raineworks/ui/lib/api';
import { AnnouncementForm } from '@raineworks/web-admin/components/announcement-form';
import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import { announcementsQuery, type AnnouncementView, call } from '@raineworks/web-admin/lib/admin';
import { describeSchedule, localTimeZone, momentIn } from '@raineworks/web-admin/lib/announcements';
import { useMutation, useQuery } from '@tanstack/react-query';
import { PencilIcon, PlusIcon, RepeatIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import '@raineworks/tools/prototypes';

const STATE_LABELS: Record<AnnouncementView['state'], string> = {
	showing: 'On the site',
	behind: 'Behind another',
	scheduled: 'Scheduled',
	over: 'Over',
};

/** What comes next for an announcement: when it comes off, or on; nothing for one that's over or simply stays. */
function nextChange({ state, current, next, timeZone }: AnnouncementView): string | null {
	if (state === 'behind') return 'It shows once the one on the site now is done.';
	if (current?.endsAt) return `Comes off ${momentIn(current.endsAt, timeZone)}.`;
	if (next?.startsAt) return `Next shows ${momentIn(next.startsAt, timeZone)}.`;
	return null;
}

/** Deleting, once it's been said what that does. */
function DeleteButton({ announcement }: { announcement: AnnouncementView }) {
	const [open, setOpen] = useState(false);
	const remove = useMutation({
		mutationFn: () => call(api.api.admin.announcements[':id'].$delete({ param: { id: announcement.id } })),
		onSuccess: async () => {
			setOpen(false);
			toast.success('Announcement deleted.');
			await queryClient.invalidateQueries({ queryKey: ['admin'], refetchType: 'active' });
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	return (
		<>
			<Button variant="outline" size="sm" className="text-destructive" onClick={() => setOpen(true)}>
				<Trash2Icon />
				Delete
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete this announcement?</DialogTitle>
						<DialogDescription>
							{announcement.state === 'showing' ? 'It comes off the site within a minute' : 'It won’t show again'}
							{announcement.repeat ? ', and stops repeating' : ''}: “{announcement.text}”
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<DialogClose asChild>
							<Button variant="outline">Keep it</Button>
						</DialogClose>
						<Button variant="destructive" onClick={() => remove.mutate()} disabled={remove.isPending}>
							Delete it
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}

/** One announcement: where it is, what it says, when it shows, and what to do with it. */
function AnnouncementItem({ announcement, onEdit }: { announcement: AnnouncementView; onEdit: () => void }) {
	const change = nextChange(announcement);
	return (
		<Card>
			<CardContent className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					<Badge
						variant={announcement.state === 'showing' ? 'default' : 'outline'}
						className={announcement.state === 'showing' ? undefined : 'text-muted-foreground'}
					>
						{STATE_LABELS[announcement.state]}
					</Badge>
					{announcement.repeat && (
						<Badge variant="outline" className="text-muted-foreground">
							<RepeatIcon aria-hidden="true" />
							Repeats
						</Badge>
					)}
				</div>
				<p className="font-medium text-pretty break-words">{announcement.text}</p>
				<div className="flex flex-col gap-1 text-sm text-pretty text-muted-foreground">
					<p>{describeSchedule(announcement, localTimeZone())}</p>
					{change && <p>{change}</p>}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button variant="outline" size="sm" onClick={onEdit}>
						<PencilIcon />
						Change
					</Button>
					<DeleteButton announcement={announcement} />
					<p className="text-xs text-muted-foreground sm:ml-auto">
						<span className="break-all">{announcement.updatedBy}</span>, <TimeAgo iso={announcement.updatedAt} />
					</p>
				</div>
			</CardContent>
		</Card>
	);
}

export function AnnouncementsPage() {
	const query = useQuery(announcementsQuery());
	/** What's in the form: a new one, one being changed, or nothing (the list). */
	const [editing, setEditing] = useState<AnnouncementView | 'new' | null>(null);
	return (
		<Page title="Announcements" description="Short notices on every page of the site, now or when they’re due.">
			{editing ? (
				<AnnouncementForm announcement={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
			) : (
				<>
					<Button className="self-start" onClick={() => setEditing('new')}>
						<PlusIcon />
						New announcement
					</Button>
					<QueryState
						query={{ ...query, data: query.data?.announcements }}
						isEmpty={(announcements) => announcements.isEmpty()}
						empty={<p className="py-6 text-muted-foreground">None yet: the site shows no notice.</p>}
					>
						{(announcements) => (
							<ul className="flex flex-col gap-4">
								{announcements.map((announcement) => (
									<li key={announcement.id}>
										<AnnouncementItem announcement={announcement} onEdit={() => setEditing(announcement)} />
									</li>
								))}
							</ul>
						)}
					</QueryState>
				</>
			)}
		</Page>
	);
}
