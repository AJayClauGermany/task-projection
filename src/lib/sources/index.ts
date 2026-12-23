import type { Connection } from '../model.ts';
import { DemoSource } from './demo.ts';
import { GitHubSource } from './github/source.ts';
import { LinearSource } from './linear/source.ts';
import type { TaskSource } from './types.ts';

export function openSource(connection: Connection): TaskSource {
	switch (connection.provider) {
		case 'linear':
			return new LinearSource(connection);
		case 'github':
			return new GitHubSource(connection);
		case 'demo':
			return new DemoSource();
	}
}
