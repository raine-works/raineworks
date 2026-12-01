/**
 * `POST /api/contact`: the contact form (`web-marketing`'s `/contact`, and the SSH app's). A valid submission is
 * stored (`contact_messages`), with the address and browser it came from, for admin's inbox (`/admin/messages`), and
 * acknowledged with a 202. Each address may send {@link CONTACT_LIMIT} a window (429 after). The body is capped at
 * `MAX_BODY_BYTES` before it's read. The rules are `@raineworks/tools/contact`'s, the ones the form checks before it
 * sends, and the ones the API's document shows.
 *
 * @module routers/contact
 */

import { database } from '@raineworks/server/lib/db';
import { errorBody, errorResponse, invalidRequest, jsonResponse } from '@raineworks/server/lib/openapi';
import { CONTACT_LIMIT, rateLimit, rateLimited } from '@raineworks/server/lib/rate-limit';
import { clientIp, userAgent } from '@raineworks/server/lib/request';
import { validate } from '@raineworks/server/lib/validate';
import type { AppEnv } from '@raineworks/server/types';
import { CONTACT_LIMITS, contactSchema } from '@raineworks/tools/contact';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

/**
 * Larger than any submission the schema allows, refused before it's parsed. The schema counts characters (UTF-16 code
 * units) and JSON may write each as six bytes (`\u00e9`; a character outside the BMP is two units, `\ud83d\ude00`), so
 * every field's limit six times over, and room for the keys, quotes and whitespace around them.
 */
export const MAX_BODY_BYTES = Object.values(CONTACT_LIMITS).reduce((sum, limit) => sum + limit * 6, 0) + 1024;

/** What `POST /api/contact` answers once it's taken a message. */
export const receivedSchema = z
	.object({ received: z.literal(true).meta({ description: 'Always `true`: the message was accepted.' }) })
	.meta({ description: 'The message was accepted.' });

/** Mounted at `/api/contact`. */
export const contactRouter = new Hono<AppEnv>().post(
	'/',
	describeRoute({
		operationId: 'sendContactMessage',
		summary: 'Send a message',
		description: `The contact form's message to Raine. Each field is trimmed, required and capped (\`name\` 200 characters, \`email\` 320, \`message\` 5,000); the body is refused over ${MAX_BODY_BYTES.toLocaleString('en')} bytes before it's read. Accepted messages are stored for admin's inbox and acknowledged with a 202. Each address may send ${CONTACT_LIMIT.limit} every ${CONTACT_LIMIT.windowMs / 60_000} minutes.`,
		responses: {
			202: jsonResponse('Accepted.', receivedSchema),
			400: invalidRequest,
			413: errorResponse(`The body is over ${MAX_BODY_BYTES.toLocaleString('en')} bytes.`, 'payload_too_large'),
			429: rateLimited,
			500: errorResponse('Something went wrong on the server.', 'internal_error'),
		},
	}),
	bodyLimit({
		maxSize: MAX_BODY_BYTES,
		onError: (c) =>
			c.json(
				{ error: { code: 'payload_too_large', message: 'That message is too long.' } } satisfies z.infer<
					ReturnType<typeof errorBody>
				>,
				413,
			),
	}),
	rateLimit(CONTACT_LIMIT),
	validate('json', contactSchema),
	async (c) => {
		const { name, email, message } = c.req.valid('json');
		await database().messages.create({ name, email, message, ipAddress: clientIp(c), userAgent: userAgent(c) });
		return c.json({ received: true } as const, 202);
	},
);
