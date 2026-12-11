import { defineEnvVars } from '@sveltejs/kit/env';

// All three stay optional: builds run without any of them, and the code that
// reads them already handles an unset value.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	PUBLIC_CS_API_URL: { public: true, schema: optional },
	CS_API_KEY: { schema: optional },
	BODY_SIZE_LIMIT: { schema: optional }
});
