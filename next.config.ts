import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * What every response says to the browser about how to treat it, pages, the editor, the API
 * and the static files alike.
 *
 * - HTTPS only, for a year. The proxy in front already redirects http, but only after the
 *   first request has left in clear; this is what stops a browser sending it at all. No
 *   `includeSubDomains`: the domain has other hosts and this file does not answer for them.
 * - A file is what its content type says, never what a browser guesses from its bytes.
 * - Nobody else's page can put this site, the editor above all, inside a frame.
 * - Another site learns the origin a visitor came from and not the page.
 *
 * A content security policy is not here: Turnstile, the audience measurement, the embedded
 * videos and the bucket each need an allowance, and a wrong one breaks the page silently.
 */
const securityHeaders = [
	{ key: 'Strict-Transport-Security', value: 'max-age=31536000' },
	{ key: 'X-Content-Type-Options', value: 'nosniff' },
	{ key: 'X-Frame-Options', value: 'SAMEORIGIN' },
	{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
]

const nextConfig: NextConfig = {
	// No `X-Powered-By`. `withPayload` reads this too, and stops adding its own
	// "Next.js, Payload": naming the two tools tells a scanner which advisories to try.
	poweredByHeader: false,
	headers: async () => [{ source: '/:path*', headers: securityHeaders }],
	// The MP3 decoder that measures a waveform on upload. It reaches Node's worker threads
	// through a dynamic `import()` the bundler cannot resolve, which fails the whole route
	// rather than just the decode, so it is required natively at runtime instead. Server
	// only: it is never imported from a client component.
	serverExternalPackages: ['mpg123-decoder'],
	experimental: {
		// The default is 10MB, and on overflow Next truncates the body silently, logs a
		// warning and lets the request succeed, which would let Anna upload a corrupt
		// track and believe it worked. Set above the largest expected track, and above
		// Payload's own 50MB limit so the error Anna sees is Payload's, not a truncation.
		proxyClientMaxBodySize: '64mb',
	},
	// Next 16 defaults to Turbopack; the webpack block is only the fallback path.
	webpack: webpackConfig => {
		webpackConfig.resolve.extensionAlias = {
			'.cjs': ['.cts', '.cjs'],
			'.js': ['.ts', '.tsx', '.js', '.jsx'],
			'.mjs': ['.mts', '.mjs'],
		}

		return webpackConfig
	},
	turbopack: {
		root: path.resolve(dirname),
	},
}

// `output: 'standalone'` is deliberately not set, it is a Dockerfile requirement, and the
// deployment shape (most likely Nixpacks on Coolify) has not been decided yet.
export default withPayload(nextConfig, { devBundleServerPackages: false })
