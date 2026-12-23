/**
 * Validates every GraphQL document we send against the providers' current schemas. Needs network
 * access but no login. Run it when a provider changes its API or after editing an operations.ts.
 */
import {
	buildClientSchema,
	buildSchema,
	getIntrospectionQuery,
	parse,
	validate,
	type GraphQLSchema
} from 'graphql';
import { OPERATIONS as GITHUB } from '../src/lib/server/github/operations.ts';
import { ACCOUNT, OPERATIONS as LINEAR } from '../src/lib/server/linear/operations.ts';

async function linearSchema() {
	const response = await fetch('https://api.linear.app/graphql', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ query: getIntrospectionQuery() })
	});
	return buildClientSchema((await response.json()).data);
}

/** GitHub answers introspection only with a login, but publishes the same schema as a file. */
async function githubSchema() {
	const response = await fetch('https://docs.github.com/public/fpt/schema.docs.graphql');
	return buildSchema(await response.text(), { assumeValid: true });
}

function check(provider: string, schema: GraphQLSchema, operations: Record<string, string>) {
	for (const [name, document] of Object.entries(operations)) {
		const errors = validate(schema, parse(document));
		console.log(`${errors.length ? 'FAIL' : 'ok  '} ${provider} ${name}`);
		for (const error of errors) console.log(`     ${error.message}`);
		if (errors.length) process.exitCode = 1;
	}
}

const [linear, github] = await Promise.all([linearSchema(), githubSchema()]);
check('linear', linear, { account: ACCOUNT, ...LINEAR });
check('github', github, GITHUB);
