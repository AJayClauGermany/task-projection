/**
 * Validates every GraphQL document we send against Linear's live schema. Needs network access but
 * no login. Run it when Linear changes its API or after editing operations.ts.
 */
import { buildClientSchema, getIntrospectionQuery, parse, validate } from 'graphql';
import { OPERATIONS } from '../src/lib/server/linear/operations.ts';

const response = await fetch('https://api.linear.app/graphql', {
	method: 'POST',
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify({ query: getIntrospectionQuery() })
});
const { data } = await response.json();
const schema = buildClientSchema(data);

let failed = false;
for (const [name, document] of Object.entries(OPERATIONS)) {
	const errors = validate(schema, parse(document));
	console.log(`${errors.length ? 'FAIL' : 'ok  '} ${name}`);
	for (const error of errors) console.log(`     ${error.message}`);
	failed ||= errors.length > 0;
}
process.exitCode = failed ? 1 : 0;
