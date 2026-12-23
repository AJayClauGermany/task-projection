const ACTOR = `
	__typename
	... on User { databaseId login name avatarUrl }
	... on Bot { databaseId login avatarUrl }
	... on Mannequin { databaseId login name avatarUrl }
	... on Organization { databaseId login name avatarUrl }`;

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

	comments: `query Comments($id: ID!, $last: Int!) {
		node(id: $id) {
			... on Issue {
				comments(last: $last) { nodes { id body url createdAt author { ${ACTOR} } } }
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
								id number title url state isDraft headRefName createdAt updatedAt closedAt
								author { ${ACTOR} }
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
						}
					}
				}
			}
		}
	}`
};
