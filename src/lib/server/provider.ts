import type { AccountProvider, Connection } from '#lib/model.ts';

export interface TokenSet {
	accessToken: string;
	refreshToken?: string;
	/** Epoch ms. Missing when the token does not expire. */
	expiresAt?: number;
}

export type Credentials = { kind: 'oauth'; tokens: TokenSet } | { kind: 'key'; apiKey: string };

/** `rejected` means the provider refused the grant; anything else may work on a retry. */
export class TokenError extends Error {
	constructor(
		message: string,
		readonly rejected: boolean
	) {
		super(message);
	}
}

/** Everything the server needs to know about a provider. The routes and the cookie are shared. */
export interface ServerProvider {
	readonly id: AccountProvider;
	/** Whether the OAuth app is configured. */
	readonly canUseOAuth: boolean;
	authorizeUrl(redirectUri: string, state: string, challenge: string): string;
	exchangeCode(code: string, verifier: string, redirectUri: string): Promise<TokenSet>;
	refreshTokens(refreshToken: string): Promise<TokenSet>;
	/** Refresh this long before the access token expires. */
	readonly refreshMarginMs: number;
	/**
	 * Set where a refresh token works only once, so that parallel refreshes would end the login. Then
	 * only this operation refreshes, and the browser never runs it twice at the same time.
	 */
	readonly refreshOnlyOn?: string;
	revoke(accessToken: string): Promise<unknown>;

	/** What a personal key of this provider starts with. */
	readonly keyPrefixes: readonly string[];
	/** Who the credentials belong to. Null when the provider rejects them. */
	account(credentials: Credentials): Promise<Connection | null>;

	/**
	 * The only documents the server will send. The browser picks one by name, so a script running in
	 * the page can never do more with the stored credentials than what is listed here. That includes
	 * writing, so a change belongs here only if it is easy to undo at the provider: nothing deletes.
	 */
	readonly operations: Readonly<Record<string, string>>;
	query(credentials: Credentials, document: string, variables: unknown): Promise<Response>;
}
