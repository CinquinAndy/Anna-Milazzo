/**
 * The outbound boundary for the contact form, and one of the three seams the spec names.
 *
 * Turnstile verification and email delivery both sit behind this one function and arrive
 * as parameters, so tests never reach the network and the two collaborators can be faked
 * at the edge rather than intercepted somewhere inside.
 *
 * Nothing is persisted (ADR-0005). Storing submissions would make the Portfolio a
 * controller of personal data, a retention period, an erasure path and a much longer
 * privacy notice, for a form that will see a few messages a month.
 */

import { isTrapFilled, looksLikeRobotText } from './spam'

export type ContactMessage = {
	name: string
	email: string
	message: string
	/** The token Turnstile put in the form. Absent when the widget never ran. */
	token: string
	/** The hidden trap field (`TRAP_FIELD`). Empty for a person. */
	trap?: string
}

export type ContactField = 'name' | 'email' | 'message' | 'token'

export type ContactResult =
	| { outcome: 'sent' }
	/** The Recruiter can fix these: something is missing or the address is malformed. */
	| { outcome: 'invalid'; fields: ContactField[] }
	/** Turnstile said no, or delivery failed. Either way, not their fault to fix. */
	| { outcome: 'rejected' }
	| { outcome: 'failed' }

export type ContactCollaborators = {
	/** Asks Cloudflare whether the token is real. */
	verifyToken: (token: string) => Promise<boolean>
	/** Hands the message to the mail provider. Resolves false if it would not take it. */
	deliver: (message: ContactMessage) => Promise<boolean>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * The most each field may hold, in characters.
 *
 * Without a ceiling the only limit is the one Next puts on a whole request, and whoever
 * solves the check by hand can post a megabyte into Anna's inbox and the mail quota, with
 * the name spread across the subject line. Generous for a person: a name is not 200
 * characters, an address cannot be more than 320, and 5,000 is two pages of text. The form
 * gives the same numbers to the browser, so a person is stopped while typing and only a
 * request made without the form ever meets these.
 */
export const CONTACT_LIMITS = { name: 200, email: 320, message: 5000 } as const

/** A browser posts a line break as two characters and counts it as one. Count it as one. */
const length = (value: string) => value.trim().replace(/\r\n/g, '\n').length

/** Everything a Recruiter could get wrong, checked before anything leaves the server. */
export function validate(message: ContactMessage): ContactField[] {
	const invalid: ContactField[] = []
	if (length(message.name) === 0 || length(message.name) > CONTACT_LIMITS.name) {
		invalid.push('name')
	}
	if (!EMAIL.test(message.email.trim()) || length(message.email) > CONTACT_LIMITS.email) {
		invalid.push('email')
	}
	if (length(message.message) === 0 || length(message.message) > CONTACT_LIMITS.message) {
		invalid.push('message')
	}
	if (message.token.trim().length === 0) {
		invalid.push('token')
	}
	return invalid
}

export async function sendContactMessage(
	message: ContactMessage,
	{ verifyToken, deliver }: ContactCollaborators
): Promise<ContactResult> {
	const invalid = validate(message)
	if (invalid.length > 0) {
		// Nothing is verified and nothing is sent for a message that cannot be answered.
		return { outcome: 'invalid', fields: invalid }
	}

	// A robot that fills the trap, or types random letters in both the name and the message,
	// is told "sent" and nothing leaves: an error would only teach it to adapt. This runs
	// before Turnstile because the action can be called without the page, and costs nothing.
	if (isTrapFilled(message.trap) || looksLikeRobotText(message)) {
		// biome-ignore lint/suspicious/noConsole: one line per robot, nothing it typed.
		console.info('[contact] robot submission dropped')
		return { outcome: 'sent' }
	}

	// Verification first, always: a bot that never has to solve anything is not blocked
	// by anything.
	const verified = await verifyToken(message.token).catch(() => false)
	if (!verified) {
		return { outcome: 'rejected' }
	}

	const delivered = await deliver(message).catch(() => false)
	return delivered ? { outcome: 'sent' } : { outcome: 'failed' }
}
