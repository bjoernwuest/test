// sw:AaLLlp4EcImAvOkY5zD_yA file
import { randomUUID } from "node:crypto";

// sw:AaLLlp4EcImAvOkZ4_28ag
/**
 * Keeps the click count in memory, together with a random mark for this run of
 * the server.
 *
 * Both functions return `{ count, run }`: the click count as a number and the
 * run mark as a text. `read` changes nothing, `raise` first adds exactly one.
 */
export function createClickCount() {
	const run = randomUUID();
	let count = 0;
	return {
		read() {
			return { count, run };
		},
		raise() {
			count++;
			return { count, run };
		},
	};
}
