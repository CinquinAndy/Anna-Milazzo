import { expect, test } from '@playwright/test'

/**
 * The health route, on the real server (src/app/(payload)/api/health/route.ts).
 *
 * It lives under `/api`, which belongs to Payload's catch-all and which the locale proxy
 * leaves alone. Either of those changing hands, a Payload that starts answering this path
 * itself, a matcher that starts rewriting it to `/it/api/health`, would turn every
 * deployment into a failed health check. Coolify would keep the old container, so the site
 * would stay up, and nothing new would ever reach it.
 */
test('the health route answers, with nothing in it but "ok"', async ({ request }) => {
	const response = await request.get('/api/health')

	expect(response.status()).toBe(200)
	expect(response.headers()['content-type']).toContain('application/json')
	expect(response.headers()['cache-control']).toBe('no-store')
	expect(await response.json()).toEqual({ status: 'ok' })
})

test('it needs no session and sets none', async ({ request }) => {
	const response = await request.get('/api/health')

	expect(response.headers()['set-cookie']).toBeUndefined()
})

test('the CMS still answers beside it', async ({ request }) => {
	// The static segment must take this one path and no other.
	const response = await request.get('/api/songs?limit=1&depth=0')

	expect(response.status()).toBe(200)
	expect(Array.isArray((await response.json()).docs)).toBe(true)
})
