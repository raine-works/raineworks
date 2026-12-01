/**
 * Admin's sign-in page (`/admin/sign-in`), where signing in that didn't work comes back to (`?error=`, from
 * `routers/auth`), saying why, with the way to try again. Someone already signed in is offered the dashboard.
 *
 * @module routes/sign-in
 */

import { useDocumentTitle } from '@raineworks/ui/blocks/page';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { sessionQuery, signInErrorMessage, signInHref } from '@raineworks/web-admin/lib/admin';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { LogInIcon } from 'lucide-react';

const route = getRouteApi('/sign-in');

export function SignInPage() {
	useDocumentTitle('Sign in');
	const { error } = route.useSearch();
	const session = useQuery(sessionQuery());
	// Signed in after all (the error is from an earlier try, or the link was kept): nothing went wrong to say.
	const message = session.data ? null : signInErrorMessage(error);
	return (
		<div className="mx-auto flex max-w-md flex-col py-10">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1 className="text-xl">Sign in to admin</h1>
					</CardTitle>
					<CardDescription>Messages, the announcement and the site’s status, for the raineworks team.</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
					{message && (
						<p role="alert" className="rounded-lg border border-l-4 border-l-destructive px-3 py-2 text-sm text-pretty">
							{message}
						</p>
					)}
					{session.data ? (
						<Button asChild className="w-full">
							<Link to="/">Go to the dashboard</Link>
						</Button>
					) : (
						<Button asChild className="w-full">
							<a href={signInHref('/admin')}>
								<LogInIcon />
								Sign in with Google Workspace
							</a>
						</Button>
					)}
				</CardContent>
			</Card>
		</div>
	);
}
