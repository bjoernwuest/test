// sw:AaLLlp4EcImAvOkxR0zCYg file
import assert from "node:assert/strict";
import { test } from "node:test";
import { devices } from "playwright-core";
import { openVisitor, settled, startAppAt } from "../support/app.js";
import { startRelay } from "../support/network.js";

// sw:AaLLlp4EcImAvOky-kvRbg
const phone = devices["Pixel 7"];

// sw:AaLLlp4EcImAvOkzBoaAYg
test("two_visitors_raise_one_count", async (t) => {
	const app = await startAppAt(t, 7);
	const anna = await openVisitor(t, app.url);
	const ben = await openVisitor(t, app.url, phone);
	const before = await app.count();

	await anna.click();
	const afterAnna = await settled(app.count, 8);
	await ben.click();

	const afterBen = await settled(app.count, 9);
	assert.deepEqual(
		{ before, afterAnna, afterBen },
		{ before: 7, afterAnna: 8, afterBen: 9 },
	);
});

// sw:AaLLlp4EcImAvOk0PPlJOQ
test("count_remains_for_others_after_browser_closes", async (t) => {
	const app = await startAppAt(t, 0);
	const anna = await openVisitor(t, app.url);
	await anna.click(10);
	const raisedByAnna = await settled(app.count, 10);
	await anna.closeBrowser();

	const ben = await openVisitor(t, app.url, phone);

	const seenByBen = await settled(ben.number, "10");
	assert.deepEqual(
		{ raisedByAnna, seenByBen },
		{ raisedByAnna: 10, seenByBen: "10" },
	);
});

// sw:AaLLlp4EcImAvOk16tQvzQ
test("simultaneous_clicks_both_count", async (t) => {
	const app = await startAppAt(t, 20);
	const relay = await startRelay(t, app);
	const anna = await openVisitor(t, relay.url);
	const ben = await openVisitor(t, relay.url, phone);
	relay.set({ clicks: "hold requests", questions: "hold requests" });

	await Promise.all([anna.click(), ben.click()]);

	// Both clicks are held before the app has either, and arrive together.
	const heldTogether = await settled(() => relay.heldRequests("clicks"), 2);
	const before = await app.count();
	await relay.reconnect();
	const after = await settled(app.count, 22);
	assert.deepEqual(
		{ before, heldTogether, after },
		{ before: 20, heldTogether: 2, after: 22 },
	);
});

// sw:AaLLlp4EcImAvOk2uGZ-tA
test("quick_clicks_of_two_visitors_add_up", async (t) => {
	const app = await startAppAt(t, 3);
	const relay = await startRelay(t, app);
	const anna = await openVisitor(t, relay.url);
	const ben = await openVisitor(t, relay.url, phone);
	relay.set({ clicks: "hold requests", questions: "hold requests" });

	await Promise.all([anna.click(3), ben.click(2)]);

	const heldTogether = await settled(() => relay.heldRequests("clicks"), 5);
	const before = await app.count();
	await relay.reconnect();
	const after = await settled(app.count, 8);
	assert.deepEqual(
		{ before, heldTogether, after },
		{ before: 3, heldTogether: 5, after: 8 },
	);
});

// sw:AaLLlp4EcImAvOk3ChV-vg
test("own_click_shows_clicks_of_others_too", async (t) => {
	const app = await startAppAt(t, 7);
	const anna = await openVisitor(t, app.url);
	const ben = await openVisitor(t, app.url, phone);
	const before = await settled(ben.number, "7");

	await anna.click();
	const countAfterAnna = await settled(app.count, 8);
	await ben.click();

	const after = await settled(ben.number, "9");
	assert.deepEqual(
		{ before, countAfterAnna, after, loads: ben.loads() },
		{ before: "7", countAfterAnna: 8, after: "9", loads: 1 },
	);
});
