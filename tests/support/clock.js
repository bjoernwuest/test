// sw:AaLLlp4EcImAvOlBu3dkFQ file
import { once } from "node:events";
import { mock } from "node:test";

// The app started with `withMovableClock` loads this file before its own code.
// There it replaces the clock and the timers and moves them when it is told to.
if (process.send && process.argv[1]?.endsWith("server.js")) {
	mock.timers.enable({
		apis: ["Date", "setTimeout", "setInterval"],
		now: Date.now(),
	});
	process.on("message", ({ advanceBy }) => {
		mock.timers.tick(advanceBy);
		process.send({ now: Date.now() });
	});
	// Listening for messages alone must not keep the app running.
	process.channel.unref();
}

// sw:AaLLlp4EcImAvOlCmeL37A
/**
 * Moves the clock of the app and runs everything that is due on it. Returns the
 * time on the app's clock afterwards.
 */
export async function advanceServerClock(app, milliseconds) {
	const server = app.process();
	const moved = once(server, "message");
	server.send({ advanceBy: milliseconds });
	const [{ now }] = await moved;
	return now;
}
