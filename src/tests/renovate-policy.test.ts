import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * What `renovate.json` decides, read back as cases (ADR-0012).
 *
 * Renovate is the one dependency this project has no test for: it runs on someone else's
 * server and reads a file, and the cost of getting the file wrong is silent. It already
 * was once, a value Renovate does not allow made the hosted app create nothing for weeks.
 * CI now runs the real validator for that. This is the other half, the POLICY: which
 * updates merge themselves and which wait for a person, written as examples so that
 * loosening it, or adding a rule below the one that has to win, fails here first.
 *
 * It applies the file's `packageRules` in order, the way Renovate does (a later rule
 * overrides an earlier one), for the handful of matchers the file uses. It is not
 * Renovate and does not pretend to be: it answers "what did this file say".
 */
type Rule = {
	matchDepTypes?: string[]
	matchPackageNames?: string[]
	matchUpdateTypes?: string[]
	matchCurrentVersion?: string
	enabled?: boolean
	automerge?: boolean
	dependencyDashboardApproval?: boolean
	prConcurrentLimit?: number
	groupName?: string
	addLabels?: string[]
}

type Config = {
	extends?: string[]
	automerge?: boolean
	osvVulnerabilityAlerts?: boolean
	schedule?: string[]
	prConcurrentLimit?: number
	minimumReleaseAge?: string
	internalChecksFilter?: string
	lockFileMaintenance?: {
		automerge?: boolean
		schedule?: string[]
		minimumReleaseAge?: string | null
		minimumReleaseAgeBehaviour?: string
	}
	vulnerabilityAlerts?: {
		minimumReleaseAge?: string | null
		schedule?: string[]
		dependencyDashboardApproval?: boolean
		automerge?: boolean
		labels?: string[]
	}
	packageRules: Rule[]
	postUpdateOptions?: string[]
}

const config = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../renovate.json'), 'utf8')) as Config

type Update = {
	name: string
	depType: 'dependencies' | 'devDependencies' | 'engines'
	type: 'major' | 'minor' | 'patch' | 'replacement'
	from: string
}

const glob = (pattern: string) =>
	new RegExp(
		`^${pattern
			.replace(/[.+^${}()|[\]\\]/g, '\\$&')
			.replace(/\*\*/g, '.*')
			.replace(/\*/g, '[^/]*')}$`
	)

function resolve(update: Update) {
	const outcome = {
		enabled: true,
		automerge: config.automerge === true,
		needsApproval: false,
		openLimit: config.prConcurrentLimit,
		groupName: undefined as string | undefined,
		labels: [] as string[],
	}
	for (const rule of config.packageRules) {
		const matches =
			(rule.matchDepTypes === undefined || rule.matchDepTypes.includes(update.depType)) &&
			(rule.matchPackageNames === undefined || rule.matchPackageNames.some(name => glob(name).test(update.name))) &&
			(rule.matchUpdateTypes === undefined || rule.matchUpdateTypes.includes(update.type)) &&
			(rule.matchCurrentVersion === undefined ||
				new RegExp(rule.matchCurrentVersion.replace(/^\/|\/$/g, '')).test(update.from))
		if (!matches) {
			continue
		}
		outcome.enabled = rule.enabled ?? outcome.enabled
		outcome.automerge = rule.automerge ?? outcome.automerge
		outcome.needsApproval = rule.dependencyDashboardApproval ?? outcome.needsApproval
		outcome.openLimit = rule.prConcurrentLimit ?? outcome.openLimit
		outcome.groupName = rule.groupName ?? outcome.groupName
		outcome.labels.push(...(rule.addLabels ?? []))
	}
	return outcome
}

const dep = (
	name: string,
	type: Update['type'],
	from = '1.2.3',
	depType: Update['depType'] = 'dependencies'
): Update => ({
	name,
	type,
	from,
	depType,
})

