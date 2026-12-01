import { describe, expect, test } from 'bun:test';

import { CONTACT_LIMITS, contactErrors, contactSchema } from '@raineworks/tools/contact';

describe('the contact form’s rules', () => {
	test('a submission is trimmed', () => {
		expect(contactSchema.parse({ name: ' Ada ', email: ' ada@example.com ', message: ' Hi ' })).toEqual({
			name: 'Ada',
			email: 'ada@example.com',
			message: 'Hi',
		});
	});

	test('each field says what’s wrong with it, one problem each', () => {
		expect(contactErrors({ name: ' ', email: '', message: '' })).toEqual({
			name: 'Enter your name.',
			email: 'Enter your email address, so I can reply.',
			message: 'Write a message.',
		});
		expect(contactErrors({ name: 'Ada', email: 'not-an-email', message: 'Hi' })).toEqual({
			email: 'That doesn’t look like an email address.',
		});
		expect(
			contactErrors({ name: 'Ada', email: 'ada@example.com', message: 'x'.repeat(CONTACT_LIMITS.message + 1) }),
		).toEqual({
			message: 'Keep it to 5,000 characters.',
		});
		expect(contactErrors({ name: 'Ada', email: 'ada@example.com', message: 'Hi' })).toEqual({});
	});

	test('no control characters in a name or an address; a message may have line breaks and tabs, nothing else', () => {
		expect(contactErrors({ name: 'Ada\nLovelace', email: 'ada@example.com', message: 'Hi' })).toEqual({
			name: 'Your name can’t have line breaks in it.',
		});
		expect(contactErrors({ name: 'Ada', email: 'ada@exam\u0000ple.com', message: 'Hi' })).toEqual({
			email: 'That doesn’t look like an email address.',
		});
		expect(contactErrors({ name: 'Ada', email: 'ada@example.com', message: 'One\r\nTwo\tthree' })).toEqual({});
		expect(contactErrors({ name: 'Ada', email: 'ada@example.com', message: 'Bell\u0007' })).toEqual({
			message: 'Your message has characters in it that can’t be sent.',
		});
	});
});
