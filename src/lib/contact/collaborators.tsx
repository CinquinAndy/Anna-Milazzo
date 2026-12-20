import type { ContactCollaborators, ContactMessage } from './send-contact-message'
import { containsLink } from './spam'

const TURNSTILE_VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const RESEND_SEND = 'https://api.resend.com/emails'

/** Asks Cloudflare whether the token the browser produced is real. */
async function verifyTurnstile(token: string): Promise<boolean> {
	const secret = process.env.TURNSTILE_SECRET_KEY ?? ''
	if (secret === '') {
		// Refuse rather than wave everything through: a missing secret must not become an
		// open form.
		return false
	}

	const response = await fetch(TURNSTILE_VERIFY, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ secret, response: token }),
		signal: AbortSignal.timeout(10_000),
	})
	if (!response.ok) {
		return false
	}
	const body: unknown = await response.json()
	return typeof body === 'object' && body !== null && (body as { success?: unknown }).success === true
}

/**
 * The subject line. The name is the one thing in it a stranger typed, so it goes in on one
 * line: a subject is a header, and a line break in a header is where a second one starts.
 */
export function contactSubject(message: ContactMessage): string {
	const name = message.name.replace(/\s+/g, ' ').trim()
	return `${containsLink(message.message) ? '[Link nel messaggio] ' : ''}Portfolio, messaggio da ${name}`
}

/** Hands the message to Resend. Sender and recipient are configuration, never code. */
async function deliverByEmail(message: ContactMessage): Promise<boolean> {
	const key = process.env.RESEND_API_KEY ?? ''
	const from = process.env.CONTACT_FROM_EMAIL ?? ''
	const to = process.env.CONTACT_TO_EMAIL ?? ''
	if (key === '' || from === '' || to === '') {
		return false
	}

	// Imported at call time, not at module load: the renderer pulls in react-dom/server and
	// the whole component set, and a page that never sends an email should not pay for it.
	const [{ render }, { ContactMessageEmail, contactMessageText }] = await Promise.all([
		import('@react-email/render'),
		import('@/emails/contact-message'),
	])
	const html = await render(<ContactMessageEmail message={message} />)

	const response = await fetch(RESEND_SEND, {
		method: 'POST',
		headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
		body: JSON.stringify({
			from,
			to: [to],
			reply_to: message.email,
			// Scams arrive with a link: the subject says so before the message is opened.
			subject: contactSubject(message),
			html,
			// Both parts, always. A message with no text alternative scores worse with spam
			// filters, and a portfolio whose contact form lands in junk has no contact form.
			text: contactMessageText(message),
		}),
	})
	return response.ok
}

/** Writes the message to the log instead of sending it. */
async function deliverToLog(message: ContactMessage): Promise<boolean> {
	// biome-ignore lint/suspicious/noConsole: this transport exists to print.
	console.info('[contact] message not sent (CONTACT_DELIVERY=log):', {
		name: message.name,
		email: message.email,
		length: message.message.length,
	})
	return true
}

/**
 * The real collaborators, wired from the environment.
 *
 * `CONTACT_DELIVERY=log` writes the message to the log rather than sending it, which is
 * what local development and the end-to-end tests use, the suite has to exercise the
 * success path without putting real mail in a real inbox.
 */
export function contactCollaborators(): ContactCollaborators {
	return {
		verifyToken: verifyTurnstile,
		deliver: process.env.CONTACT_DELIVERY === 'log' ? deliverToLog : deliverByEmail,
	}
}
