import { afterEach, describe, expect, it, vi } from 'vitest'
import { adminOrigins } from '@/lib/admin-origins'

/**
 * Which pages a signed-in request may come from, and how the session cookie travels.
 *
 * Both are one line of configuration each, and both fail silently in the direction that
 * matters: an empty list and a cookie without `Secure` work exactly as well as the right
 * ones for whoever is editing. So they are cases here. The behaviour itself, a request from
 * another origin being refused, is in `e2e/admin.spec.ts`, against the real server.
 */
describe('the pages the editor may be used from', () => {
	it('are the three addresses the live site answers on', () => {
		expect(adminOrigins({ NODE_ENV: 'production' })).toEqual([
			'https://anna-milazzo.com',
			'https://www.anna-milazzo.com',
			'https://anna-milazzo.andy-cinquin.fr',
		])
	})

	it('are never the whole shared domain, only the one host on it', () => {
		for (const origin of adminOrigins({ NODE_ENV: 'production' })) {
			expect(origin).not.toMatch(/\*/)
			expect(new URL(origin).protocol).toBe('https:')
		}
	})

	it('take more from the environment, which is how the end-to-end suite and a preview name themselves', () => {
		const origins = adminOrigins({
			NODE_ENV: 'production',
			ADMIN_EXTRA_ORIGINS: 'http://localhost:3111, https://preview.example.com/admin/ ,',
		})

		expect(origins).toContain('http://localhost:3111')
		// An origin is a scheme, a host and a port. A path would never match what a browser sends.
		expect(origins).toContain('https://preview.example.com')
		expect(origins).toHaveLength(5)
	})

	it('ignore what is not an address rather than refuse to start', () => {
		const origins = adminOrigins({ NODE_ENV: 'production', ADMIN_EXTRA_ORIGINS: 'not a url,https://anna-milazzo.com' })

		expect(origins).toHaveLength(3)
	})

	it('are not checked outside a production build, where the port is whatever was free', () => {
		expect(adminOrigins({ NODE_ENV: 'development' })).toEqual([])
		expect(adminOrigins({ NODE_ENV: 'test' })).toEqual([])
	})
})

describe('the session cookie', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	const load = async (mode: string) => {
		vi.stubEnv('NODE_ENV', mode)
		vi.resetModules()
		const { Users } = await import('@/collections/users')
		return typeof Users.auth === 'object' ? Users.auth.cookies : undefined
	}

	it('only travels over https on the live site', async () => {
		expect(await load('production')).toEqual({ secure: true, sameSite: 'Lax' })
	})

	it('still works on plain http while developing', async () => {
		expect((await load('development'))?.secure).toBe(false)
	})
})
