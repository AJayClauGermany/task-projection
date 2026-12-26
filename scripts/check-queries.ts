/**
 * Validates every GraphQL document we send against the providers' current schemas. Needs network
 * access but no login. Run it when a provider changes its API or after editing an operations.ts.
 */
import {
	buildClientSchema,
	buildSchema,
	getIntrospectionQuery,
	getNamedType,
	isLeafType,
	parse,
	TypeInfo,
	validate,
	visit,
	visitWithTypeInfo,
	type GraphQLSchema
} from 'graphql';
import { OPERATIONS as GITHUB } from '../src/lib/server/github/operations.ts';
import { ACCOUNT, OPERATIONS as LINEAR } from '../src/lib/server/linear/operations.ts';
import { ISSUES_PER_PAGE } from '../src/lib/sources/linear/limits.ts';

/** Linear refuses any query above this. */
const MAX_COMPLEXITY = 10_000;

/**
 * By Linear's rule: 0.1 per property, 1 per object, and a connection multiplies what is in it by its
 * page size, 50 unless given. Our own variable page sizes are at most that of the issues.
 */
function complexity(schema: GraphQLSchema, document: string): number {
	const types = new TypeInfo(schema);
	const points = [0];
	const factors: number[] = [];
	const visitor = visitWithTypeInfo(types, {
		Field: {
			enter(field) {
				const type = getNamedType(types.getType())!;
				const first = field.arguments?.find(({ name }) => name.value === 'first')?.value;
				const size = first?.kind === 'IntValue' ? Number(first.value) : ISSUES_PER_PAGE;
				factors.push(type.name.endsWith('Connection') ? (first ? size : 50) : 1);
				points.push(isLeafType(type) ? 0.1 : 1);
			},
			leave() {
				points[points.length - 2] += points.pop()! * factors.pop()!;
			}
		}
	});
	visit(parse(document), visitor);
	return Math.ceil(points[0]);
}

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

for (const [name, document] of Object.entries(LINEAR)) {
	const points = complexity(linear, document);
	if (points <= MAX_COMPLEXITY) continue;
	console.log(`FAIL linear ${name} costs ${points} points of at most ${MAX_COMPLEXITY}`);
	process.exitCode = 1;
}
