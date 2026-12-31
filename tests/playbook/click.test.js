// sw:AaLLlp4EcImAvOkfBG4XYg file
import assert from "node:assert/strict";
import { test } from "node:test";
import { openVisitor, settled, startAppAt } from "../support/app.js";
import { startRelay } from "../support/network.js";

// sw:AaLLlp4EcImAvOkgf6UX8Q
test("one_click_raises_count_by_one", async (t) => {
	const app = await startAppAt(t, 5);
	const visitor = await openVisitor(t, app.url);
	const before = await app.count();

	await visitor.click();

	const after = await settled(app.count, 6);
	assert.deepEqual({ before, after }, { before: 5, after: 6 });
});

// sw:AaLLlp4EcImAvOkhveSVhg
test("three_quick_clicks_all_count", async (t) => {
	const app = await startAppAt(t, 5);
	const relay = await startRelay(t, app);
	const visitor = await openVisitor(t, relay.url);
	relay.set({ clicks: "hold requests", questions: "hold requests" });

	await visitor.click(3);

	const heldTogether = await settled(() => relay.heldRequests("clicks"), 3);
	const before = await app.count();
	await relay.reconnect();
	const after = await settled(app.count, 8);
	assert.deepEqual(
		{ before, heldTogether, after },
		{ before: 5, heldTogether: 3, after: 8 },
	);
});