describe('what merges itself', () => {
	it.each([
		['a runtime patch', dep('graphql', 'patch')],
		['a runtime minor', dep('@react-email/render', 'minor')],
		['a toolchain patch', dep('vitest', 'patch', '4.1.12', 'devDependencies')],
		['a toolchain minor', dep('@playwright/test', 'minor', '1.62.1', 'devDependencies')],
		['a Next minor', dep('next', 'minor', '16.3.4')],
		['a Next patch', dep('next', 'patch', '16.3.4')],
		['a Payload minor, which the build checks against the schema', dep('payload', 'minor', '3.90.2')],
		['a Payload package minor', dep('@payloadcms/next', 'minor', '3.90.2')],
		['a sharp patch', dep('sharp', 'patch', '0.34.5')],
		['the bun that runs the tests', dep('bun', 'minor', '1.3.14', 'devDependencies')],
	])('%s', (_, update) => {
		expect(resolve(update).automerge).toBe(true)
	})

	it('and the monthly lockfile refresh', () => {
		expect(config.lockFileMaintenance?.automerge).toBe(true)
	})
})

describe('what waits for a person', () => {
	it.each([
		['next', 'dependencies'],
		['payload', 'dependencies'],
		['@payloadcms/ui', 'dependencies'],
		['react', 'dependencies'],
		['typescript', 'devDependencies'],
		['vitest', 'devDependencies'],
		['@biomejs/biome', 'devDependencies'],
	] as const)('a major of %s, never on its own', (name, depType) => {
		const outcome = resolve(dep(name, 'major', '1.2.3', depType))
		expect(outcome.automerge).toBe(false)
		expect(outcome.labels).toContain('major')
	})

	it('a 0.x minor, which is a breaking change by convention: sharp', () => {
		const outcome = resolve(dep('sharp', 'minor', '0.34.5'))
		expect(outcome.automerge).toBe(false)
		expect(outcome.labels).toContain('needs a read')
	})

	it('a replacement, which is another package under another name and not a patch or a minor of this one', () => {
		// Everything automerges by default, so a swap of one package for its successor did too,
		// often across a major, and with no release date for the one day wait to apply to.
		const outcome = resolve(dep('@react-email/components', 'replacement', '1.0.12'))
		expect(outcome.automerge).toBe(false)
		expect(outcome.labels).toContain('needs a read')
	})

	it('and the rule that says so is the last one, so nothing above it can undo it', () => {
		const last = config.packageRules.at(-1)
		expect(last?.matchUpdateTypes).toEqual(['major'])
		expect(last?.automerge).toBe(false)
	})

	it('a major inside a group, still', () => {
		expect(resolve(dep('payload', 'major', '3.90.2')).automerge).toBe(false)
	})
})

describe('what is opened for the checks to judge', () => {
	// A major never merges by itself, and it is still opened: the three checks say whether it
	// breaks before anybody reads a changelog. For a while it waited behind a checkbox on the
	// dashboard instead, which kept the queue clear and hid the one thing worth knowing.
	it.each([
		['a major of next', dep('next', 'major', '16.3.4')],
		['a major of payload', dep('payload', 'major', '3.90.2')],
		['a major of typescript', dep('typescript', 'major', '6.0.3', 'devDependencies')],
		['a major of an action', dep('actions/checkout', 'major', '5.1.0')],
		['a patch', dep('next', 'patch', '16.3.4')],
		['a minor', dep('payload', 'minor', '3.90.2')],
		['a 0.x minor, which waits as a pull request to be read', dep('sharp', 'minor', '0.34.5')],
		['a replacement, which waits as a pull request too', dep('@react-email/components', 'replacement', '1.0.12')],
	])('%s, with no box to tick first', (_, update) => {
		expect(resolve(update).needsApproval).toBe(false)
	})

	it('and nothing in the file asks for one', () => {
		expect(JSON.stringify(config)).not.toContain('dependencyDashboardApproval')
	})
})

describe('what cannot fill the queue', () => {
	// An open pull request that never merges by itself holds a place until somebody reads
	// it. With one limit for everything, majors took the places and nothing that merges by
	// itself was created any more. Renovate compares the number of pull requests open to the
	// limit of the update it is about to open, so a lower limit on majors is a ceiling on them.
	it.each([
		['next', 'dependencies'],
		['payload', 'dependencies'],
		['typescript', 'devDependencies'],
		['actions/checkout', 'dependencies'],
	] as const)('a major of %s is only opened while half the places are free', (name, depType) => {
		const limit = resolve(dep(name, 'major', '1.2.3', depType)).openLimit
		expect(limit).toBeGreaterThan(0)
		expect(limit).toBeLessThanOrEqual((config.prConcurrentLimit ?? 0) / 2)
	})

	it.each([
		['a patch', dep('next', 'patch', '16.3.4')],
		['a minor', dep('payload', 'minor', '3.90.2')],
		['a 0.x patch', dep('sharp', 'patch', '0.35.5')],
	])('%s has every place', (_, update) => {
		expect(resolve(update).openLimit).toBe(config.prConcurrentLimit)
	})
})

