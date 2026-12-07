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
