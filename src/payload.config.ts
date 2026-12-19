import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { en } from 'payload/i18n/en'
import { it } from 'payload/i18n/it'
import sharp from 'sharp'
import { Audio } from './collections/audio'
import { Media } from './collections/media'
import { Songs } from './collections/songs'
import { Users } from './collections/users'
import { Contact } from './globals/contact'
import { Home } from './globals/home'
import { Legals } from './globals/legals'
import { Settings } from './globals/settings'
import { adminOrigins } from './lib/admin-origins'
import { storagePlugins } from './lib/storage'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
	admin: {
		importMap: {
			baseDir: path.resolve(dirname),
		},
		user: Users.slug,
	},
	collections: [Songs, Media, Audio, Users],
	// The pages a signed-in request may come from. No `serverURL` beside it on purpose: the
	// editor answers on more than one address, and with a `serverURL` the panel opened on any
	// of the others would call the API across origins and stop working there.
	csrf: adminOrigins(),
	globals: [Home, Contact, Legals, Settings],
	db: postgresAdapter({
		migrationDir: path.resolve(dirname, 'migrations'),
		pool: {
			connectionString: process.env.DATABASE_URL ?? '',
		},
		// Schema changes always travel as a committed migration, never as a push, mixing
		// the two is what leaves an environment half-applied.
		push: false,
	}),
	editor: lexicalEditor(),
	// The language of the CONTENT. Italian is the default and English falls back to it,
	// so a Song Anna has not translated yet renders its Italian rather than a blank.
	localization: {
		locales: [
			{ code: 'it', label: { en: 'Italian', it: 'Italiano' } },
			{ code: 'en', label: { en: 'English', it: 'Inglese' } },
		],
		defaultLocale: 'it',
		fallback: true,
	},
	// The language of the ADMIN CHROME, which is a separate thing from the content locale
	// and should stay separate: Anna edits in Italian, and an English-speaking editor
	// could work on the Italian content. `supportedLanguages` replaces the built-in set,
	// so English has to be listed too or it disappears from the admin entirely.
	i18n: {
		supportedLanguages: { en, it },
		fallbackLanguage: 'it',
	},
	secret: process.env.PAYLOAD_SECRET ?? '',
	// The bucket when it is configured, nothing when it is not: a clone with no credentials
	// and a CI run both fall back to Payload's own local disk rather than failing at the
	// first upload. See src/lib/storage.ts.
	plugins: storagePlugins,
	sharp,
	// A file over this size is refused with a visible error and no record is written.
	// Deliberately below Next's `proxyClientMaxBodySize`, so the limit that fails loudly
	// is always the one that fires first.
	//
	// `abortOnLimit` is the load-bearing line, not `limits`. On its own, `limits.fileSize`
	// TRUNCATES the upload at the limit and saves the record anyway, measured: a 60.2MB
	// track came back 201 Created at exactly 52428800 bytes. That is the silent corruption
	// this ticket exists to prevent, arriving through a different door than the one the
	// spec warned about.
	upload: {
		abortOnLimit: true,
		limits: { fileSize: 50 * 1024 * 1024 },
		responseOnLimit: 'That file is larger than 50 MB. Export it smaller and try again.',
	},
	typescript: {
		outputFile: path.resolve(dirname, 'payload-types.ts'),
	},
})
