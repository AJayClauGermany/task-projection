const ACTOR = `
	__typename
	... on User { databaseId login name avatarUrl }
	... on Bot { databaseId login avatarUrl }
	... on Mannequin { databaseId login name avatarUrl }
	... on Organization { databaseId login name avatarUrl }`;

const COMMENT = `id body url createdAt author { ${ACTOR} }`;

const PULL_REQUEST = `
	id number title url state isDraft headRefName createdAt updatedAt closedAt reviewDecision
	author { ${ACTOR} }`;

const ISSUE = `
	id number title url state stateReason createdAt updatedAt closedAt
	status { name category { key } }
	milestone { id title dueOn closed progressPercentage }
	labels(first: 10) { nodes { name color } }
	assignedActors(first: 10) { nodes { ${ACTOR} } }
	issueFieldValues(first: 10) {
		nodes {
			... on IssueFieldSingleSelectValue {
				name
				field { ... on IssueFieldSingleSelect { name } }
			}
			... on IssueFieldDateValue {
				value
				field { ... on IssueFieldDate { name } }
			}
		}
	}
	projectItems(first: 5, includeArchived: false) {
		nodes {
			project { id title closed }
			status: fieldValueByName(name: "Status") {
				... on ProjectV2ItemFieldSingleSelectValue { name }
			}
			priority: fieldValueByName(name: "Priority") {
				... on ProjectV2ItemFieldSingleSelectValue { name }
			}
			estimate: fieldValueByName(name: "Estimate") {
				... on ProjectV2ItemFieldNumberValue { number }
			}
		}
	}
	closedByPullRequestsReferences(first: 5, includeClosedPrs: true) {
		nodes {
			${PULL_REQUEST}
		}
	}
	timelineItems(last: 40, itemTypes: [
		PROJECT_V2_ITEM_STATUS_CHANGED_EVENT, ASSIGNED_EVENT, CLOSED_EVENT, REOPENED_EVENT
	]) {
		pageInfo { hasPreviousPage }
		nodes {
			__typename
			... on ProjectV2ItemStatusChangedEvent {
				createdAt previousStatus status project { id }
			}
			... on AssignedEvent { createdAt }
			... on ClosedEvent { createdAt stateReason }
			... on ReopenedEvent { createdAt }
		}
	}`;

/** After a change, the answer replaces the item right away. Its repository is part of its name. */
const CHANGED = `${ISSUE} repository { id name nameWithOwner }`;

/**
 * GitHub allows 5,000 points an hour, and a query costs about one point per 100 connections it opens.
 *
 * REPOSITORIES at 100 per page costs 2 points and shows which repositories have changes, so an
 * unchanged workspace costs next to nothing to keep fresh. ISSUES at 50 per page costs about 3.
 *
 * `Issue.status` is a public preview. `pnpm check:queries` shows if GitHub changes it.
 */
