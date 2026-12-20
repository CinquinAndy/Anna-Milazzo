import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

/**
 * The admin panel, which is where Anna edits her own site and which nothing else in this
 * suite opens.
 *
 * It matters more now that dependencies merge themselves (ADR-0012). Payload and Next both
 * ship the admin's bundle, a bump can break it without breaking a single public page, and
 * the first person to find out would be Anna with a broken editor and no one to ask. So the
 * suite opens it: creates an administrator, signs out and back in, and loads the form of
 * the landing page with its content in it.
 *
 * Only in CI. The first administrator is created through the form Payload shows on an
 * empty database, which is what a CI database is and what the live one never is, and a
 * run against the database in `.env` has no business signing in to anything. It reads
 * and writes nothing else: no field is changed and nothing is saved.
 */
test.describe('the admin panel', () => {
	test.skip(!process.env.CI, 'creates an administrator, in a database that is thrown away')

	test('creates the first administrator, signs out and back in, and opens the landing page form', async ({ page }) => {
		// Creating an account hashes a password and signs in, and the suite runs this beside a
		// dozen other workers. It is slow on a loaded machine, not wrong.
		test.setTimeout(90_000)
		const broken: string[] = []
		page.on('pageerror', error => broken.push(error.message))

		const email = `admin-${randomUUID().slice(0, 8)}@example.com`
		const password = randomUUID()

		// An empty database sends every visitor to the form that makes the first account.
		await page.goto('/admin')
		await expect(page).toHaveURL(/create-first-user/)
		// The panel is a client-rendered app and a click that lands before it has hydrated is a
		// plain form post that goes nowhere, the same trap as the public site's controls.
		await page.waitForLoadState('networkidle')
		await page.locator('input[name="email"]').fill(email)
		await page.locator('input[name="password"]').fill(password)
		await page.locator('input[name="confirm-password"]').fill(password)
		await page.getByRole('button', { name: 'Create' }).click()

		// The dashboard lists what she can edit.
		await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 30_000 })
		await expect(page.getByRole('link', { name: /Landing page/ }).first()).toBeVisible()
		await expect(page.getByRole('link', { name: /Songs/ }).first()).toBeVisible()

		// Out, and in again with the account just made: the sign-in is as much of the panel
		// as the form is.
		//
		// The sign-out page does its work from the browser, once it has loaded: it asks the API
		// to end the session and then goes to the sign-in form by itself. This used to go there
		// by hand right after `goto('/admin/logout')`, which on a slow run left before the
		// request had been made. The session was still good, the sign-in page answered it with
		// the dashboard, and the test waited ninety seconds for an email box that was never
		// coming. So the panel is left to finish, and the session is checked to be gone.
		await page.goto('/admin/logout')
		await expect(page).toHaveURL(/\/admin\/login/, { timeout: 30_000 })
		const nobody = await page.evaluate(() => fetch('/api/users/me').then(response => response.json()))
		expect(nobody.user).toBeNull()
		await page.waitForLoadState('networkidle')
		await page.locator('input[name="email"]').fill(email)
		await page.locator('input[name="password"]').fill(password)
		await page.getByRole('button', { name: 'Login' }).click()
		await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 30_000 })
		const me = await page.evaluate(() => fetch('/api/users/me').then(response => response.json()))
		expect(me.user?.email).toBe(email)

		// The session cookie is one a page's script cannot read and plain http never carries.
		// This is the production build, so it is the cookie the live site sets.
		const session = (await page.context().cookies()).find(cookie => cookie.name === 'payload-token')
		expect(session).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Lax' })

		// And it is honoured only from a page the editor is served at. The same cookie, sent
		// along by a page on another origin, is nobody's session (src/lib/admin-origins.ts).
		const from = async (origin: string) => {
			const response = await page.request.get('/api/users/me', { headers: { Origin: origin } })
			return (await response.json()).user?.email ?? null
		}
		expect(await from(new URL(page.url()).origin)).toBe(email)
		expect(await from('https://another-app.andy-cinquin.fr')).toBeNull()
		expect(await from('https://example.com')).toBeNull()

		// The form of the landing page, with the CMS's own words in it: the heading of the
		// timeline, and the kind of its first entry, which is a select Payload builds.
		await page.goto('/admin/globals/home')
		await expect(page.locator('#field-timeline__heading')).toHaveValue('Percorso')
		// Rows may be open or closed depending on what the panel remembers; "Show All" makes
		// the question the same every time.
		for (const button of await page.getByRole('button', { name: 'Show All' }).all()) {
			await button.click()
		}
		await expect(page.getByText('Kind', { exact: true }).first()).toBeVisible()
		await expect(page.getByText('Certificate', { exact: true }).first()).toBeVisible()

		expect(broken, 'the admin threw in the browser').toEqual([])
	})

	test('a visitor who is not signed in does not get the form', async ({ page }) => {
		const response = await page.goto('/admin/globals/home')
		expect(response?.ok()).toBe(true)
		await expect(page).toHaveURL(/\/admin\/(login|create-first-user)/)
		await expect(page.locator('#field-timeline__heading')).toHaveCount(0)
	})
})
