/**
 * One message (`/admin/messages/<id>`): who sent it and when, what it says, and what to do with it: reply (in Gmail,
 * the team's mail, or the device's mail app; or copy the address),
 * mark it new again, archive it (or bring it back), or delete it, after saying so. Opening a new one marks it read.
 *
 * @module routes/message
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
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
import { StatusBadge } from '@raineworks/web-admin/components/status-badge';
import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import { call, messageQuery, type MessageStatus, replyLinks } from '@raineworks/web-admin/lib/admin';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import {
	ArchiveIcon,
	ArchiveRestoreIcon,
	ArrowLeftIcon,
	CopyIcon,
	MailIcon,
	MailOpenIcon,
	Trash2Icon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const route = getRouteApi('/messages/$id');

/** Every query a message's change shows in: its own, the lists, the dashboard's counts, the activity log. */
const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'], refetchType: 'active' });

function NotFound() {
	return (
		<div className="flex flex-col items-start gap-3">
			<p className="text-muted-foreground">There’s no such message: it may have been deleted.</p>
			<Button asChild variant="outline">
				<Link to="/messages">Back to the messages</Link>
			</Button>
		</div>
	);
}

/** Copies the sender's address, for replying from anywhere else. */
function CopyAddress({ email }: { email: string }) {
	const copy = () =>
		void navigator.clipboard.writeText(email).then(
			() => toast.success('Address copied.'),
			() => toast.error('Couldn’t copy the address: select it above instead.'),
		);
	return (
		<Button variant="outline" onClick={copy}>
			<CopyIcon />
			Copy address
		</Button>
	);
}

/** Deleting, once it's been said what that does. */
function DeleteButton({ id, name }: { id: string; name: string }) {
	const navigate = useNavigate();
	const [open, setOpen] = useState(false);
	const remove = useMutation({
		mutationFn: () => call(api.api.admin.messages[':id'].$delete({ param: { id } })),
		onSuccess: async () => {
			setOpen(false);
			toast.success('Message deleted.');
			await refresh();
			await navigate({ to: '/messages' });
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	return (
		<>
			<Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}>
				<Trash2Icon />
				Delete
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete {name}’s message?</DialogTitle>
						<DialogDescription>
							It’s gone for good: the activity log keeps only that it was deleted, and who it was from.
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

export function MessagePage() {
	const { id } = route.useParams();
	const query = useQuery(messageQuery(id));
	const move = useMutation({
		mutationFn: (status: MessageStatus) =>
			call(api.api.admin.messages[':id'].$patch({ param: { id }, json: { status } })),
		onSuccess: (data) => {
			queryClient.setQueryData(messageQuery(id).queryKey, data);
			void refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const status = query.data?.message.status;
	const { mutate } = move;
	// Opening a new message marks it read: what's been seen isn't new. Once per message opened, so marking it new
	// again keeps it new.
	const markedRead = useRef<string | null>(null);
	useEffect(() => {
		if (status !== 'new' || markedRead.current === id) return;
		markedRead.current = id;
		mutate('read');
	}, [status, id, mutate]);
	return (
		<div className="flex flex-col gap-8">
			<Link
				to="/messages"
				className="-mb-4 inline-flex items-center gap-1.5 self-start item-link text-sm font-medium text-muted-foreground"
			>
				<ArrowLeftIcon className="size-4" />
				Messages
			</Link>
			<QueryState query={query} loading="detail" notFound={<NotFound />}>
				{({ message }) => (
					<Page title={message.name} description={<span className="break-all">{message.email}</span>}>
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
							<StatusBadge status={message.status} />
							<span>
								Sent <TimeAgo iso={message.createdAt} />
							</span>
						</div>
						<Card>
							<CardContent>
								<p className="leading-relaxed break-words whitespace-pre-wrap">{message.message}</p>
							</CardContent>
						</Card>
						<div className="flex flex-wrap gap-2">
							<Button asChild>
								<a href={replyLinks(message).gmail} target="_blank" rel="noopener noreferrer">
									<MailIcon />
									Reply in Gmail
									<span className="sr-only"> (opens in a new tab)</span>
								</a>
							</Button>
							<CopyAddress email={message.email} />
							{message.status === 'archived' ? (
								<Button variant="outline" onClick={() => move.mutate('read')} disabled={move.isPending}>
									<ArchiveRestoreIcon />
									Move to inbox
								</Button>
							) : (
								<Button variant="outline" onClick={() => move.mutate('archived')} disabled={move.isPending}>
									<ArchiveIcon />
									Archive
								</Button>
							)}
							{message.status !== 'new' && (
								<Button variant="outline" onClick={() => move.mutate('new')} disabled={move.isPending}>
									<MailOpenIcon />
									Mark as new
								</Button>
							)}
							<DeleteButton id={message.id} name={message.name} />
						</div>
						<p className="-mt-2 text-sm text-muted-foreground">
							Or reply from{' '}
							<a href={replyLinks(message).mailto} className="item-link underline underline-offset-4">
								your mail app
							</a>
							.
						</p>
						{(message.ipAddress || message.userAgent) && (
							<dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-4">
								{message.ipAddress && (
									<>
										<dt>Address</dt>
										<dd className="font-mono break-all">{message.ipAddress}</dd>
									</>
								)}
								{message.userAgent && (
									<>
										<dt>Browser</dt>
										<dd className="break-all">{message.userAgent}</dd>
									</>
								)}
							</dl>
						)}
					</Page>
				)}
			</QueryState>
		</div>
	);
}
