/**
 * The only GraphQL documents the server will send to Linear. The browser picks one by name, so a
 * script running in the page can never use the stored credentials to write.
 *
 * Linear caps a query at 10,000 complexity points, and every connection multiplies its children by
 * `first`. ISSUES at 100 per page comes to about 4,400.
 */
export const OPERATIONS: Readonly<Record<string, string>> = {
	users: `query Users($after: String) {
		users(first: 250, after: $after, includeDisabled: true) {
			pageInfo { hasNextPage endCursor }
			nodes { id displayName avatarUrl app active }
		}
	}`,

	teams: `query Teams($after: String) {
		teams(first: 250, after: $after) {
			pageInfo { hasNextPage endCursor }
			nodes { id key name }
		}
	}`,

	states: `query States($after: String) {
		workflowStates(first: 250, after: $after) {
			pageInfo { hasNextPage endCursor }
			nodes { id name type }
		}
	}`,

	projects: `query Projects($after: String) {
		projects(first: 250, after: $after) {
			pageInfo { hasNextPage endCursor }
			nodes { id name }
		}
	}`,

	issues: `query Issues($after: String, $first: Int!, $filter: IssueFilter) {
		issues(first: $first, after: $after, filter: $filter, includeArchived: true, orderBy: updatedAt) {
			pageInfo { hasNextPage endCursor }
			nodes {
				id identifier title url priority estimate dueDate
				createdAt updatedAt startedAt completedAt canceledAt archivedAt trashed
				state { id name type }
				team { id }
				project { id }
				assignee { id }
				delegate { id }
				labels(first: 8) { nodes { name color } }
				stateHistory(first: 20) { nodes { stateId startedAt endedAt } }
			}
		}
	}`,

	agentSessions: `query AgentSessions($after: String, $first: Int!) {
		agentSessions(first: $first, after: $after, orderBy: updatedAt) {
			pageInfo { hasNextPage endCursor }
			nodes {
				id status summary url createdAt updatedAt startedAt endedAt
				issue { id }
				appUser { id }
			}
		}
	}`
};
