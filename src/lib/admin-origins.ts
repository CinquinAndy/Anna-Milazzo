import { SITE_ORIGIN } from './site'

/**
 * The origins the editor may be used from.
 *
 * Payload accepts the session cookie on any request that carries it, whatever page sent the
 * request, unless it is given this list. `SameSite=Lax` already keeps the cookie off a
 * request made from another site, but a site is the registrable domain, not the host: a
 * page on any other `*.andy-cinquin.fr`, the domain this server's other applications live
 * on, is the same site as the editor's own address there, and one script injected into any
 * of them could save or delete as whoever is signed in. With the list, a request that
 * changes something is honoured only when it comes from one of these pages.
 *
 * These are the three addresses the deployment answers on. Give it a fourth and the editor
 * loads there but saves nothing, until the address is added here or to
 * `ADMIN_EXTRA_ORIGINS`.
 */
const SERVED_AT = ['https://anna-milazzo.com', 'https://www.anna-milazzo.com', 'https://anna-milazzo.andy-cinquin.fr']

/** `https://host[:port]` of a URL, or nothing if it is not one. */
function originOf(value: string): string | null {
	try {
		const { origin } = new URL(value.trim())
		return origin === 'null' ? null : origin
	} catch {
		return null
	}
}

/**
 * The list handed to Payload as `csrf`.
 *
 * Empty outside a production build, which is Payload's default and means "do not check":
 * `next dev` runs on whatever port is free, and a list that had to name it would only ever
 * be wrong. The end-to-end suite runs the production build, so it is the checked path that
 * is tested, with the suite's own address passed in through `ADMIN_EXTRA_ORIGINS`.
 */
export function adminOrigins(env: Record<string, string | undefined> = process.env): string[] {
	if (env.NODE_ENV !== 'production') {
		return []
	}
	const extra = (env.ADMIN_EXTRA_ORIGINS ?? '').split(',')
	const origins = [SITE_ORIGIN, ...SERVED_AT, ...extra].map(originOf)
	return [...new Set(origins.filter(origin => origin !== null))]
}