describe('what is not Renovate’s to touch', () => {
	it('engines.node, which is a floor and was once rewritten to an exact version', () => {
		expect(resolve(dep('node', 'minor', '>=20.9.0', 'engines')).enabled).toBe(false)
	})
})

describe('what moves together', () => {
	it.each([
		[
			'payload',
			[
				'payload',
				'@payloadcms/next',
				'@payloadcms/richtext-lexical',
				'@payloadcms/storage-s3',
				'@payloadcms/ui',
				'@payloadcms/db-postgres',
			],
		],
		['react', ['react', 'react-dom', '@types/react', '@types/react-dom']],
		['tailwind', ['tailwindcss', '@tailwindcss/postcss']],
		['bun', ['bun', 'oven/bun']],
	])('%s', (group, names) => {
		for (const name of names) {
			expect(resolve(dep(name, 'minor')).groupName, name).toBe(group)
		}
	})
})

describe('the file itself', () => {
	it('merges only behind the checks: everything automerges by default, so the age gate is real', () => {
		expect(config.automerge).toBe(true)
		// One day is what lets a malicious release be pulled before it is merged by a bot,
		// and `strict` is what makes Renovate wait for it rather than open the PR early.
		expect(config.minimumReleaseAge).toBe('1 day')
		expect(config.internalChecksFilter).toBe('strict')
	})

	it('holds the lockfile refresh to the same day, in bun, and lets its check go green', () => {
		// The refresh has no release date: with the wait alone, Renovate's own check would stay
		// pending for ever. `timestamp-optional` settles it, and bunfig.toml is what keeps a
		// release younger than a day, an indirect one included, out of bun.lock.
		expect(config.lockFileMaintenance?.minimumReleaseAge).toBe('1 day')
		expect(config.lockFileMaintenance?.minimumReleaseAgeBehaviour).toBe('timestamp-optional')
		const bunfig = readFileSync(path.resolve(import.meta.dirname, '../../bunfig.toml'), 'utf8')
		expect(bunfig).toMatch(/^minimumReleaseAge = 86400$/m)
	})

	it('lets a security fix through the age gate and the schedule', () => {
		expect(config.vulnerabilityAlerts?.minimumReleaseAge).toBeNull()
		expect(config.vulnerabilityAlerts?.schedule).toEqual(['at any time'])
	})

	it('hears about a vulnerability without GitHub having to say so', () => {
		// `vulnerabilityAlerts` only fires while Dependabot alerts are on for the repository.
		// They were off, and nothing here noticed. OSV is read by Renovate itself.
		expect(config.osvVulnerabilityAlerts).toBe(true)
	})

	it('never asks for approval before a security fix, a major one included', () => {
		expect(config.vulnerabilityAlerts?.dependencyDashboardApproval).not.toBe(true)
	})

	it('labels a security fix, and leaves the question of merging it to the rules above', () => {
		// No `automerge` of its own: a patch or a minor that fixes an advisory merges itself on
		// green like any other, a 0.x minor and a major wait for a person like any other.
		expect(config.vulnerabilityAlerts?.labels).toEqual(['security'])
		expect(config.vulnerabilityAlerts?.automerge).toBeUndefined()
	})

	it('keeps the dashboard, which is where everything that waits is listed', () => {
		expect(config.extends).toContain(':dependencyDashboard')
	})

	it('keeps actions pinned to a commit', () => {
		expect(config.extends).toContain('helpers:pinGitHubActionDigests')
	})

	it('has schedules that are whole days, never a window inside one', () => {
		// A schedule is when Renovate must itself be running to create a branch. 'before 6am on
		// monday' produced nothing for a month. A cron-style schedule whose minute and hour
		// fields are not both `*` is a window.
		for (const schedule of [...(config.schedule ?? []), ...(config.lockFileMaintenance?.schedule ?? [])]) {
			expect(schedule, schedule).toMatch(/^\* \* /)
		}
	})

	it('asks for no post-update option, because the one that used to be here was invalid', () => {
		expect(config.postUpdateOptions).toBeUndefined()
	})
})
