import { describe, expect, it, vi } from 'vitest'
import { contactSubject } from '@/lib/contact/collaborators'
import {
	CONTACT_LIMITS,
	type ContactCollaborators,
	type ContactMessage,
	sendContactMessage,
	validate,
} from '@/lib/contact/send-contact-message'

const MESSAGE: ContactMessage = {
	name: 'Giulia Ferrari',
	email: 'giulia@example.com',
	message: 'Cerco musica per un cortometraggio. Possiamo parlarne?',
	token: 'a-token-from-turnstile',
}

/** Both collaborators faked at the boundary, so no test reaches the network. */
function collaborators(overrides: Partial<ContactCollaborators> = {}) {
	return {
		verifyToken: vi.fn(async () => true),
		deliver: vi.fn(async () => true),
		...overrides,
	}
}

describe('a message that gets through', () => {
	it('reports it was sent', async () => {
		const fakes = collaborators()

		await expect(sendContactMessage(MESSAGE, fakes)).resolves.toEqual({ outcome: 'sent' })
	})

	it('verifies the token before delivering anything', async () => {
		const order: string[] = []
		const fakes = collaborators({
			verifyToken: vi.fn(async () => {
				order.push('verify')
				return true
			}),
			deliver: vi.fn(async () => {
				order.push('deliver')
				return true
			}),
		})

		await sendContactMessage(MESSAGE, fakes)

		// A bot that never has to solve anything is not blocked by anything.
		expect(order).toEqual(['verify', 'deliver'])
	})

	it('passes the Recruiter’s own words through untouched', async () => {
		const fakes = collaborators()

		await sendContactMessage(MESSAGE, fakes)

		expect(fakes.deliver).toHaveBeenCalledWith(MESSAGE)
	})
})

describe('a message Turnstile rejects', () => {
	it('is not delivered', async () => {
		const fakes = collaborators({ verifyToken: vi.fn(async () => false) })

		await expect(sendContactMessage(MESSAGE, fakes)).resolves.toEqual({ outcome: 'rejected' })
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('is rejected when the verification itself throws', async () => {
		const fakes = collaborators({
			verifyToken: vi.fn(async () => {
				throw new Error('Cloudflare is down')
			}),
		})

		// Failing open would make the outage an open form.
		await expect(sendContactMessage(MESSAGE, fakes)).resolves.toEqual({ outcome: 'rejected' })
		expect(fakes.deliver).not.toHaveBeenCalled()
	})
})

describe('a message that passes the check but cannot be delivered', () => {
	it('reports a failure rather than a success', async () => {
		const fakes = collaborators({ deliver: vi.fn(async () => false) })

		await expect(sendContactMessage(MESSAGE, fakes)).resolves.toEqual({ outcome: 'failed' })
	})

	it('reports a failure when delivery throws', async () => {
		const fakes = collaborators({
			deliver: vi.fn(async () => {
				throw new Error('Resend is down')
			}),
		})

		await expect(sendContactMessage(MESSAGE, fakes)).resolves.toEqual({ outcome: 'failed' })
	})
})

describe('a message that cannot be answered', () => {
	it('names the empty fields and sends nothing', async () => {
		const fakes = collaborators()

		const result = await sendContactMessage({ name: '  ', email: '', message: '\n', token: '' }, fakes)

		expect(result).toEqual({ outcome: 'invalid', fields: ['name', 'email', 'message', 'token'] })
		expect(fakes.verifyToken).not.toHaveBeenCalled()
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('names an address that could not receive a reply', async () => {
		const fakes = collaborators()

		const result = await sendContactMessage({ ...MESSAGE, email: 'giulia@example' }, fakes)

		expect(result).toEqual({ outcome: 'invalid', fields: ['email'] })
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('treats a missing token as something to fix, not as a rejection', async () => {
		const fakes = collaborators()

		// The widget never ran, usually JavaScript, not a bot.
		const result = await sendContactMessage({ ...MESSAGE, token: '' }, fakes)

		expect(result).toEqual({ outcome: 'invalid', fields: ['token'] })
	})
})

describe('a message longer than anybody writes', () => {
	// The form stops a person at these lengths while they type. What arrives longer was
	// posted without the form, and the only other ceiling is Next's on the whole request.
	it.each([
		['name', { name: 'a'.repeat(CONTACT_LIMITS.name + 1) }],
		['email', { email: `${'a'.repeat(CONTACT_LIMITS.email)}@example.com` }],
		['message', { message: 'parole '.repeat(CONTACT_LIMITS.message / 7 + 1) }],
	] as const)('names the %s and sends nothing', async (field, over) => {
		const fakes = collaborators()

		const result = await sendContactMessage({ ...MESSAGE, ...over }, fakes)

		expect(result).toEqual({ outcome: 'invalid', fields: [field] })
		expect(fakes.verifyToken).not.toHaveBeenCalled()
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('accepts each field at exactly its limit', () => {
		const name = 'a'.repeat(CONTACT_LIMITS.name)
		const email = `${'a'.repeat(CONTACT_LIMITS.email - '@example.com'.length)}@example.com`
		const message = 'a'.repeat(CONTACT_LIMITS.message)

		expect(validate({ ...MESSAGE, name, email, message })).toEqual([])
	})

	it('counts a line break once, as the browser that enforces the same limit does', () => {
		// A form posts a line break as two characters. 2,500 lines of one letter are 5,000
		// characters in the box and 7,499 on the wire.
		const lines = Array.from({ length: CONTACT_LIMITS.message / 2 }, () => 'a').join('\r\n')

		expect(lines.length).toBeGreaterThan(CONTACT_LIMITS.message)
		expect(validate({ ...MESSAGE, message: lines })).toEqual([])
	})
})

describe('the subject Anna reads', () => {
	it('carries the name', () => {
		expect(contactSubject(MESSAGE)).toBe('Portfolio, messaggio da Giulia Ferrari')
	})

	it('stays on one line whatever was typed as a name', () => {
		const subject = contactSubject({ ...MESSAGE, name: 'Giulia\r\nBcc: everyone@example.com\n\tFerrari ' })

		expect(subject).toBe('Portfolio, messaggio da Giulia Bcc: everyone@example.com Ferrari')
	})
})

describe('a robot submission', () => {
	it('is told "sent" and nothing is verified or delivered when the trap is filled', async () => {
		const fakes = collaborators()

		await expect(sendContactMessage({ ...MESSAGE, trap: 'https://spam.example' }, fakes)).resolves.toEqual({
			outcome: 'sent',
		})
		expect(fakes.verifyToken).not.toHaveBeenCalled()
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('is told "sent" and nothing is delivered when the name and the message are random letters', async () => {
		const fakes = collaborators()

		await expect(
			sendContactMessage({ ...MESSAGE, name: 'FzEwOOmxoOoDAyMmIDdgBtPG', message: 'oKcQzvnDkccQlIuC' }, fakes)
		).resolves.toEqual({ outcome: 'sent' })
		expect(fakes.deliver).not.toHaveBeenCalled()
	})

	it('still reaches the inbox when only the name looks random', async () => {
		const fakes = collaborators()

		await expect(sendContactMessage({ ...MESSAGE, name: 'GiuliaFERRARIRossi' }, fakes)).resolves.toEqual({
			outcome: 'sent',
		})
		expect(fakes.deliver).toHaveBeenCalledTimes(1)
	})

	it('reaches the inbox with an empty trap', async () => {
		const fakes = collaborators()

		await sendContactMessage({ ...MESSAGE, trap: '   ' }, fakes)

		expect(fakes.deliver).toHaveBeenCalledTimes(1)
	})
})
