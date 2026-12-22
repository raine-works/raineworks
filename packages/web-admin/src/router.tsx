/**
 * Admin zone (`/admin`): the back office, for whoever signs in with a raineworks account (`routers/auth`).
 *
 * ```
 * /admin                 the dashboard: new messages, the announcement, the latest activity
 * /admin/messages        the contact form's messages, by state (`?status=new|read|archived`)
 * /admin/messages/<id>   a message: reply, archive, mark new, delete
 * /admin/announcements   the notices on every page of the site, and when each shows
 * /admin/activity        what admin did
 * /admin/status          what's running, what's set up, the caches
 * /admin/sign-in         signing in, and why it didn't work (`?error=`)
 * ```
 *
 * Every page is prerendered as admin's frame (no one is signed in at build time) and asks the server who is
 * (`components/admin-shell`). None is for search engines (`noindex`, and out of the sitemap). Every page but the
 * dashboard loads lazily.
 *
 * @module router
 */

import { ZONES } from '@raineworks/tools/zones';
import type { RouterContext } from '@raineworks/ui/app/root';
import { NotFoundPage } from '@raineworks/ui/blocks/full-page';
import { RouteError } from '@raineworks/ui/blocks/route-error';
import { queryClient } from '@raineworks/ui/lib/api';
import type { PageHead } from '@raineworks/ui/lib/head';
import { AdminShell } from '@raineworks/web-admin/components/admin-shell';
import { MESSAGE_STATUSES } from '@raineworks/web-admin/lib/admin';
import { DashboardPage } from '@raineworks/web-admin/routes/dashboard';
import {
	createRootRouteWithContext,
	createRoute,
	createRouter,
	lazyRouteComponent,
	Outlet,
} from '@tanstack/react-router';
import { z } from 'zod';

/** Every admin page's head: its title, and that it isn't for search engines or the sitemap. */
const head = (title: string, description: string): PageHead => ({ title, description, noindex: true, unlisted: true });

const rootRoute = createRootRouteWithContext<RouterContext>()({
	component: function AdminZoneShell() {
		return (
			<AdminShell>
				<Outlet />
			</AdminShell>
		);
	},
	notFoundComponent: NotFoundPage,
});

const dashboardRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/',
	staticData: { head: head('Admin', 'The raineworks.com back office.') },
	component: DashboardPage,
});

const messagesRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/messages',
	staticData: { head: head('Messages', 'The contact form’s messages.') },
	validateSearch: z.object({ status: z.enum(MESSAGE_STATUSES).optional().catch(undefined) }),
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/messages'), 'MessagesPage'),
});

const messageRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/messages/$id',
	staticData: { head: head('Message', 'A message from the contact form.') },
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/message'), 'MessagePage'),
});

const announcementsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/announcements',
	staticData: { head: head('Announcements', 'The notices on every page of the site, and when each shows.') },
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/announcements'), 'AnnouncementsPage'),
});

const activityRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/activity',
	staticData: { head: head('Activity', 'What admin did.') },
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/activity'), 'ActivityPage'),
});

const statusRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/status',
	staticData: { head: head('Status', 'What’s running, and what it’s set up with.') },
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/status'), 'StatusPage'),
});

const signInRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: '/sign-in',
	staticData: { head: head('Sign in', 'Sign in to the raineworks.com back office.') },
	validateSearch: z.object({ error: z.string().max(40).optional().catch(undefined) }),
	component: lazyRouteComponent(() => import('@raineworks/web-admin/routes/sign-in'), 'SignInPage'),
});

export const router = createRouter({
	routeTree: rootRoute.addChildren([
		dashboardRoute,
		messagesRoute,
		messageRoute,
		announcementsRoute,
		activityRoute,
		statusRoute,
		signInRoute,
	]),
	basepath: ZONES.admin.basepath,
	context: { queryClient },
	defaultPreload: 'intent',
	// A page that throws shows what went wrong with Retry (Reload when it's from the build before), never TanStack's own.
	defaultErrorComponent: RouteError,
	defaultPreloadStaleTime: 0,
});

declare module '@tanstack/react-router' {
	interface Register {
		router: typeof router;
	}
}
