import { expect, test } from '@playwright/test'

/**
 * What every response tells the browser about how to treat it (next.config.ts).
 *
 * A header is invisible on the page, so a build that stops sending one looks exactly like a
 * build that sends it, to a person and to every other test here. And they are set in a
 * place two tools write to: `withPayload` wraps the Next configuration and appends headers
 * of its own, which is where `X-Powered-By: Next.js, Payload` came from. A bump of either
 * can change what comes out, and dependencies merge themselves (ADR-0012).
 *
 * One of each kind of response: a page, a page under the English prefix, the editor, the
 * CMS's API, a route that does not exist, and a file out of the build.
 */
const RESPONSES = ['/', '/en/contact', '/admin/login', '/api/songs?limit=1&depth=0', '/no-such-page'] as const

for (const path of RESPONSES) {
	test(`${path} carries the security headers`, async ({ request }) => {
		const response = await request.get(path)
		const headers = response.headers()

		// A year, https only. No includeSubDomains: the domain has hosts this site does not answer for.
		expect(headers['strict-transport-security']).toBe('max-age=31536000')
		expect(headers['x-content-type-options']).toBe('nosniff')
		expect(headers['x-frame-options']).toBe('SAMEORIGIN')
		expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
	})

	test(`${path} does not say what it runs on`, async ({ request }) => {
		const response = await request.get(path)

		expect(response.headers()['x-powered-by']).toBeUndefined()
	})
}

test('a file out of the build carries them too', async ({ page, request }) => {
	await page.goto('/')
	const stylesheet = await page.locator('link[rel="stylesheet"]').first().getAttribute('href')
	expect(stylesheet).toMatch(/^\/_next\/static\//)

	const headers = (await request.get(stylesheet ?? '')).headers()
	expect(headers['x-content-type-options']).toBe('nosniff')
	expect(headers['strict-transport-security']).toBe('max-age=31536000')
})
