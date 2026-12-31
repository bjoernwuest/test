// sw:AaLLlp4EcImAvOkpmv_IJA file
import assert from "node:assert/strict";
import { test } from "node:test";
import { openVisitor, settled, startAppAt } from "../support/app.js";
import { advanceServerClock } from "../support/clock.js";
import { startRelay } from "../support/network.js";

// sw:AaLLlp4EcImAvOkqLuOW-Q
const ONE_DAY = 24 * 60 * 60 * 1000;

// sw:AaLLlp4EcImAvOkrjAefng
test("restart_begins_at_zero", async (t) => {
	const app = await startAppAt(t, 42);
	const before = await app.count();

	await app.restart();
	const visitor = await openVisitor(t, app.url);

	const shown = await settled(visitor.number, "0");
	assert.deepEqual({ before, shown }, { before: 42, shown: "0" });
});

// sw:AaLLlp4EcImAvOksySrGpg
test("count_is_kept_until_next_day", async (t) => {
	const app = await startAppAt(t, 42, { withMovableClock: true });
	const anna = await openVisitor(t, app.url);
	const ben = await openVisitor(t, app.url);
	const seenByAnna = await settled(anna.number, "42");
	const seenByBen = await settled(ben.number, "42");

	await anna.closeBrowser();
	await ben.closeBrowser();
	const today = await advanceServerClock(app, 0);
	const tomorrow = await advanceServerClock(app, ONE_DAY);
	const visitor = await openVisitor(t, app.url);

	const nextDay = await settled(visitor.number, "42");
	assert.deepEqual(
		{ seenByAnna, seenByBen, passed: tomorrow - today, nextDay },
		{ seenByAnna: "42", seenByBen: "42", passed: ONE_DAY, nextDay: "42" },
	);
});

// sw:AaLLlp4EcImAvOktSG9q7w
test("clicks_after_restart_count_from_zero", async (t) => {
	const app = await startAppAt(t, 42);
	const before = await app.count();
	await app.restart();
	const visitor = await openVisitor(t, app.url);

	await visitor.click(2);

	const after = await settled(app.count, 2);
	assert.deepEqual({ before, after }, { before: 42, after: 2 });
});

// sw:AaLLlp4EcImAvOkuEXTh6w
test("late_answer_from_before_restart_is_ignored", async (t) => {
	const app = await startAppAt(t, 42);
	const relay = await startRelay(t, app);
	const anna = await openVisitor(t, relay.url);
	const before = await settled(anna.number, "42");
	// Two answers are late: the one to a click, and the one to the question after
	// another click, which was refused.
	relay.set({ clicks: "hold answers", questions: "hold answers" });
	await anna.click();
	const lateClicks = await settled(() => relay.heldAnswers("clicks"), [43]);
	relay.set({ clicks: "refuse" });
	await anna.click();
	const lateQuestions = await settled(
		() => relay.heldAnswers("questions"),
		[43],
	);

	await app.restart();
	const ben = await openVisitor(t, app.url);
	const seenByBen = await settled(ben.number, "0");
	relay.set({ clicks: "pass", questions: "pass" });
	await anna.click();
	const afterClick = await settled(anna.number, "1");
	// The clock of Anna's page hasn't moved, so both answers are still in time.
	// The question's comes first: the click's makes the page ask again, which would
	// at once correct a wrong number.
	await relay.releaseLastAnswer();
	const afterLateQuestion = await settled(anna.number, "1");
	await relay.releaseLastAnswer();
	const afterLateClick = await settled(anna.number, "1");
	await anna.advanceClock(5000);
	const later = await settled(anna.number, "1");

	assert.deepEqual(
		{
			before,
			lateClicks,
			lateQuestions,
			seenByBen,
			afterClick,
			afterLateQuestion,
			afterLateClick,
			later,
			count: await app.count(),
			loads: anna.loads(),
		},
		{
			before: "42",
			lateClicks: [43],
			lateQuestions: [43],
			seenByBen: "0",
			afterClick: "1",
			afterLateQuestion: "1",
			afterLateClick: "1",
			later: "1",
			count: 1,
			loads: 1,
		},
	);
});

// sw:AaLLlp4EcImAvOkvlg9fRw
test("restart_during_click_shows_zero_by_itself", async (t) => {
	const app = await startAppAt(t, 42);
	const relay = await startRelay(t, app);
	const anna = await openVisitor(t, relay.url);
	const before = await settled(anna.number, "42");
	const held = () => relay.heldRequests("clicks");
	relay.set({ clicks: "hold requests", questions: "hold requests" });
	await anna.click();
	const heldAtFirst = await settled(held, 1);

	await app.restart();
	await anna.advanceClock(2000);
	const heldAfterTwoSeconds = await settled(held, 0);
	await relay.reconnect();
	await anna.advanceClock(1000);

	const shown = await settled(anna.number, "0");
	assert.deepEqual(
		{
			before,
			heldAtFirst,
			heldAfterTwoSeconds,
			shown,
			count: await app.count(),
			clicksSent: relay.received("clicks"),
			loads: anna.loads(),
		},
		{
			before: "42",
			heldAtFirst: 1,
			heldAfterTwoSeconds: 0,
			shown: "0",
			count: 0,
			clicksSent: 1,
			loads: 1,
		},
	);
});

// sw:AaLLlp4EcImAvOkwcUAe5A
test("click_failing_while_page_asks_shows_zero_by_itself", async (t) => {
	const app = await startAppAt(t, 42);
	const relay = await startRelay(t, app);
	const anna = await openVisitor(t, relay.url);
	const before = await settled(anna.number, "42");
	relay.set({ clicks: "refuse", questions: "hold answers" });
	await anna.click();
	const heldAnswers = await settled(() => relay.heldAnswers("questions"), [42]);

	await app.restart();
	relay.set({ questions: "pass" });
	await anna.click();
	const failedClicks = await settled(anna.failedRequests, 2);
	// The clock of Anna's page hasn't moved, so the answer is still in time.
	await relay.releaseLastAnswer();

	const shown = await settled(anna.number, "0");
	assert.deepEqual(
		{
			before,
			heldAnswers,
			failedClicks,
			shown,
			count: await app.count(),
			clicksSent: relay.received("clicks"),
			loads: anna.loads(),
		},
		{
			before: "42",
			heldAnswers: [42],
			failedClicks: 2,
			shown: "0",
			count: 0,
			clicksSent: 2,
			loads: 1,
		},
	);
});
