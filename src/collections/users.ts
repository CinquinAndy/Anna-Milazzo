import type { CollectionConfig } from 'payload'

/** Anna, and anyone else who edits the Portfolio. Email plus password is added by `auth`. */
export const Users: CollectionConfig = {
	slug: 'users',
	admin: {
		useAsTitle: 'email',
	},
	auth: {
		cookies: {
			// The session cookie never travels over plain http. The live site is https only, so
			// this costs nothing there; outside a production build it stays off, because `next dev`
			// is plain http and not every browser makes an exception for localhost.
			secure: process.env.NODE_ENV === 'production',
			// Payload's own default, written down so that it is a decision.
			sameSite: 'Lax',
		},
	},
	fields: [],
}
