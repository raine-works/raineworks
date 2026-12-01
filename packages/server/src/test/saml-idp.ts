/**
 * A SAML identity provider for tests: a key and certificate made for the test run (by `openssl`, in a temporary
 * folder, never committed), and responses signed with them the way Google Workspace signs its own (the assertion,
 * RSA-SHA256, exclusive canonicalisation), each for whoever and whatever request a test says.
 *
 * @module test/saml-idp
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import type { SamlSettings } from '@raineworks/server/lib/saml';
import { acsUrl, spEntityId } from '@raineworks/server/lib/saml';
import { SignedXml } from 'xml-crypto';

/** The test identity provider's entity ID and sign-on address. */
export const TEST_IDP = {
	entityId: 'https://idp.raineworks.test/saml',
	ssoUrl: 'https://idp.raineworks.test/sso',
} as const;

/** A key and its self-signed certificate, made with `openssl` and read back; the folder they were in is removed. */
export function makeKeyPair(): { key: string; cert: string } {
	const dir = mkdtempSync(join(tmpdir(), 'raineworks-saml-'));
	try {
		const made = Bun.spawnSync(
			[
				'openssl',
				'req',
				'-x509',
				'-newkey',
				'rsa:2048',
				'-nodes',
				'-days',
				'1',
				'-subj',
				'/CN=raineworks-test-idp',
				'-keyout',
				join(dir, 'key.pem'),
				'-out',
				join(dir, 'cert.pem'),
			],
			{ stderr: 'pipe' },
		);
		if (made.exitCode !== 0) throw new Error(`openssl couldn’t make a test key: ${made.stderr.toString()}`);
		return { key: readFileSync(join(dir, 'key.pem'), 'utf8'), cert: readFileSync(join(dir, 'cert.pem'), 'utf8') };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** What a test response says; everything but `email` defaults to a valid reply. */
export interface ResponseOptions {
	email: string;
	/** The request it replies to (`InResponseTo`); `null` for none (an unsolicited, IdP-initiated response). */
	inResponseTo: string | null;
	audience?: string;
	issuer?: string;
	/** When it stops being valid. Default: five minutes from now. */
	notOnOrAfter?: Date;
	firstName?: string;
	lastName?: string;
}

/** An identity provider for `publicUrl`'s service provider, with its own key. */
export function testIdentityProvider(publicUrl: string) {
	const { key, cert } = makeKeyPair();
	const settings: SamlSettings = { ssoUrl: TEST_IDP.ssoUrl, idpEntityId: TEST_IDP.entityId, idpCert: cert, publicUrl };

	/** A response as the identity provider would post it (base64), its assertion signed. */
	function response(options: ResponseOptions, signingKey = key): string {
		const now = new Date();
		const iso = (date: Date) => date.toISOString();
		const until = options.notOnOrAfter ?? new Date(now.getTime() + 5 * 60_000);
		const issuer = options.issuer ?? TEST_IDP.entityId;
		const replyTo = options.inResponseTo ? ` InResponseTo="${options.inResponseTo}"` : '';
		const attribute = (name: string, value: string | undefined) =>
			value
				? `<saml:Attribute Name="${name}"><saml:AttributeValue>${value}</saml:AttributeValue></saml:Attribute>`
				: '';
		const assertion = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_a${crypto.randomUUID()}" Version="2.0" IssueInstant="${iso(now)}"><saml:Issuer>${issuer}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${options.email}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData${replyTo} NotOnOrAfter="${iso(until)}" Recipient="${acsUrl(publicUrl)}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${iso(new Date(now.getTime() - 60_000))}" NotOnOrAfter="${iso(until)}"><saml:AudienceRestriction><saml:Audience>${options.audience ?? spEntityId(publicUrl)}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="${iso(now)}" SessionIndex="_s1"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:unspecified</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement><saml:AttributeStatement>${attribute('firstName', options.firstName)}${attribute('lastName', options.lastName)}</saml:AttributeStatement></saml:Assertion>`;
		const signature = new SignedXml({
			privateKey: signingKey,
			canonicalizationAlgorithm: 'http://www.w3.org/2001/10/xml-exc-c14n#',
			signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
		});
		signature.addReference({
			xpath: "//*[local-name(.)='Assertion']",
			transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/2001/10/xml-exc-c14n#'],
			digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
		});
		signature.computeSignature(assertion, { location: { reference: "//*[local-name(.)='Issuer']", action: 'after' } });
		const xml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_r${crypto.randomUUID()}" Version="2.0" IssueInstant="${iso(now)}" Destination="${acsUrl(publicUrl)}"${replyTo}><saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${issuer}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${signature.getSignedXml()}</samlp:Response>`;
		return Buffer.from(xml).toString('base64');
	}

	return { settings, response };
}

/** The id of the request a sign-in redirect carries (its `SAMLRequest`, deflated and base64ed). */
export function requestIdOf(location: string): string {
	const samlRequest = new URL(location).searchParams.get('SAMLRequest');
	if (!samlRequest) throw new Error(`No SAMLRequest in ${location}`);
	const xml = inflateRawSync(Buffer.from(samlRequest, 'base64')).toString('utf8');
	const id = /\sID="([^"]+)"/.exec(xml)?.[1];
	if (!id) throw new Error('The request has no ID.');
	return id;
}
