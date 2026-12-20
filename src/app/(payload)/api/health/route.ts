/**
 * Is the server up. The route Docker asks every few seconds (the HEALTHCHECK of the
 * Dockerfile), and what Coolify reads before it lets a new container take over from the old
 * one: if this does not answer, the deployment is dropped and the previous version keeps
 * serving.
 *
 * It answers for the process and for nothing behind it. It does not open Payload and does
 * not touch the database, on purpose: a database that is slow for a minute must not make
 * Docker call a working server unhealthy, and a check that runs every few seconds must
 * cost nothing. Whether the pages and the CMS answer is the job of scripts/prod-smoke.mjs.
 *
 * A static segment wins over the catch-all beside it, so Payload's REST API never sees
 * this path. It says nothing about the server: no version, no uptime, no environment.
 */

// Answered by the running server every time, never from a file written by the build.
export const dynamic = 'force-dynamic'

export function GET() {
	return Response.json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } })
}
