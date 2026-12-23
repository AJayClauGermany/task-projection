/** Not in OPERATIONS, because only the server asks this. */
export const ACCOUNT = 'query Account { viewer { id displayName } organization { id name } }';

/**
 * Linear caps a query at 10,000 complexity points, and every connection multiplies its children by
 * `first`, which limits the page sizes here.
 */
export const OPERATIONS: Readonly<Record<string, string>> = {
	users: `query Users($after: String) {
		users(first: 250, after: $after, includeDisabled: true) {
			pageInfo { hasNextPage endCursor }
			nodes { id displayName avatarUrl app active gitHubUserId }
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
			nodes {
				id name url startDate targetDate completedAt canceledAt progress health
			}
		}
	}`,

	milestones: `query Milestones($after: String) {
		projectMilestones(first: 250, after: $after) {
			pageInfo { hasNextPage endCursor }
			nodes { id name targetDate status progress project { id } }
		}
	}`,

	comments: `query Comments($id: String!, $first: Int!) {
		issue(id: $id) {
			comments(first: $first) {
				nodes {
					id body url createdAt
					user { id displayName avatarUrl app active gitHubUserId }
					botActor { id name avatarUrl }
					externalUser { id displayName avatarUrl }
				}
			}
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
				projectMilestone { id }
				assignee { id }
				delegate { id }
				labels(first: 8) { nodes { name color } }
				stateHistory(first: 20) { nodes { stateId startedAt endedAt } }
				syncedWith {
					id service
					metadata { ... on ExternalEntityInfoGithubMetadata { owner repo number } }
				}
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
