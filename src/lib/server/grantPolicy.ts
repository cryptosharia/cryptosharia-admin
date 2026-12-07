// Learning entitlement is independent of administrative role: every role may be
// granted access explicitly, and no role receives access implicitly.

/** Listed explicitly so a role added later is not exposed to grant search by accident. */
export const GRANT_ELIGIBLE_ROLES = [
	'member',
	'posts_manager',
	'cryptoassets_manager',
	'admin',
	'super_admin'
] as const;

type GrantLike = {
	state: string;
	startsAt?: string | Date | null;
	expiresAt?: string | Date | null;
	createdAt?: string | Date | null;
	updatedAt?: string | Date | null;
};

// The UI derives expiry from "now", so a repeated request lands slightly later.
// Anything within a day is the same grant; a longer period is a real extension.
const RENEWAL_TOLERANCE_MS = 24 * 60 * 60 * 1000;

const time = (value: string | Date | null | undefined) => (value ? new Date(value).getTime() : 0);

/**
 * True when one user's grants for one scope already give access until at least
 * `requestedExpiry`, so another grant would only be a duplicate. Mirrors the API's
 * rule that a revocation made after a grant was created defeats that grant.
 */
export function isAlreadyCovered(
	grants: GrantLike[],
	requestedExpiry: string | undefined,
	now = Date.now()
): boolean {
	if (!requestedExpiry) return false;
	const lastRevocation = Math.max(
		0,
		...grants.filter((g) => g.state === 'revoked').map((g) => time(g.updatedAt))
	);
	return grants.some(
		(g) =>
			g.state === 'active' &&
			time(g.startsAt) <= now &&
			time(g.expiresAt) > now &&
			time(g.expiresAt) >= time(requestedExpiry) - RENEWAL_TOLERANCE_MS &&
			(lastRevocation === 0 || lastRevocation < time(g.createdAt))
	);
}
