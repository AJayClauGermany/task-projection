import type { Connection } from '../model.ts';
import { DemoSource } from './demo.ts';
import { LinearSource } from './linear/source.ts';
import type { TaskSource } from './types.ts';

export function openSource(connection: Connection): TaskSource {
	switch (connection.provider) {
		case 'linear':
			return new LinearSource(connection);
		case 'demo':
			return new DemoSource();
	}
}