export const OPERATIONS: Readonly<Record<string, string>> = {
	repositories: `query Repositories($after: String) {
		viewer {
			repositories(
				first: 100, after: $after, hasIssuesEnabled: true, isArchived: false,
				affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER],
				ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
			) {
				pageInfo { hasNextPage endCursor }
				nodes {
					id name nameWithOwner
					open: issues(first: 1, states: OPEN) { totalCount }
					latest: issues(first: 1, orderBy: { field: UPDATED_AT, direction: DESC }) {
						nodes { updatedAt }
					}
				}
			}
		}
	}`,

	projects: `query Projects($ids: [ID!]!) {
		nodes(ids: $ids) {
			... on ProjectV2 {
				id title url closedAt
				statusUpdates(first: 1, orderBy: { field: CREATED_AT, direction: DESC }) {
					nodes { status startDate targetDate }
				}
			}
		}
	}`,

	details: `query Details($id: ID!, $last: Int!) {
		node(id: $id) {
			... on Issue {
				body
				comments(last: $last) { nodes { ${COMMENT} } }
			}
		}
	}`,

	issues: `query Issues(
		$repository: ID!, $first: Int!, $after: String, $states: [IssueState!], $since: DateTime
	) {
		node(id: $repository) {
			... on Repository {
				issues(
					first: $first, after: $after, states: $states, filterBy: { since: $since },
					orderBy: { field: UPDATED_AT, direction: DESC }
				) {
					pageInfo { hasNextPage endCursor }
					nodes {
						${ISSUE}
					}
				}
			}
		}
	}`,

	/** The checks need a permission of their own. Without it, the rest still arrives. */
	pullRequest: `query PullRequest($url: URI!) {
		resource(url: $url) {
			... on PullRequest { ${PULL_REQUEST} statusCheckRollup { state } }
		}
	}`,

	choices: `query Choices($id: ID!) {
		node(id: $id) {
			... on Issue {
				state stateReason
				viewerCanClose viewerCanReopen viewerCanAssign viewerCanSetStatus
				status { id }
				assignedActors(first: 10) { nodes { ... on Node { id } ${ACTOR} } }
				suggestedActors(first: 100) { nodes { ... on Node { id } ${ACTOR} } }
				repository {
					planningStatuses(first: 50) { nodes { id name category { key state } } }
				}
				projectItems(first: 5, includeArchived: false) {
					nodes {
						id
						project {
							id closed viewerCanUpdate
							field(name: "Status") {
								... on ProjectV2SingleSelectField { id options { id name } }
							}
						}
						status: fieldValueByName(name: "Status") {
							... on ProjectV2ItemFieldSingleSelectValue { name optionId }
						}
					}
				}
			}
		}
	}`,

	// The changes. Each sets one thing and names its inputs, so nothing else can be passed along.

	comment: `mutation Comment($id: ID!, $body: String!) {
		addComment(input: { subjectId: $id, body: $body }) { commentEdge { node { ${COMMENT} } } }
	}`,

	setStatus: `mutation SetStatus($id: ID!, $status: ID!) {
		setIssueStatus(input: { issueId: $id, statusId: $status }) { issue { ${CHANGED} } }
	}`,

	moveOnBoard: `mutation MoveOnBoard($project: ID!, $item: ID!, $field: ID!, $option: String!) {
		updateProjectV2ItemFieldValue(input: {
			projectId: $project, itemId: $item, fieldId: $field,
			value: { singleSelectOptionId: $option }
		}) {
			projectV2Item { content { ... on Issue { ${CHANGED} } } }
		}
	}`,

	close: `mutation Close($id: ID!, $reason: IssueClosedStateReason!) {
		closeIssue(input: { issueId: $id, stateReason: $reason }) { issue { ${CHANGED} } }
	}`,

	reopen: `mutation Reopen($id: ID!) {
		reopenIssue(input: { issueId: $id }) { issue { ${CHANGED} } }
	}`,

	assign: `mutation Assign($id: ID!, $people: [ID!]!) {
		addAssigneesToAssignable(input: { assignableId: $id, assigneeIds: $people }) {
			assignable { ... on Issue { ${CHANGED} } }
		}
	}`,

	unassign: `mutation Unassign($id: ID!, $people: [ID!]!) {
		removeAssigneesFromAssignable(input: { assignableId: $id, assigneeIds: $people }) {
			assignable { ... on Issue { ${CHANGED} } }
		}
	}`,

	linkPullRequest: `mutation LinkPullRequest($id: ID!, $pull: ID!) {
		addCloseIssueReferences(input: { issueId: $id, pullRequestIds: [$pull] }) {
			issue { ${CHANGED} }
		}
	}`,

	create: `mutation Create($team: ID!, $title: String!, $description: String) {
		createIssue(input: { repositoryId: $team, title: $title, body: $description }) {
			issue { ${CHANGED} }
		}
	}`
};
