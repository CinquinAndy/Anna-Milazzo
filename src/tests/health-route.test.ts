import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { GET } from '@/app/(payload)/api/health/route'

/**
 * The route a new container has to answer before Coolify lets it replace the old one.
 *
 * It runs here with no database and no environment at all, which is the point of it: this
 * job has neither, and a health check that needed them would call a working server
 * unhealthy the minute the database is slow. e2e/health.spec.ts asks the real server.
 */
describe('the health route', () => {
	it('answers 200 with nothing but "ok"', async () => {
		const response = GET()

		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ status: 'ok' })
	})

	it('is never kept by a cache between the container and whoever asks', () => {
		expect(GET().headers.get('cache-control')).toBe('no-store')
	})

	it('is what the image asks itself, on the port the server listens on', () => {
		const dockerfile = readFileSync(path.resolve(import.meta.dirname, '../../Dockerfile'), 'utf8')
		const healthcheck = dockerfile.split('\n').filter(line => /^HEALTHCHECK|^\s+CMD \[/.test(line))

		// Coolify runs its own check inside the container with curl or wget, and the image has
		// neither. With a HEALTHCHECK in the Dockerfile it reads Docker's verdict instead.
		expect(healthcheck.join('\n')).toMatch(
			/^HEALTHCHECK --interval=\d+s --timeout=\d+s --start-period=\d+s --retries=\d+ \\$/m
		)
		expect(healthcheck.join('\n')).toContain('"node"')
		expect(healthcheck.join('\n')).toContain('/api/health')
		expect(healthcheck.join('\n')).toContain('process.env.PORT')
		expect(healthcheck.join('\n')).not.toMatch(/curl|wget/)
	})
})
