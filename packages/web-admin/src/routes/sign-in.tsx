/**
 * Admin's sign-in page (`/admin/sign-in`), where signing in that didn't work comes back to (`?error=`, from
 * `routers/auth`), saying why, with the way to try again. Someone already signed in is offered the dashboard.
 *
 * @module routes/sign-in
 */

import { useDocumentTitle } from '@raineworks/ui/blocks/page';
import { Button } from '@raineworks/ui/components/button';
import { SignInButton, SignInPanel } from '@raineworks/web-admin/components/sign-in-panel';
import { sessionQuery, signInErrorMessage, signInHref } from '@raineworks/web-admin/lib/admin';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowRightIcon } from 'lucide-react';

const route = getRouteApi('/sign-in');

export function SignInPage() {
	useDocumentTitle('Sign in');
	const { error } = route.useSearch();
	const session = useQuery(sessionQuery());
	// Signed in after all (the error is from an earlier try, or the link was kept): nothing went wrong to say.
	const message = session.data ? null : signInErrorMessage(error);
	return (
		<SignInPanel
			message={message}
			action={
				session.data ? (
					<Button asChild size="lg" className="w-full">
						<Link to="/">
							Go to the dashboard
							<ArrowRightIcon />
						</Link>
					</Button>
				) : (
					<SignInButton href={signInHref('/admin')} />
				)
			}
		/>
	);
}
