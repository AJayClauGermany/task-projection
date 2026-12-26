/** Not in OPERATIONS, because only the server asks this. */
export const ACCOUNT = 'query Account { viewer { id displayName } organization { id name } }';

const USER = 'id url displayName avatarUrl app active gitHubUserId';

const COMMENT = `
	id body url createdAt
	user { ${USER} }
	botActor { id name avatarUrl }
	externalUser { id displayName avatarUrl }`;

/** The same everywhere, so that the answer to a change can replace the item right away. */
const ISSUE = `
	id identifier title url branchName priority estimate dueDate
	createdAt updatedAt startedAt completedAt canceledAt archivedAt trashed
	state { id name type }
	team { id }
	project { id }
	projectMilestone { id }
	assignee { id }
	delegate { id }
	labels(first: 8) { nodes { name color } }
	stateHistory(first: 20) { nodes { stateId startedAt endedAt } }
	attachments(first: 10) { nodes { url title metadata } }
	syncedWith {
		id service
		metadata { ... on ExternalEntityInfoGithubMetadata { owner repo number } }
	}`;

/**
 * Linear caps a query at 10,000 complexity points, and every connection multiplies its children by
 * `first`, which limits the page sizes here.
 */
export const OPERATIONS: Readonly<Record<string, string>> = {
	users: `query Users($after: String) {
		users(first: 250, after: $after, includeDisabled: true) {
			pageInfo { hasNextPage endCursor }
			nodes { ${USER} }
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

	details: `query Details($id: String!, $first: Int!) {
		issue(id: $id) {
			description
			comments(first: $first) {
				nodes {
					${COMMENT}
				}
			}
		}
	}`,

	issues: `query Issues($after: String, $first: Int!, $filter: IssueFilter) {
		issues(first: $first, after: $after, filter: $filter, includeArchived: true, orderBy: updatedAt) {
			pageInfo { hasNextPage endCursor }
			nodes {
				${ISSUE}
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
	}`,

	/** What an issue can be changed to. The viewer need not be a member of the team. */
	choices: `query Choices($id: String!) {
		viewer { ${USER} }
		issue(id: $id) {
			state { id }
			assignee { ${USER} }
			team {
				states(first: 100) { nodes { id name type position } }
				members(first: 250) { nodes { ${USER} } }
			}
		}
	}`,

	// The changes. Each sets one thing and names its inputs, so nothing else can be passed along.

	comment: `mutation Comment($id: String!, $body: String!) {
		commentCreate(input: { issueId: $id, body: $body }) { success comment { ${COMMENT} } }
	}`,

	setStatus: `mutation SetStatus($id: String!, $state: String!) {
		issueUpdate(id: $id, input: { stateId: $state }) { success issue { ${ISSUE} } }
	}`,

	assign: `mutation Assign($id: String!, $assignee: String) {
		issueUpdate(id: $id, input: { assigneeId: $assignee }) { success issue { ${ISSUE} } }
	}`,

	/** Linear recognizes pull requests of the Git hosts it is connected to, and follows them. */
	linkPullRequest: `mutation LinkPullRequest($id: String!, $url: String!) {
		attachmentLinkURL(issueId: $id, url: $url) { success attachment { issue { ${ISSUE} } } }
	}`,

	create: `mutation Create($team: String!, $title: String!, $description: String) {
		issueCreate(input: { teamId: $team, title: $title, description: $description }) {
			success
			issue { ${ISSUE} }
		}
	}`
};
